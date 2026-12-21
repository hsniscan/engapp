// Startup of the connected features: auth session, account linking, sync engine triggers
// the AI import queue. Idempotent; call once from main.tsx (it is also called by the
// sync indicator as a safety net).
import { logError, retireGuestPictureCards, retirePictureCards } from '@/data';
import { kickAnkiEnrich, startAnkiEnrichQueue } from '@/features/anki/enrichQueue';
import { kickImportQueue, startImportQueue } from '@/features/import/queue';
import { startGradedCatalog } from '@/features/library/fetcher';
import { startPushFeatures } from '@/features/notify/start';
import { kickReports } from '@/features/report/queue';
import { isBackendConfigured } from '@/lib/supabase';
import { startSyncEngine } from '@/sync';
import { type SyncEngine, supabaseTransport } from '@/sync/engine';
import { engine } from '@/sync/instance';
import { configureLink, linkAccount } from './link';
import { onUserChange, startAuth } from './session';

let started = false;

/**
 * Removes the picture cards of older versions (decision 0091). Without a backend there is
 * nothing to sync with: at once. With one:
 *   - at start-up only for data without an account (a guest). A linked device waits, whether it
 *     is signed in, offline or signed out: writing the settings row before the first pull would
 *     overwrite newer settings of another device;
 *   - after every successful sync, which also covers a device linked later and cards that came
 *     from a device still running an older version.
 * Returns a stop function (tests).
 */
export function startPictureRetirement(
  sync: Pick<SyncEngine, 'getSnapshot' | 'subscribe'>,
  backend: boolean,
): () => void {
  const run = (retire: () => Promise<number>) =>
    void retire().catch((e: unknown) => void logError(e, 'cards.retirePictures'));
  if (!backend) {
    run(retirePictureCards);
    return () => {};
  }
  run(retireGuestPictureCards);
  let wasRunning = sync.getSnapshot().running;
  return sync.subscribe(() => {
    const snap = sync.getSnapshot();
    const finished = wasRunning && !snap.running && !snap.error;
    wasRunning = snap.running;
    if (finished) run(retirePictureCards);
  });
}

export function startConnectedFeatures(): void {
  if (started) return;
  started = true;
  startPictureRetirement(engine, isBackendConfigured());
  if (!isBackendConfigured()) return; // guest-only build: everything stays local
  configureLink({ transport: supabaseTransport, engine });
  onUserChange((user) => {
    if (user) {
      // The report waits for the account link (its data may be replaced or adopted).
      void linkAccount(user.id).finally(() => kickReports());
      kickImportQueue();
      kickAnkiEnrich();
    } else {
      void engine.isActive();
    }
  });
  startPushFeatures(); // before startAuth: it listens for the restored session
  startAuth();
  startSyncEngine();
  startImportQueue();
  startAnkiEnrichQueue();
  startGradedCatalog();
}
