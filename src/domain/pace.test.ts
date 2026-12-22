// Answer pace (ADR 0071 B6, ADR 0092): the limits from the user's own times to the answer, and
// "Bildim" as Zor, İyi or Kolay.
import { describe, expect, it } from 'vitest';
import {
  addPaceSample,
  AWAY_MS,
  DEFAULT_FLIP_MS,
  DEFAULT_TYPED_MS,
  FAST_CEIL_MS,
  FAST_FLOOR_MS,
  isSlowAnswer,
  knewItRating,
  MAX_SAMPLES,
  median,
  MIN_SAMPLES,
  type PaceKey,
  type PaceSamples,
  paceThresholds,
  removePaceSample,
  SLOW_CEIL_MS,
  SLOW_FLOOR_MS,
} from './pace';
import { type Card, CardState, Rating, type RatingValue } from './types';

const samples = (key: PaceKey, ms: number, n: number): PaceSamples => ({
  [key]: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, ms })),
});
const FLIP = 'recognition:flip';

describe('median', () => {
  it('is null without values, else the middle (or the mean of the two middle ones)', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('addPaceSample', () => {
  const answer = { id: 'a', type: 'recognition', mode: 'flip', rating: Rating.Good, ms: 3_000 } as const;

  it('keeps passing answers per card type and way of answering, Zor included', () => {
    let s: PaceSamples = {};
    for (const [i, rating] of [Rating.Hard, Rating.Good, Rating.Easy].entries())
      s = addPaceSample(s, { ...answer, id: `a${i}`, rating });
    s = addPaceSample(s, { ...answer, id: 'p', type: 'production', mode: 'typed', ms: 9_000 });
    expect(s).toEqual({
      'recognition:flip': [
        { id: 'a0', ms: 3_000 },
        { id: 'a1', ms: 3_000 },
        { id: 'a2', ms: 3_000 },
      ],
      'production:typed': [{ id: 'p', ms: 9_000 }],
    });
  });

  it('leaves out Tekrar, a pick from choices, no pace, an unread flip and a time away', () => {
    const s = samples(FLIP, 3_000, 2);
    for (const over of [
      { rating: Rating.Again },
      { mode: 'choice' as const },
      { ms: null },
      { ms: FAST_FLOOR_MS - 1 },
      { ms: AWAY_MS },
    ])
      expect(addPaceSample(s, { ...answer, ...over })).toBe(s);
  });

  it('is a rolling list, and an undone answer leaves it', () => {
    let s: PaceSamples = {};
    for (let i = 0; i < MAX_SAMPLES + 5; i++) s = addPaceSample(s, { ...answer, id: `a${i}` });
    expect(s[FLIP]).toHaveLength(MAX_SAMPLES);
    expect(s[FLIP]![0]!.id).toBe('a5');
    expect(removePaceSample(s, 'a7')[FLIP]!.some((x) => x.id === 'a7')).toBe(false);
    expect(removePaceSample(s, 'a7')[FLIP]).toHaveLength(MAX_SAMPLES - 1);
  });
});

describe('paceThresholds', () => {
  it('slow is twice, fast 0.4 of the median', () => {
    const t = paceThresholds(samples('production:flip', 5_000, 30));
    expect(t['production:flip']).toEqual({ slow: 10_000, fast: 2_000 });
  });

  it('needs MIN_SAMPLES own answers of the kind: the default stands in for slow, fast is off', () => {
    const few = paceThresholds(samples(FLIP, 5_000, MIN_SAMPLES - 1));
    expect(few[FLIP]).toEqual({ slow: 2 * DEFAULT_FLIP_MS, fast: null });
    const enough = paceThresholds(samples(FLIP, 5_000, MIN_SAMPLES));
    expect(enough[FLIP]).toEqual({ slow: 10_000, fast: 2_000 });
    // Another kind's answers say nothing about this one: typing is not flipping.
    expect(enough['production:flip'].fast).toBeNull();
    expect(paceThresholds(samples('production:typed', 9_000, 40))['production:flip'].slow).toBe(2 * DEFAULT_FLIP_MS);
  });

  it('a typed answer has a slow limit but is never fast', () => {
    const t = paceThresholds(samples('dictation:typed', 4_500, 40));
    expect(t['dictation:typed']).toEqual({ slow: 9_000, fast: null });
    expect(t['production:typed']).toEqual({ slow: 2 * DEFAULT_TYPED_MS.production, fast: null });
  });

  it('stays inside its floor and ceilings', () => {
    expect(paceThresholds(samples(FLIP, 1_000, 40))[FLIP].slow).toBe(SLOW_FLOOR_MS);
    expect(paceThresholds(samples(FLIP, 40_000, 40))[FLIP]).toEqual({ slow: SLOW_CEIL_MS, fast: FAST_CEIL_MS });
  });
});

describe('isSlowAnswer', () => {
  const pace = paceThresholds({});
  const { slow } = pace['cloze:typed'];
  it('flags only answers above the limit', () => {
    expect(isSlowAnswer(slow + 1, 'cloze', 'typed', pace)).toBe(true);
    expect(isSlowAnswer(slow, 'cloze', 'typed', pace)).toBe(false);
  });
  it('from 60 s on the user was away, not slow', () => {
    expect(isSlowAnswer(AWAY_MS - 1, 'cloze', 'typed', pace)).toBe(true);
    expect(isSlowAnswer(AWAY_MS, 'cloze', 'typed', pace)).toBe(false);
  });
  it('says nothing without a time, limits or a pace (a pick from choices)', () => {
    expect(isSlowAnswer(null, 'cloze', 'typed', pace)).toBe(false);
    expect(isSlowAnswer(undefined, 'cloze', 'typed', pace)).toBe(false);
    expect(isSlowAnswer(30_000, 'cloze', 'typed', null)).toBe(false);
    expect(isSlowAnswer(30_000, 'cloze', 'choice', pace)).toBe(false);
  });
});

describe('knewItRating ("Bildim")', () => {
  const card = (state: Card['state'] = CardState.Review) => ({ card_type: 'recognition' as const, state });
  // A median of 5 s: slow above 10 s, fast up to 2 s.
  const pace = paceThresholds(samples(FLIP, 5_000, MIN_SAMPLES));
  const rate = (ms: number | null, c = card(), p: typeof pace | null | undefined = pace) => knewItRating(ms, c, 'flip', p);

  it('slow is Zor, in every state of the card', () => {
    for (const state of [CardState.New, CardState.Learning, CardState.Review, CardState.Relearning])
      expect(rate(10_001, card(state))).toBe(Rating.Hard);
    expect(rate(10_000)).toBe(Rating.Good);
  });

  it('very fast is Kolay, but only on a word already in review', () => {
    expect(rate(2_000)).toBe(Rating.Easy);
    expect(rate(2_001)).toBe(Rating.Good);
    for (const state of [CardState.New, CardState.Learning, CardState.Relearning])
      expect(rate(1_000, card(state))).toBe(Rating.Good);
  });

  it('very fast is İyi while the user has too few own answers; slow still counts', () => {
    const few = paceThresholds(samples(FLIP, 5_000, MIN_SAMPLES - 1));
    expect(rate(1_000, card(), few)).toBe(Rating.Good);
    expect(rate(2 * DEFAULT_FLIP_MS + 1, card(), few)).toBe(Rating.Hard);
  });

  it('a typed answer is never Kolay', () => {
    const typed = paceThresholds(samples('recognition:typed', 9_000, 40));
    expect(knewItRating(1_000, card(), 'typed', typed)).toBe(Rating.Good);
  });

  it('a flip under 0.4 s was not read: İyi, not Kolay', () => {
    expect(rate(FAST_FLOOR_MS - 1)).toBe(Rating.Good);
    expect(rate(FAST_FLOOR_MS)).toBe(Rating.Easy);
  });

  it('a minute or more is "away": İyi', () => {
    expect(rate(AWAY_MS - 1)).toBe(Rating.Hard);
    expect(rate(AWAY_MS)).toBe(Rating.Good);
    expect(rate(10 * AWAY_MS)).toBe(Rating.Good);
  });

  it('without a pace or a time: İyi', () => {
    expect(rate(30_000, card(), null)).toBe(Rating.Good);
    expect(knewItRating(1_000, card(), 'flip', undefined)).toBe(Rating.Good);
    expect(rate(null)).toBe(Rating.Good);
  });
});

// The audit of 2026-12-21: limits taken from "card shown → rating tap" (reading the back
// included) gave Kolay to every second ordinary answer of a learner who flips after 2 s and reads for 6 s. A learner answers here with a
// log-normal time to the answer; the limits follow from the same rolling list as in the app.
describe('simulated learners', () => {
  /** mulberry32: the same answers on every run. */
  function random(seed: number): () => number {
    let s = seed;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }
  const card = { card_type: 'recognition', state: CardState.Review } as const;

  /** `instantMs`: every tenth answer comes at once. Shares after the first 100 answers. */
  function learner(medianMs: number, sigma: number, instantMs?: number, seed = 7) {
    const r = random(seed);
    const usual: RatingValue[] = [];
    const instant: RatingValue[] = [];
    let list: PaceSamples = {};
    for (let i = 0; i < 4_000; i++) {
      const isInstant = instantMs !== undefined && i % 10 === 0;
      const z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
      const ms = isInstant ? instantMs : medianMs * Math.exp(sigma * z);
      const rating = knewItRating(ms, card, 'flip', paceThresholds(list));
      list = addPaceSample(list, { id: `${i}`, type: 'recognition', mode: 'flip', rating, ms });
      if (i >= 100) (isInstant ? instant : usual).push(rating);
    }
    const share = (xs: RatingValue[], x: RatingValue) => xs.filter((y) => y === x).length / Math.max(1, xs.length);
    return { easy: share(usual, Rating.Easy), hard: share(usual, Rating.Hard), instantEasy: share(instant, Rating.Easy) };
  }

  it.each([
    [1_500, 0.35],
    [1_500, 0.5],
    [2_000, 0.35],
    [2_000, 0.5],
    [3_000, 0.35],
    [3_000, 0.5],
    [6_000, 0.5],
  ])('ordinary answers around %i ms (sigma %f) are Kolay or Zor in under 5 %% (Zor: 10 %%)', (ms, sigma) => {
    const { easy, hard } = learner(ms, sigma);
    expect(easy).toBeLessThan(0.05);
    expect(hard).toBeLessThan(0.1);
  });

  it.each([
    [1_500, 500],
    [2_000, 650],
    [3_000, 900],
  ])('with a usual %i ms, an answer that comes at once (%i ms) is Kolay', (ms, at) => {
    const { instantEasy, easy } = learner(ms, 0.4, at);
    expect(instantEasy).toBeGreaterThan(0.95);
    expect(easy).toBeLessThan(0.05);
  });

  it('a learner much slower than the default is not stuck at Zor', () => {
    expect(learner(12_000, 0.35).hard).toBeLessThan(0.05);
  });
});
