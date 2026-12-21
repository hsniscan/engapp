// Answer pace (v0.5.3 B6, ADR 0071; ADR 0092): the learner says only "Bildim" or "Bilemedim";
// how fast the answer came decides between Zor, İyi and Kolay, against this user's own pace for
// this format. Pure: the data layer passes in recent answers (data/pace.ts).
//
// The threshold is SLOW_FACTOR × the user's median time of recent passing answers (Good or
// Easy) of that card type, never under SLOW_FLOOR_MS. With fewer than MIN_SAMPLES answers of a
// type, a default median stands in. Stored durations run from showing the card to the rating
// button; the session compares the time to the check (or the flip), which is shorter, so the
// rule errs towards "not slow".
import { type Card, CardState, type CardType, Rating, type RatingValue } from './types';

export const SLOW_FACTOR = 2;
export const SLOW_FLOOR_MS = 8_000;
/** Durations are capped at 60 s; a threshold at or above the cap would never fire. */
export const SLOW_CEIL_MS = 45_000;
export const MIN_SAMPLES = 20;
/** Longer than this the user was away, not thinking: the time says nothing (never slow). */
export const AWAY_MS = 60_000;
/**
 * Fast (Kolay): at most a quarter of the user's own median. The median runs to the rating
 * button and the compared time only to the flip, so the share is small on purpose; only with
 * MIN_SAMPLES own answers, never above FAST_CEIL_MS, and never under FAST_FLOOR_MS (a flip
 * without reading).
 */
export const FAST_FACTOR = 0.25;
export const FAST_CEIL_MS = 2_500;
export const FAST_FLOOR_MS = 400;

/** Median answer time (ms) per type when the user has too few answers of it. */
export const DEFAULT_MEDIAN_MS: Record<CardType, number> = {
  recognition: 5_000,
  cloze: 7_000,
  image: 7_000,
  production: 9_000,
  dictation: 11_000,
};

export interface PaceSample {
  card_type: CardType;
  rating: RatingValue;
  duration_ms: number;
}

export type SlowThresholds = Record<CardType, number>;
/** Per card type: at or under this time a right answer is fast; null: not enough own answers. */
export type FastThresholds = Record<CardType, number | null>;
export interface PaceThresholds {
  slow: SlowThresholds;
  fast: FastThresholds;
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function passingTimes(samples: Iterable<PaceSample>): Record<CardType, number[]> {
  const by: Record<CardType, number[]> = { recognition: [], cloze: [], image: [], production: [], dictation: [] };
  for (const s of samples) {
    if (s.rating < 3 || !(s.duration_ms > 0) || s.duration_ms >= 60_000) continue;
    by[s.card_type]?.push(s.duration_ms);
  }
  return by;
}

export function paceThresholds(samples: Iterable<PaceSample>): PaceThresholds {
  const by = passingTimes(samples);
  const slow = {} as SlowThresholds;
  const fast = {} as FastThresholds;
  for (const t of Object.keys(by) as CardType[]) {
    const own = by[t].length >= MIN_SAMPLES ? median(by[t])! : null;
    slow[t] = Math.min(SLOW_CEIL_MS, Math.max(SLOW_FLOOR_MS, Math.round(SLOW_FACTOR * (own ?? DEFAULT_MEDIAN_MS[t]))));
    fast[t] = own === null ? null : Math.min(FAST_CEIL_MS, Math.round(FAST_FACTOR * own));
  }
  return { slow, fast };
}

/** The answer (time to the check or the flip) was slow for this card type. */
export function isSlowAnswer(elapsedMs: number | null | undefined, type: CardType, t: SlowThresholds | null | undefined): boolean {
  if (elapsedMs == null || !t || elapsedMs >= AWAY_MS) return false;
  return elapsedMs > t[type];
}

/**
 * "Bildim" as a rating: Zor when slow, Kolay when very fast on a word already in review (a new
 * word or a learning step never jumps ahead on speed alone), else İyi.
 */
export function knewItRating(
  elapsedMs: number | null | undefined,
  card: { card_type: CardType; state: Card['state'] },
  pace: PaceThresholds | null | undefined,
): RatingValue {
  if (elapsedMs == null || !pace) return Rating.Good;
  if (isSlowAnswer(elapsedMs, card.card_type, pace.slow)) return Rating.Hard;
  const fast = pace.fast[card.card_type];
  if (card.state === CardState.Review && fast !== null && elapsedMs <= fast && elapsedMs >= FAST_FLOOR_MS)
    return Rating.Easy;
  return Rating.Good;
}
