import { useState } from 'react';

// ---- per-device reader preferences (v0.5.2, ADR 0063): listening speed, text size,
// the sheet's view and the sentence colours. They
// belong to this screen and this device, so they live in browser storage (an empty or blocked
// storage just means the defaults).

export const LISTEN_RATES = ['0.75', '1', '1.25'] as const;
export type ListenRate = (typeof LISTEN_RATES)[number];
export const TEXT_SIZES = ['s', 'm', 'l'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
/** Text size → scale of the reader's 21 px body. */
export const TEXT_SCALE: Record<TextSize, number> = { s: 0.9, m: 1, l: 1.2 };

/** What a tapped word's sheet shows: the word, or its sentence in both languages. */
export type SheetView = 'word' | 'sentence';

export interface ReaderPrefs {
  rate: ListenRate;
  size: TextSize;
  view: SheetView;
  /** "Renkler": the parts of the sentences coloured (decision 0095). */
  colours: boolean;
  /** What the five colours mean was shown once. */
  coloursExplained: boolean;
}

const PREFS_KEY = 'engapp.reader.prefs';
const DEFAULT_PREFS: ReaderPrefs = {
  rate: '1',
  size: 'm',
  view: 'word',
  colours: false,
  coloursExplained: false,
};

function readPrefs(): ReaderPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<ReaderPrefs>;
    return {
      rate: LISTEN_RATES.includes(raw.rate as ListenRate) ? (raw.rate as ListenRate) : DEFAULT_PREFS.rate,
      size: TEXT_SIZES.includes(raw.size as TextSize) ? (raw.size as TextSize) : DEFAULT_PREFS.size,
      view: raw.view === 'sentence' ? 'sentence' : 'word',
      colours: raw.colours === true,
      coloursExplained: raw.coloursExplained === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useReaderPrefs(): [ReaderPrefs, (patch: Partial<ReaderPrefs>) => void] {
  const [prefs, setPrefs] = useState(readPrefs);
  const update = (patch: Partial<ReaderPrefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // storage unavailable: kept for this screen only
      }
      return next;
    });
  return [prefs, update];
}
