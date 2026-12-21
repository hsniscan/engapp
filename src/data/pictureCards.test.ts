import { beforeEach, describe, expect, it } from 'vitest';
import { CardState } from '@/domain/types';
import { makeCard } from '@/test/factories';
import { resetDb } from '@/test/db';
import { addNoteWithSenses } from './actions';
import { db } from './db';
import { getHandsFreeItems } from './handsFree';
import { exportBackup, restoreBackup } from './maintenance';
import { META, setMeta } from './meta';
import { retireGuestPictureCards, retirePictureCards } from './pictureCards';
import { getPracticeCards, getPracticeSourceCounts, loadPracticeCandidates } from './practice';
import { getStudyQueue } from './queries';
import { ensureSettings, getSettings, updateSettings } from './settings';

const T = Date.UTC(2026, 11, 21, 9);

/** A word with a due, unlocked picture card, as an older version left it. */
async function withPictureCard() {
  const { note } = await addNoteWithSenses({ term: 'apple', senses: [{ meaning_tr: 'elma' }] }, T);
  const sense = (await db.senses.where('note_id').equals(note.id).toArray())[0]!;
  const card = makeCard({ id: 'pic-1', note_id: note.id, sense_id: sense.id, card_type: 'image', unlocked: true, due: T });
  await db.cards.put(card);
  return card;
}

describe('retirePictureCards (decision 0091)', () => {
  beforeEach(async () => {
    await resetDb();
    await ensureSettings();
  });

  it('removes the live picture cards, keeps the other cards, and queues both changes for sync', async () => {
    await withPictureCard();
    const others = await db.cards.filter((c) => c.card_type !== 'image').count();
    await db.outbox.clear();

    expect(await retirePictureCards(T + 1000)).toBe(1);
    expect((await db.cards.get('pic-1'))!.deleted_at).not.toBeNull();
    expect(await db.cards.filter((c) => c.card_type !== 'image' && c.deleted_at === null).count()).toBe(others);
    // An older app version on another device reads this as "off" and makes no new ones.
    expect((await getSettings()).image_cards).toBe(false);
    const tables = (await db.outbox.toArray()).map((o) => o.table);
    expect(tables).toEqual(expect.arrayContaining(['cards', 'settings']));
  });

  it('writes nothing when there is none', async () => {
    await addNoteWithSenses({ term: 'pear', senses: [{ meaning_tr: 'armut' }] }, T);
    await db.outbox.clear();
    expect(await retirePictureCards(T)).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect((await getSettings()).image_cards).toBeUndefined();
  });

  it('the study queue never holds one, even before it is removed', async () => {
    await withPictureCard();
    for (const studyMode of [undefined, 'production'] as const) {
      const q = await getStudyQueue(studyMode ? { studyMode } : {}, T);
      expect(q.items.map((i) => i.card_id)).not.toContain('pic-1');
    }
  });

  it('writes no settings row when there is none (an account link just dropped it)', async () => {
    await withPictureCard();
    await db.settings.clear();
    expect(await retirePictureCards(T)).toBe(1);
    expect(await db.settings.count()).toBe(0);
  });

  it('the guest variant leaves a linked device alone, even signed out', async () => {
    await withPictureCard();
    await setMeta(META.userId, 'user-1');
    await db.outbox.clear();
    expect(await retireGuestPictureCards(T)).toBe(0);
    expect((await db.cards.get('pic-1'))!.deleted_at).toBeNull();
    expect(await db.outbox.count()).toBe(0);

    await setMeta(META.userId, null);
    expect(await retireGuestPictureCards(T)).toBe(1);
  });

  it('practice and hands-free rounds never hold one, even before it is removed', async () => {
    const card = await withPictureCard();
    // Studied and hard: the only card of the word that a round could ask.
    await db.cards.put({ ...card, state: CardState.Review, reps: 8, lapses: 4, difficulty: 9 });
    expect(await loadPracticeCandidates(T)).toEqual([]);
    expect((await getPracticeSourceCounts(T)).hard).toBe(0);
    const round = { size: 10, seed: 's' };
    for (const filter of [{ source: 'hard' }, { source: 'list', noteIds: new Set([card.note_id]) }] as const) {
      expect(await getPracticeCards(filter, round, T)).toEqual([]);
      expect(await getHandsFreeItems(filter, round, T)).toEqual([]);
    }
  });
});

describe('restoring an old backup with picture cards (decision 0091)', () => {
  beforeEach(async () => {
    await resetDb();
    await ensureSettings();
  });

  /** A backup made while the card was live; it is removed on this device afterwards. */
  async function oldBackup(userId: string | null) {
    if (userId) await setMeta(META.userId, userId);
    await withPictureCard();
    const file = JSON.stringify(await exportBackup(T));
    await retirePictureCards(T + 1000);
    return file;
  }

  it.each(['overwrite', 'merge'] as const)('a guest (%s): none is live afterwards', async (mode) => {
    const file = await oldBackup(null);
    // merge brings only missing rows back: the device lost the card (a new phone).
    await db.cards.delete('pic-1');
    await restoreBackup(file, mode, T + 5000);
    expect((await db.cards.get('pic-1'))!.deleted_at).not.toBeNull();
    expect((await getSettings()).image_cards).toBe(false);
    expect(await db.cards.filter((c) => c.deleted_at === null).count()).toBeGreaterThan(0);
  });

  it('a linked device: the settings row is not stamped again; the next sync removes the card', async () => {
    const file = await oldBackup('user-1');
    await db.cards.delete('pic-1');
    await updateSettings({ daily_new_limit: 7 }, T + 2000);
    const before = await db.settings.get('settings');
    await restoreBackup(file, 'merge', T + 5000);
    expect((await db.cards.get('pic-1'))!.deleted_at).toBeNull();
    expect(await db.settings.get('settings')).toEqual(before);
    // The restored card is queued, so a sync follows (features/auth/startConnected.ts).
    expect((await db.outbox.toArray()).some((o) => o.row_id === 'pic-1')).toBe(true);
  });
});
