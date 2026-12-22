import { describe, expect, it } from 'vitest';
import { sessionEnd, sessionRecall } from './sessionResult';
import { Rating, type RatingValue } from './types';

const a = (noteId: string, rating: RatingValue) => ({ noteId, rating });

describe('sessionRecall', () => {
  it('counts words, not answers; one "Bilemedim" makes a word a missed one', () => {
    expect(
      sessionRecall([
        a('one', Rating.Good),
        a('two', Rating.Again),
        a('three', Rating.Hard),
        a('two', Rating.Good),
        a('four', Rating.Easy),
      ]),
    ).toEqual({ words: 4, remembered: 3, missed: ['two'] });
  });

  it('lists the most often missed word first, then in study order', () => {
    const r = sessionRecall([
      a('one', Rating.Again),
      a('two', Rating.Again),
      a('three', Rating.Again),
      a('three', Rating.Again),
      a('one', Rating.Good),
    ]);
    expect(r.missed).toEqual(['three', 'one', 'two']);
    expect(r.remembered).toBe(0);
  });

  it('an empty session has nothing', () => {
    expect(sessionRecall([])).toEqual({ words: 0, remembered: 0, missed: [] });
  });
});

describe('sessionEnd', () => {
  it('the day is done only when nothing is left, waiting steps included', () => {
    expect(sessionEnd({ extra: false, leftToday: 0 })).toBe('dayDone');
    expect(sessionEnd({ extra: false, leftToday: 3 })).toBe('forNow');
  });

  it('an extra round never claims the day, whatever is left', () => {
    expect(sessionEnd({ extra: true, leftToday: 0 })).toBe('roundDone');
    expect(sessionEnd({ extra: true, leftToday: 3 })).toBe('roundDone');
    expect(sessionEnd({ extra: false, leftToday: null })).toBe('roundDone');
  });
});
