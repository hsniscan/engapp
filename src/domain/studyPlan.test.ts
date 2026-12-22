import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ANSWERS_PER_NEW,
  answersLeft,
  EXTRA_MODE_NEW_DEFAULT,
  extraAfterStep,
  extraModeNewAllowed,
  fairShares,
  minutesFor,
  planToday,
  sessionShare,
  shareNewBudget,
  shareReviewBudget,
} from './studyPlan';

describe('planToday (ADR 0055)', () => {
  it('counts every mode and names the first one with cards', () => {
    const plan = planToday(
      {
        word: { review: 0, learning: 0, fresh: 0 },
        production: { review: 20, learning: 0, fresh: 9 },
        cloze: { review: 28, learning: 0, fresh: 0 },
      },
      10,
    );
    expect(plan.left).toBe(57);
    expect(plan.next).toBe('production');
    expect(plan.waiting).toEqual(['production', 'cloze']);
  });

  it('estimates with the learning steps of new cards', () => {
    // 15 new words at 10 s: 15 × 2.5 answers = 37.5 answers → 7 minutes, not 3.
    expect(answersLeft({ review: 0, learning: 0, fresh: 15 })).toBe(15 * ANSWERS_PER_NEW);
    expect(planToday({ word: { review: 0, learning: 0, fresh: 15 } }, 10).minutes).toBe(7);
    expect(minutesFor(0, 10)).toBe(0);
    expect(minutesFor(1, 10)).toBe(1);
  });

  it('is done when nothing is left', () => {
    const plan = planToday({ word: { review: 0, learning: 0, fresh: 0 } }, 10);
    expect(plan).toMatchObject({ left: 0, minutes: 0, next: null });
  });
});

describe('fairShares', () => {
  it('splits evenly and hands unused shares on', () => {
    expect(fairShares(10, { word: 100, production: 100, cloze: 100, dictation: 100 })).toEqual({ word: 3, production: 3, cloze: 2, dictation: 2 });
    expect(fairShares(10, { word: 100, production: 1 })).toEqual({ word: 9, production: 1, cloze: 0, dictation: 0 });
    expect(fairShares(10, { word: 3 })).toEqual({ word: 3, production: 0, cloze: 0, dictation: 0 });
    expect(fairShares(10, { word: 100, production: 100 }, { word: 2 })).toEqual({ word: 7, production: 3, cloze: 0, dictation: 0 });
  });
});

describe('shareNewBudget (ADR 0062)', () => {
  const plenty = { word: 50, production: 50, cloze: 50, dictation: 50 };
  it('never gives more than the total over all modes', () => {
    const a = shareNewBudget({ total: 10, introduced: {}, available: plenty });
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBe(10);
    expect(a.word).toBe(4);
  });
  it('gives a new user the whole budget in Kelime', () => {
    expect(shareNewBudget({ total: 10, introduced: {}, available: { word: 30 } }).word).toBe(10);
  });
  it('keeps the split over the day: a mode studied first does not take the others share', () => {
    const later = shareNewBudget({ total: 10, introduced: { word: 4 }, available: { word: 46, production: 50, cloze: 50, dictation: 50 } });
    expect(later.word).toBe(0);
    expect(later.production + later.cloze + later.dictation).toBe(6);
  });
  it('honours the per-mode limits and the extra allowance', () => {
    const a = shareNewBudget({ total: 10, introduced: {}, available: plenty, caps: { production: 0, cloze: 1, dictation: 0 } });
    expect(a).toEqual({ word: 9, production: 0, cloze: 1, dictation: 0 });
    const b = shareNewBudget({ total: 0, introduced: {}, available: { cloze: 7 }, extra: { cloze: 5 } });
    expect(b.cloze).toBe(5);
    // The extra is used up as cards are introduced: 2 of 5 done → 3 left, not 5 again.
    const c = shareNewBudget({ total: 2, introduced: { word: 4 }, available: { word: 10 }, extra: { word: 5 } });
    expect(c.word).toBe(3);
  });
  it('stops at the total even when modes went over their share earlier', () => {
    const a = shareNewBudget({ total: 10, introduced: { word: 9 }, available: plenty });
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBe(1);
  });
});

