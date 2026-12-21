// Answer pace (ADR 0071 B6, ADR 0092): the thresholds from the user's own answers, and "Bildim"
// as Zor, İyi or Kolay.
import { describe, expect, it } from 'vitest';
import {
  AWAY_MS,
  DEFAULT_MEDIAN_MS,
  FAST_CEIL_MS,
  FAST_FLOOR_MS,
  isSlowAnswer,
  knewItRating,
  median,
  MIN_SAMPLES,
  type PaceSample,
  paceThresholds,
  SLOW_CEIL_MS,
  SLOW_FLOOR_MS,
} from './pace';
import { type Card, CardState, Rating } from './types';

const samples = (
  type: PaceSample['card_type'],
  ms: number,
  n: number,
  rating: PaceSample['rating'] = Rating.Good,
): PaceSample[] => Array.from({ length: n }, () => ({ card_type: type, rating, duration_ms: ms }));

describe('median', () => {
  it('is null without values, else the middle (or the mean of the two middle ones)', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('paceThresholds', () => {
  it('slow is twice, fast a quarter of the median of passing answers', () => {
    const t = paceThresholds([
      ...samples('production', 8_000, 30),
      ...samples('production', 50_000, 40, Rating.Again),
      ...samples('production', 50_000, 40, Rating.Hard),
    ]);
    expect(t.slow.production).toBe(16_000);
    expect(t.fast.production).toBe(2_000);
  });

  it('needs MIN_SAMPLES own answers of the type: a default median stands in for slow, fast is off', () => {
    const few = paceThresholds(samples('dictation', 4_500, MIN_SAMPLES - 1));
    expect(few.slow.dictation).toBe(2 * DEFAULT_MEDIAN_MS.dictation);
    expect(few.fast.dictation).toBeNull();
    const enough = paceThresholds(samples('dictation', 4_500, MIN_SAMPLES));
    expect(enough.slow.dictation).toBe(9_000);
    expect(enough.fast.dictation).toBe(1_125);
    // Another type's answers say nothing about this one.
    expect(enough.fast.recognition).toBeNull();
  });

  it('stays inside its floor and ceilings', () => {
    expect(paceThresholds(samples('recognition', 1_000, 40)).slow.recognition).toBe(SLOW_FLOOR_MS);
    const slowUser = paceThresholds(samples('recognition', 40_000, 40));
    expect(slowUser.slow.recognition).toBe(SLOW_CEIL_MS);
    expect(slowUser.fast.recognition).toBe(FAST_CEIL_MS);
  });

  it('leaves out capped and empty times: the user was away', () => {
    const t = paceThresholds([
      ...samples('cloze', 6_000, MIN_SAMPLES),
      ...samples('cloze', AWAY_MS, 100),
      ...samples('cloze', 0, 100),
    ]);
    expect(t.slow.cloze).toBe(12_000);
    expect(t.fast.cloze).toBe(1_500);
  });
});

describe('isSlowAnswer', () => {
  const { slow } = paceThresholds([]);
  it('flags only answers above the threshold', () => {
    expect(isSlowAnswer(slow.cloze + 1, 'cloze', slow)).toBe(true);
    expect(isSlowAnswer(slow.cloze, 'cloze', slow)).toBe(false);
  });
  it('from 60 s on the user was away, not slow', () => {
    expect(isSlowAnswer(AWAY_MS - 1, 'cloze', slow)).toBe(true);
    expect(isSlowAnswer(AWAY_MS, 'cloze', slow)).toBe(false);
  });
  it('says nothing without a time or thresholds', () => {
    expect(isSlowAnswer(null, 'cloze', slow)).toBe(false);
    expect(isSlowAnswer(undefined, 'cloze', slow)).toBe(false);
    expect(isSlowAnswer(30_000, 'cloze', null)).toBe(false);
  });
});

describe('knewItRating ("Bildim")', () => {
  const card = (state: Card['state'] = CardState.Review) => ({ card_type: 'recognition' as const, state });
  // A median of 6 s: slow above 12 s, fast up to 1.5 s.
  const pace = paceThresholds(samples('recognition', 6_000, MIN_SAMPLES));

  it('slow is Zor, in every state of the card', () => {
    for (const state of [CardState.New, CardState.Learning, CardState.Review, CardState.Relearning])
      expect(knewItRating(12_001, card(state), pace)).toBe(Rating.Hard);
    expect(knewItRating(12_000, card(), pace)).toBe(Rating.Good);
  });

  it('very fast is Kolay, but only on a word already in review', () => {
    expect(knewItRating(1_500, card(), pace)).toBe(Rating.Easy);
    expect(knewItRating(1_501, card(), pace)).toBe(Rating.Good);
    for (const state of [CardState.New, CardState.Learning, CardState.Relearning])
      expect(knewItRating(1_000, card(state), pace)).toBe(Rating.Good);
  });

  it('very fast is İyi while the user has too few own answers', () => {
    const few = paceThresholds(samples('recognition', 6_000, MIN_SAMPLES - 1));
    expect(knewItRating(1_000, card(), few)).toBe(Rating.Good);
    // Slow still counts, against the default median.
    expect(knewItRating(2 * DEFAULT_MEDIAN_MS.recognition + 1, card(), few)).toBe(Rating.Hard);
  });

  it('a flip under 0.4 s was not read: İyi, not Kolay', () => {
    expect(knewItRating(FAST_FLOOR_MS - 1, card(), pace)).toBe(Rating.Good);
    expect(knewItRating(FAST_FLOOR_MS, card(), pace)).toBe(Rating.Easy);
  });

  it('a minute or more is "away": İyi', () => {
    expect(knewItRating(AWAY_MS - 1, card(), pace)).toBe(Rating.Hard);
    expect(knewItRating(AWAY_MS, card(), pace)).toBe(Rating.Good);
    expect(knewItRating(10 * AWAY_MS, card(), pace)).toBe(Rating.Good);
  });

  it('without pace data or a time: İyi', () => {
    expect(knewItRating(30_000, card(), null)).toBe(Rating.Good);
    expect(knewItRating(1_000, card(), undefined)).toBe(Rating.Good);
    expect(knewItRating(null, card(), pace)).toBe(Rating.Good);
  });
});
