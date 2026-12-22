import { type RefObject, useLayoutEffect } from 'react';

/** Buttons further than this from the bottom edge are out of a toast's way anyway. */
const NEAR_BOTTOM_PX = 80;

/**
 * Toasts appear above the buttons at the bottom of a study screen, never over "Cevabı göster",
 * "Bildim" or "Bitir" (ui/Toast.tsx reads --toast-bottom, at every width). `key`: anything that
 * moves the bar without resizing it.
 */
export function useToastsAbove(bar: RefObject<HTMLElement | null>, key: unknown): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = bar.current;
    if (!el) return;
    const place = () => {
      const { top, bottom } = el.getBoundingClientRect();
      if (window.innerHeight - bottom > NEAR_BOTTOM_PX) root.style.removeProperty('--toast-bottom');
      else root.style.setProperty('--toast-bottom', `${Math.round(window.innerHeight - top + 12)}px`);
    };
    place();
    window.addEventListener('resize', place);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', place);
      observer?.disconnect();
      root.style.removeProperty('--toast-bottom');
    };
  }, [bar, key]);
}
