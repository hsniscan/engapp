import type { TFunction } from 'i18next';
import type { Millis } from '@/domain/types';
import { durationText } from './intervalText';

const MINUTE = 60_000;

/**
 * "10 dk" until a learning step comes back. Both ends are taken in whole minutes, so a step of ten
 * minutes says "10 dk" on every screen, whatever second it is (not "11 dk" on some of them).
 */
export function waitingTime(t: TFunction, at: Millis, now: Millis): string {
  const from = Math.floor(now / MINUTE) * MINUTE;
  const left = Math.max(1, Math.floor((at - from) / MINUTE)) * MINUTE;
  // A number and its unit stay on one line.
  return durationText(t, left).replaceAll(' ', '\u00a0');
}

/** "9 kelime\n10 dk sonra": learning steps that come back later today (a line break in between). */
export function waitingTitle(t: TFunction, count: number, at: Millis | null, now: Millis): string {
  return t('today.waitingTitle', { count, time: at === null ? '' : waitingTime(t, at, now) });
}
