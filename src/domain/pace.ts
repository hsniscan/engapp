// Answer pace (v0.5.3 B6, ADR 0071; ADR 0092): the learner says only "Bildim" or "Bilemedim";
// how fast the answer came decides between Zor, İyi and Kolay, against this user's own pace.
//
// Like is compared with like: the time from showing the card to showing its answer (the flip or
// the check) against the median of the same times of the user's own passing answers, kept on
// this device per card type and way of answering (data/pace.ts). review_logs.duration_ms runs
// on to the rating button and holds the reading of the back, so it is not used here.
// Pure: no storage, no clock.
import { type AnswerMode, type Card, CardState, type CardType, type Id, Rating, type RatingValue } from './types';

export const SLOW_FACTOR = 2;
export const SLOW_FLOOR_MS = 8_000;
/** Longer times count as "away" from 60 s on; a threshold near that would never fire. */
export const SLOW_CEIL_MS = 45_000;
export const MIN_SAMPLES = 20;
/** The rolling list: the last answers of one kind. */
export const MAX_SAMPLES = 200;
/** Longer than this the user was away, not thinking: the time says nothing (never slow). */
export const AWAY_MS = 60_000;
/**
 * Fast (Kolay): at most this share of the user's own median. Tuned with the simulation in
 * pace.test.ts: ordinary answers scatter around the median (log-normal, sigma up to 0.5) and
 * stay İyi about 97 times in 100, an answer that came at once is Kolay. Only with MIN_SAMPLES
 * own answers, never above FAST_CEIL_MS, never under FAST_FLOOR_MS (a flip without reading).
 */
export const FAST_FACTOR = 0.4;
export const FAST_CEIL_MS = 2_500;
export const FAST_FLOOR_MS = 400;

/** Ways of answering with a pace of their own; a pick from choices has none (always Zor). */
export type PacedMode = Exclude<AnswerMode, 'choice'>;
export type PaceKey = `${CardType}:${PacedMode}`;

const TYPES: readonly CardType[] = ['recognition', 'cloze', 'image', 'production', 'dictation'];
const MODES: readonly PacedMode[] = ['flip', 'typed'];

/** Median time to the answer (ms) while the user has too few answers of a kind: recall only. */
export const DEFAULT_FLIP_MS = 4_000;
/** The same for a typed answer: listening or reading, recall and typing. */
export const DEFAULT_TYPED_MS: Record<CardType, number> = {
  recognition: 6_000,
  cloze: 7_000,
  image: 8_000,
  production: 8_000,
  dictation: 10_000,
};

/** One passing answer: its log (so an undo can take it back) and its time to the answer. */
export interface PaceSample {
  id: Id;
  ms: number;
}
/** The device's rolling lists, oldest first. */
export type PaceSamples = Partial<Record<PaceKey, PaceSample[]>>;

export interface PaceLimits {
  /** Above this a right answer was slow. */
  slow: number;
  /** At or under this it was fast; null: too few own answers, or a typed answer. */
  fast: number | null;
}
export type PaceThresholds = Record<PaceKey, PaceLimits>;

export function paceKey(type: CardType, mode: AnswerMode): PaceKey | null {
  return mode === 'choice' ? null : `${type}:${mode}`;
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * The lists with this answer added. Zor counts too: it is a pass, and leaving it out would keep
 * a slower learner at the default median (and at Zor) for good. Tekrar, an unread flip, a time
 * away and an answer without a pace (`ms` null: interrupted, or shown again by undo) do not.
 */
export function addPaceSample(
  samples: PaceSamples,
  answer: { id: Id; type: CardType; mode: AnswerMode; rating: RatingValue; ms: number | null },
): PaceSamples {
  const key = paceKey(answer.type, answer.mode);
  const { ms } = answer;
  if (!key || ms === null || answer.rating === Rating.Again || ms < FAST_FLOOR_MS || ms >= AWAY_MS) return samples;
  return { ...samples, [key]: [...(samples[key] ?? []), { id: answer.id, ms }].slice(-MAX_SAMPLES) };
}

/** The lists without an answer that was undone. */
export function removePaceSample(samples: PaceSamples, id: Id): PaceSamples {
  const out: PaceSamples = {};
  for (const [key, list] of Object.entries(samples) as [PaceKey, PaceSample[]][])
    out[key] = list.filter((s) => s.id !== id);
  return out;
}

export function paceThresholds(samples: PaceSamples): PaceThresholds {
  const out = {} as PaceThresholds;
  for (const type of TYPES)
    for (const mode of MODES) {
      const list = samples[`${type}:${mode}`] ?? [];
      const own = list.length >= MIN_SAMPLES ? median(list.map((s) => s.ms)) : null;
      const mid = own ?? (mode === 'flip' ? DEFAULT_FLIP_MS : DEFAULT_TYPED_MS[type]);
      out[`${type}:${mode}`] = {
        slow: Math.min(SLOW_CEIL_MS, Math.max(SLOW_FLOOR_MS, Math.round(SLOW_FACTOR * mid))),
        // Typing speed says little about recall: a typed answer is never Kolay.
        fast: own === null || mode === 'typed' ? null : Math.min(FAST_CEIL_MS, Math.round(FAST_FACTOR * own)),
      };
    }
  return out;
}

const limitsOf = (pace: PaceThresholds | null | undefined, type: CardType, mode: AnswerMode): PaceLimits | null => {
  const key = paceKey(type, mode);
  return (key && pace?.[key]) || null;
};

/** The answer (time to the check or the flip) was slow for this card type and way of answering. */
export function isSlowAnswer(
  elapsedMs: number | null | undefined,
  type: CardType,
  mode: AnswerMode,
  pace: PaceThresholds | null | undefined,
): boolean {
  const limits = limitsOf(pace, type, mode);
  if (elapsedMs == null || !limits || elapsedMs >= AWAY_MS) return false;
  return elapsedMs > limits.slow;
}

/**
 * "Bildim" as a rating: Zor when slow, Kolay when very fast on a word already in review (a new
 * word or a learning step never jumps ahead on speed alone), else İyi. Without a time (null: no
 * pace) it is İyi.
 */
export function knewItRating(
  elapsedMs: number | null | undefined,
  card: { card_type: CardType; state: Card['state'] },
  mode: AnswerMode,
  pace: PaceThresholds | null | undefined,
): RatingValue {
  if (elapsedMs == null) return Rating.Good;
  if (isSlowAnswer(elapsedMs, card.card_type, mode, pace)) return Rating.Hard;
  const fast = limitsOf(pace, card.card_type, mode)?.fast ?? null;
  if (card.state === CardState.Review && fast !== null && elapsedMs <= fast && elapsedMs >= FAST_FLOOR_MS)
    return Rating.Easy;
  return Rating.Good;
}
