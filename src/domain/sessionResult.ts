// What the end of a study session says (decision 0092, sample "Bitti"): how many words were
// remembered, which ones were hard, and whether the day is really finished. Pure.
import { Rating, type Id, type RatingValue } from './types';

/** One answer of the session; undone answers are not in the list. */
export interface SessionWordAnswer {
  noteId: Id;
  rating: RatingValue;
}

export interface SessionRecall {
  /** Different words answered in the session. */
  words: number;
  /** Words never answered "Bilemedim" (Tekrar). */
  remembered: number;
  /** Words answered "Bilemedim" at least once: the most often missed first, then in study order. */
  missed: Id[];
}

/** The most words listed under "Bugün zorlayanlar". */
export const MAX_HARD_WORDS = 5;

export function sessionRecall(answers: readonly SessionWordAnswer[]): SessionRecall {
  const misses = new Map<Id, number>();
  for (const a of answers)
    misses.set(a.noteId, (misses.get(a.noteId) ?? 0) + (a.rating === Rating.Again ? 1 : 0));
  const missed = [...misses].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return {
    words: misses.size,
    remembered: misses.size - missed.length,
    missed: missed.map(([id]) => id),
  };
}

/**
 * dayDone: today's words are finished. forNow: some are left, or come back later today.
 * roundDone: an extra round (a deck, another study mode, tomorrow's cards), or the day is
 * not known; it says nothing about the day.
 */
export type SessionEnd = 'dayDone' | 'forNow' | 'roundDone';

export function sessionEnd({
  extra,
  leftToday,
}: {
  /** The session was not the day's own word study. */
  extra: boolean;
  /** Cards of today's word study still open, waiting learning steps included; null: unknown. */
  leftToday: number | null;
}): SessionEnd {
  if (extra || leftToday === null) return 'roundDone';
  return leftToday === 0 ? 'dayDone' : 'forNow';
}
