// The on-screen keyboard covers a sheet that sits at the bottom of the page: most phone browsers
// shrink only the visual viewport, not the page. The sheet reads two variables from here: how
// far to stand above the page's bottom, and how much height is really visible.
import { useCallback } from 'react';

/** Below this the difference is a browser bar, not a keyboard. */
const MIN_KEYBOARD_PX = 80;

/** Ref callback: keeps `--keyboard` and `--visible-height` on the element while it is mounted. */
export function useKeyboardInset(): (el: HTMLElement | null) => (() => void) | undefined {
  return useCallback((el) => {
    const vv = window.visualViewport;
    if (!el || !vv) return undefined;
    const update = () => {
      // Pinch zoom also shrinks the visual viewport; that is no keyboard.
      const covered = vv.scale > 1.01 ? 0 : window.innerHeight - vv.height - vv.offsetTop;
      if (covered < MIN_KEYBOARD_PX) {
        el.style.removeProperty('--keyboard');
        el.style.removeProperty('--visible-height');
        return;
      }
      el.style.setProperty('--keyboard', `${Math.round(covered)}px`);
      el.style.setProperty('--visible-height', `${Math.round(vv.height)}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
}