describe('shareReviewBudget (ADR 0062)', () => {
  it('gives every mode a fair part of the catch-up budget', () => {
    const due = { word: 300, production: 60, cloze: 40 };
    const s = shareReviewBudget(90, {}, due)!;
    expect(s).toEqual({ word: 30, production: 30, cloze: 30, dictation: 0 });
  });
  it('passes unused shares on and counts what was done today', () => {
    expect(shareReviewBudget(80, {}, { word: 300, production: 5 })).toEqual({ word: 75, production: 5, cloze: 0, dictation: 0 });
    // Kelime did 30 of 90 already: its share is 45, the rest goes to Üretim.
    expect(shareReviewBudget(60, { word: 30 }, { word: 300, production: 100 })).toEqual({ word: 15, production: 45, cloze: 0, dictation: 0 });
    expect(shareReviewBudget(null, {}, { word: 1 })).toBeNull();
  });
});

describe('extraModeNewAllowed (ADR 0079)', () => {
  it('uses the mode limit or the default, counts what was introduced, adds the extra', () => {
    expect(extraModeNewAllowed({ cap: null, introduced: 0, available: 50 })).toBe(EXTRA_MODE_NEW_DEFAULT);
    expect(extraModeNewAllowed({ cap: 4, introduced: 1, available: 50 })).toBe(3);
    expect(extraModeNewAllowed({ cap: 4, introduced: 1, available: 2 })).toBe(2);
    expect(extraModeNewAllowed({ cap: 0, introduced: 0, available: 9, extra: 5 })).toBe(5);
    // Two of the five extra cards already used beyond the limit.
    expect(extraModeNewAllowed({ cap: 0, introduced: 2, available: 9, extra: 5 })).toBe(3);
    expect(extraModeNewAllowed({ cap: 3, introduced: 3, available: 9 })).toBe(0);
  });
});

describe('extraAfterStep: "+N yeni kelime" really brings N', () => {
  it('a deck session went far past the limit: the step is still N, not swallowed', () => {
    // Limit 10, 30 introduced: 20 over, so an allowance of 5 would all count as used.
    expect(shareNewBudget({ total: 10, introduced: { word: 30 }, available: { word: 40 }, extra: { word: 5 } }).word).toBe(0);
    const extra = extraAfterStep({ step: 5, extra: 0, introduced: 30, limit: 10 });
    expect(shareNewBudget({ total: 10, introduced: { word: 30 }, available: { word: 40 }, extra: { word: extra } }).word).toBe(5);
  });
  it('is the plain sum on a normal day', () => {
    expect(extraAfterStep({ step: 5, extra: 0, introduced: 10, limit: 10 })).toBe(5);
    expect(extraAfterStep({ step: 5, extra: 5, introduced: 12, limit: 10 })).toBe(10);
    expect(extraAfterStep({ step: 5, extra: 0, introduced: 3, limit: 10 })).toBe(5);
  });
  it('raises what may be introduced by exactly N (or by all that wait), in every mode', () => {
    const n = fc.integer({ min: 0, max: 60 });
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), n, n, n, n, (step, extra, introduced, limit, available) => {
        const next = extraAfterStep({ step, extra, introduced, limit });
        const word = (e: number) =>
          shareNewBudget({ total: limit, introduced: { word: introduced }, available: { word: available }, extra: { word: e } }, ['word']).word;
        const mode = (e: number) => extraModeNewAllowed({ cap: limit, introduced, available, extra: e });
        for (const allowed of [word, mode]) expect(allowed(next)).toBe(Math.min(available, allowed(extra) + step));
      }),
    );
  });
});

describe('sessionShare (what the study button brings)', () => {
  const kinds = ['learning', 'review', 'review', 'new', 'new'] as const;
  it('takes the queue in order up to the session length', () => {
    expect(sessionShare(kinds, 4, 10)).toMatchObject({ learning: 1, review: 2, fresh: 1, cards: 4, rest: 1 });
  });
  it('without a length takes everything', () => {
    expect(sessionShare(kinds, null, 10)).toMatchObject({ cards: 5, rest: 0 });
    expect(sessionShare([], 20, 10)).toMatchObject({ cards: 0, minutes: 0, rest: 0 });
  });
  it('its minutes are of its own cards only', () => {
    expect(sessionShare(kinds, 1, 60).minutes).toBeLessThan(sessionShare(kinds, null, 60).minutes);
  });
});
