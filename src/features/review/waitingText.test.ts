import { expect, it } from 'vitest';
import i18n from '@/i18n';
import { waitingTime } from './waitingText';

const t = i18n.t.bind(i18n);
const MIN = 60_000;

it('a ten-minute step says "10 dk" at any second, with an exact or a rounded clock', () => {
  for (const second of [0, 1, 29, 31, 59]) {
    const now = 1_000 * MIN + second * 1000;
    const rounded = 1_000 * MIN;
    expect(waitingTime(t, now + 10 * MIN, now)).toBe('10\u00a0dk');
    expect(waitingTime(t, now + 10 * MIN, rounded)).toBe('10\u00a0dk');
  }
  expect(waitingTime(t, 1_000 * MIN + 500, 1_000 * MIN)).toBe('1\u00a0dk');
});
