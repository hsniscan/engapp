// Removing the old picture cards at start-up and after a sync (decision 0091). The removal
// rewrites the settings row, which merges as one row: a linked device must pull first.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { addNoteWithSenses, db, getSettings, META, setMeta, updateSettings } from '@/data';
import { SyncEngine } from '@/sync/engine';
import { FakeServer, loadDevice, saveDevice, type DeviceImage } from '@/sync/testing/fakeServer';
import { resetDb } from '@/test/db';
import { makeCard } from '@/test/factories';
import { configureLink, linkAccount, resetLinkForTesting, resolveLink } from './link';
import { startConnectedFeatures, startPictureRetirement } from './startConnected';

const app = vi.hoisted(() => ({
  transport: null as unknown,
  authChange: null as ((s: unknown) => void) | null,
}));
vi.mock('@/lib/supabase', async (original) => ({
  ...(await original<typeof import('@/lib/supabase')>()),
  isBackendConfigured: () => true,
  getUserId: async () => 'user-1',
  onAuthChange: (cb: (s: unknown) => void) => {
    app.authChange = cb;
    return () => {};
  },
}));
vi.mock('@/sync/engine', async (original) => ({
  ...(await original<typeof import('@/sync/engine')>()),
  // The app's transport, answered by the FakeServer of the running test.
  supabaseTransport: new Proxy(
    {},
    {
      get: (_, key) => {
        const t = app.transport as Record<PropertyKey, unknown>;
        const v = t[key];
        return typeof v === 'function' ? v.bind(t) : v;
      },
    },
  ),
}));
vi.mock('@/sync', () => ({ startSyncEngine: () => () => {}, requestSync: () => {} }));
vi.mock('@/sync/errorReport', () => ({ reportErrors: async () => {} }));
vi.mock('@/features/anki/enrichQueue', () => ({
  kickAnkiEnrich: () => {},
  startAnkiEnrichQueue: () => {},
}));
vi.mock('@/features/import/queue', () => ({
  kickImportQueue: () => {},
  startImportQueue: () => {},
}));
vi.mock('@/features/library/fetcher', () => ({ startGradedCatalog: () => {} }));
vi.mock('@/features/notify/start', () => ({ startPushFeatures: () => {} }));
vi.mock('@/features/report/queue', () => ({ kickReports: () => {} }));

const USER = 'user-1';
const DAY = 86_400_000;
const VACATION = { start: '2026-12-24', end: '2026-12-27' };
// The removal runs on the real clock, so the week ends now.
const LATER = Date.now();
const T = LATER - 7 * DAY;

let server: FakeServer;
let session: string | null;
let online: boolean;
let stop: (() => void) | null = null;

const engineAt = (now?: number) =>
  new SyncEngine({
    transport: server,
    getSessionUserId: async () => session,
    isOnline: () => online,
    ...(now === undefined ? {} : { now: () => now }),
  });

const pictureLive = async () => (await db.cards.get('pic-1'))?.deleted_at === null;
/** Long enough for a removal that must not happen to have happened. */
const settle = () => new Promise((r) => setTimeout(r, 60));

async function addPicture(): Promise<void> {
  const { note } = await addNoteWithSenses({ term: 'apple', senses: [{ meaning_tr: 'elma' }] }, T);
  const sense = (await db.senses.where('note_id').equals(note.id).toArray())[0]!;
  await db.cards.put(
    makeCard({
      id: 'pic-1',
      note_id: note.id,
      sense_id: sense.id,
      card_type: 'image',
      hlc: note.hlc,
      created_at: T,
    }),
  );
}

/**
 * Device A synced a week ago, with a picture card, and was closed. Device B then changed the
 * settings and synced. Returns A as it wakes up.
 */
async function closedForAWeek(): Promise<DeviceImage> {
  await resetDb();
  await updateSettings({ daily_new_limit: 10, timezone: 'Europe/Istanbul' }, T);
  await addPicture();
  configureLink({ transport: server, engine: engineAt(T + 1000) });
  await linkAccount(USER);
  expect(server.rowsOf('cards').some((c) => c.id === 'pic-1')).toBe(true);
  const a = await saveDevice();

  await resetDb();
  await db.transaction('rw', db.meta, async () => {
    await setMeta(META.deviceId, 'dev-b');
    await setMeta(META.userId, USER);
  });
  const b = engineAt(T + 3 * DAY);
  expect(await b.sync()).toMatchObject({ ok: true });
  await updateSettings(
    { daily_new_limit: 25, level: 'C1', goals: { week_active_days: 6 }, vacation: VACATION },
    T + 3 * DAY,
  );
  expect(await b.sync()).toMatchObject({ ok: true });
  await loadDevice(a);
  return a;
}

