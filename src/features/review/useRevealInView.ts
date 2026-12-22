import { useLayoutEffect, useRef } from 'react';

const GAP = 12;

/** How far to scroll so that a box shows: its end if it fits, else its start near the top. */
export function scrollToShow(
  box: { top: number; bottom: number },
  view: { top: number; bottom: number },
): number {
  if (box.bottom + GAP <= view.bottom) return 0;
  return Math.max(0, Math.min(box.bottom + GAP - view.bottom, box.top - GAP - view.top));
}

/**
 * When the answer shows on a short screen or at a large text size, its field may start under the
 * bottom bar: bring it into the card's scrolling area (without motion when that is asked for).
 * Only as far as the last part marked `data-reveal` (the word, its meaning) needs: the question keeps its place.
 */
export function useRevealInView() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // After the bottom bar has changed too, so the area has its new height.
    const id = requestAnimationFrame(() => {
      const el = ref.current;
      const area = el?.closest<HTMLElement>('[data-study-scroll]');
      if (!el || !area) return;
      const end = ([...el.querySelectorAll('[data-reveal]')].at(-1) ?? el).getBoundingClientRect().bottom;
      const by = scrollToShow({ top: el.getBoundingClientRect().top, bottom: end }, area.getBoundingClientRect());
      if (by <= 0) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      area.scrollBy?.({ top: by, behavior: still ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return ref;
}
