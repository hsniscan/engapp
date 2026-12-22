// Asking for a text's Turkish and sentence parts from the reader (decision 0095). A
// text the user brought is asked for only from a tap: "Türkçe", "Renkler" or "Cümle". Sentences reach the screen through the live
// query of analysedSentences as each chunk is stored; this holds only how the asking goes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestAnalysis, type AnalysisOutcome } from '@/data';

export type AnalysisStatus = 'idle' | 'busy' | AnalysisOutcome;
interface Ask {
  /** Reader sentence to start from. */
  from: number;
  /** At most this many sentences; left out, the data layer's own step. */
  max?: number;
}

export interface AnalysisRun {
  status: AnalysisStatus;
  ask: (a: Ask) => void;
}

export function useAnalysis(textId: string): AnalysisRun {
  const [status, setStatus] = useState<AnalysisStatus>('idle');
  const running = useRef<AbortController | null>(null);
  // A larger ask made while a small one runs (the whole text after one sentence) comes next.
  const next = useRef<Ask | null>(null);
  const ask = useCallback(
    (first: Ask) => {
      if (running.current) {
        next.current = first;
        return;
      }
      const ctrl = new AbortController();
      running.current = ctrl;
      setStatus('busy');
      void (async () => {
        let out: AnalysisOutcome = 'done';
        for (let a: Ask | null = first; a && !ctrl.signal.aborted; ) {
          out = await requestAnalysis(textId, { ...a, signal: ctrl.signal });
          a = out === 'done' || out === 'partial' ? next.current : null;
          next.current = null;
        }
        if (ctrl.signal.aborted) return;
        running.current = null;
        setStatus(out);
      })();
    },
    [textId],
  );
  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
      next.current = null;
    },
    [],
  );
  return { status, ask };
}
