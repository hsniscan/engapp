// The study session's clock (performance.now) in a test's hands: it stands still until the test
// moves it, so neither a fast nor a slow machine changes what a tap or an answer time means
// (domain/tapGuard.ts, domain/pace.ts).
import { afterEach, beforeEach, vi } from 'vitest';
import { TAP_GUARD_MS } from '@/domain/tapGuard';

export function manualClock() {
  let at = 0;
  beforeEach(() => {
    at = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => at);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  return {
    skip: (ms: number) => void (at += ms),
    /** Long enough after the last change of the screen for a tap to count. */
    settle: () => void (at += TAP_GUARD_MS),
  };
}
