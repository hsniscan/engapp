import { describe, expect, it } from 'vitest';
import { longestPartEm, termRowStyle } from './termFit';

describe('the size of the study word', () => {
  it('counts the longest word, not the whole phrase', () => {
    expect(longestPartEm('take care of')).toBe(longestPartEm('take'));
    expect(longestPartEm('misunderstanding')).toBeGreaterThan(longestPartEm('reluctant'));
  });
  it('never says less than the measured width (Newsreader, -0.03em)', () => {
    for (const [word, em] of [
      ['misunderstanding', 7.52],
      ['reluctant', 3.7],
      ['mammoth', 4.41],
      ['illicit', 1.98],
      ['Wimbledon', 4.95],
    ] as const)
      expect(longestPartEm(word)).toBeGreaterThanOrEqual(em);
  });
  it('a hyphen is a place to break', () => {
    expect(longestPartEm('well-known')).toBeLessThan(longestPartEm('wellknown'));
  });
  it('wide letters need more room than narrow ones', () => {
    expect(longestPartEm('mmm')).toBeGreaterThan(longestPartEm('lll'));
  });
  it('a long phrase starts smaller than a word', () => {
    expect(termRowStyle('failure').fontSize).toContain('4.125rem');
    expect(termRowStyle('take something for granted').fontSize).toContain('2.25rem');
  });
});
