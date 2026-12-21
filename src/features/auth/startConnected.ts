// Startup of the connected features: auth session, account linking, sync engine triggers
// the AI import queue. Idempotent; call once from main.tsx (it is also called by the
// sync indicator as a safety net).
import { logError, retirePictureCards } from '@/data';
import { kickAnkiEnrich, startAnkiEnrichQueue } from '@/features/anki/enrichQueue';
import { kickImportQueue, startImportQueue } from '@/features/import/queue';
import { startGradedCatalog } from '@/features/library/fetcher';
import { startPushFeatures } from '@/features/notify/start';
import { kickReports } from '@/features/report/queue';
import { isBackendConfigured } from '@/lib/supabase';
import { startSyncEngine } from '@/sync';
import { supabaseTransport } from '@/sync/engine';
import { engine } from '@/sync/instance';
import { configureLink, linkAccount } from './link';
import { onUserChange, startAuth } from './session';

let started = false;

/** Picture cards of older versions go as soon as they are seen (decision 0091). */
const retire = () => void retirePictureCards().catch((e: unknown) => void logError(e, 'cards.retirePictures'));

/** … and after every sync, which may bring some from a device that still runs an older version. */
function retireAfterSync(): void {
  let wasRunning = engine.getSnapshot().running;
  engine.subscribe(() => {
    const snap = engine.getSnapshot();
    if (wasRunning && !snap.running && !snap.error) retire();
    wasRunning = snap.running;
  });
}

export function startConnectedFeatures(): void {
  if (started) return;
  started = true;
  retire();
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
  retireAfterSync();
  startGradedCatalog();
}
