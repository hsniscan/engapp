import { describe, expect, it } from 'vitest';
import { scrollToShow } from './useRevealInView';

const view = { top: 50, bottom: 450 };
describe('scrollToShow', () => {
  it('does nothing when the answer is on the screen', () => {
    expect(scrollToShow({ top: 200, bottom: 400 }, view)).toBe(0);
  });
  it('shows the end of an answer that fits', () => {
    expect(scrollToShow({ top: 300, bottom: 500 }, view)).toBe(62);
  });
  it('an answer taller than the area starts at its top', () => {
    expect(scrollToShow({ top: 300, bottom: 1000 }, view)).toBe(238);
  });
});