/** What device B chose is what everyone has, and the cards are gone here and on the server. */
async function expectNothingLost(
  sync: () => Promise<unknown>,
  off: { image_cards?: false } = { image_cards: false },
) {
  await vi.waitFor(async () => expect(await pictureLive()).toBe(false));
  await sync();
  const chosen = {
    daily_new_limit: 25,
    level: 'C1',
    goals: { week_active_days: 6 },
    vacation: VACATION,
    ...off,
  };
  expect(await getSettings()).toMatchObject(chosen);
  expect(server.rowsOf('settings')).toHaveLength(1);
  expect(server.rowsOf('settings')[0]).toMatchObject(chosen);
  expect(server.rowsOf('cards').find((c) => c.id === 'pic-1')!.deleted_at).not.toBeNull();
}

beforeEach(async () => {
  server = new FakeServer(USER);
  session = USER;
  online = true;
  app.transport = server;
  await resetDb();
  resetLinkForTesting();
});
afterEach(() => {
  stop?.();
  stop = null;
});

describe('picture cards at start-up and after a sync (decision 0091)', () => {
  it('a device closed for a week does not overwrite newer settings of another device', async () => {
    await closedForAWeek();
    const engine = engineAt();
    stop = startPictureRetirement(engine, true);
    await settle(); // whatever start-up writes is written before the first sync
    expect(await engine.sync()).toMatchObject({ ok: true });
    await expectNothingLost(() => engine.sync());
  });

  it('the app start itself does it in that order', async () => {
    await closedForAWeek();
    startConnectedFeatures();
    await settle();
    expect(await pictureLive()).toBe(true); // the session is not restored yet: nothing written
    app.authChange!({ user: { id: USER, email: null, user_metadata: {} } } as unknown as Session);
    const { engine } = await import('@/sync/instance');
    await expectNothingLost(() => engine.sync({ force: true }));
  });

  it('offline, signed out or after a failed sync, a linked device waits', async () => {
    await closedForAWeek();
    const queued = await db.outbox.count();
    const engine = engineAt();
    stop = startPictureRetirement(engine, true);
    online = false;
    expect(await engine.sync()).toMatchObject({ ok: false, reason: 'offline' });
    online = true;
    session = null;
    expect(await engine.sync()).toMatchObject({ ok: false, reason: 'guest' });
    session = USER;
    server.faults.offline = true;
    expect(await engine.sync()).toMatchObject({ ok: false, reason: 'error' });
    await settle();
    expect(await pictureLive()).toBe(true);
    expect(await db.outbox.count()).toBe(queued);

    server.faults.offline = false;
    expect(await engine.sync({ force: true })).toMatchObject({ ok: true });
    await expectNothingLost(() => engine.sync());
  });

  it('a guest: at once; signing in later keeps the account settings', async () => {
    await closedForAWeek();
    // Another device: a guest with a picture card of its own and other settings.
    await resetDb();
    await updateSettings({ daily_new_limit: 3 }, LATER);
    await addPicture();
    session = null;
    const engine = engineAt();
    stop = startPictureRetirement(engine, true);
    await vi.waitFor(async () => expect(await pictureLive()).toBe(false));
    expect((await getSettings()).image_cards).toBe(false);

    session = USER;
    configureLink({ transport: server, engine });
    await linkAccount(USER);
    await resolveLink('merge');
    // The account's settings row is taken as it is: nothing was live any more to turn off.
    await expectNothingLost(() => engine.sync(), {});
  });

  it('while the user is still asked how to link, nothing reaches the account', async () => {
    await closedForAWeek();
    await resetDb();
    await updateSettings({ daily_new_limit: 3 }, LATER);
    await addPicture();
    const before = structuredClone(server.rowsOf('settings'));
    const engine = engineAt();
    configureLink({ transport: server, engine });
    await linkAccount(USER); // both sides have data: the dialog is open
    stop = startPictureRetirement(engine, true);
    await vi.waitFor(async () => expect(await pictureLive()).toBe(false));
    expect(await engine.sync()).toMatchObject({ ok: false, reason: 'not_linked' });
    expect(server.rowsOf('settings')).toEqual(before);
  });

  it('a build without a backend: at once', async () => {
    await updateSettings({ daily_new_limit: 3 }, T);
    await addPicture();
    stop = startPictureRetirement(engineAt(T), false);
    await vi.waitFor(async () => expect(await pictureLive()).toBe(false));
  });
});
