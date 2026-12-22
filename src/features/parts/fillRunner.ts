// One run of "Türkçe ve renkleri hazırla" at a time (decision 0095). The data layer does the work in
// small batches and starts where it stopped (data/sentenceParts.ts); this keeps the run going when
// its screen closes, so the note in Kelimeler and the menu's sheet show the same progress.
import { useSyncExternalStore } from 'react';
import { type AnalysisOutcome, fillCardTurkish, type FillProgress, logError } from '@/data';

export interface FillState {
  running: boolean;
  /** "Durdur" was tapped; the batch on its way is still stored. */
  stopping: boolean;
  progress: FillProgress | null;
  /** How the last run ended. */
  outcome: AnalysisOutcome | 'stopped' | null;
  /** When it ended (epoch ms). */
  endedAt: number | null;
}

const IDLE: FillState = {
  running: false,
  stopping: false,
  progress: null,
  outcome: null,
  endedAt: null,
};
let state = IDLE;
let controller: AbortController | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<FillState>) {
  state = { ...state, ...patch };
  for (const l of [...listeners]) l();
}

/** Starts a run, or joins the one that is on. Never throws. */
export async function startFill(): Promise<void> {
  if (state.running) return;
  const own = new AbortController();
  controller = own;
  set({ ...IDLE, running: true });
  let outcome: AnalysisOutcome;
  try {
    // Sentences without Turkish first, then parts for those that have it.
    outcome = await fillCardTurkish({
      scope: 'all',
      signal: own.signal,
      onProgress: (progress) => set({ progress }),
    });
  } catch (e) {
    void logError(e, 'parts.fill');
    outcome = 'error';
  }
  controller = null;
  set({
    running: false,
    stopping: false,
    outcome: own.signal.aborted && outcome !== 'done' ? 'stopped' : outcome,
    endedAt: Date.now(),
  });
}

export function stopFill(): void {
  if (!controller || state.stopping) return;
  set({ stopping: true });
  controller.abort();
}

export const fillState = (): FillState => state;

export function useFill(): FillState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    fillState,
    fillState,
  );
}
