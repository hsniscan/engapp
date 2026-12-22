import { describe, expect, it } from 'vitest';
import { isStrayTap, TAP_GUARD_MS } from './tapGuard';

describe('isStrayTap', () => {
  it('drops the second tap of a double tap (90–250 ms), and nothing from 400 ms on', () => {
    for (const ms of [0, 90, 250, TAP_GUARD_MS - 1]) expect(isStrayTap('tap', 1000 + ms, 1000)).toBe(true);
    for (const ms of [TAP_GUARD_MS, 900]) expect(isStrayTap('tap', 1000 + ms, 1000)).toBe(false);
  });
  it('never drops a session shortcut key', () => {
    expect(isStrayTap('key', 1000, 1000)).toBe(false);
  });
});
