// The text stands still under the finger (decision 0095). A sentence's colours or Turkish arrive
// while the user reads; its words are then new nodes, and a press that began on an old one ends
// without a click anybody hears. So what arrives between the press and its click waits for it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** After the finger is up the click follows; when none comes (a long press), waiting ends here. */
const NO_CLICK_MS = 1000;

/** `value`, except that it does not change while something matching `selector` is pressed. */
export function useHeldWhilePressed<T>(value: T, selector: string): T {
  const [held, setHeld] = useState<{ value: T } | null>(null);
  const shown = held ? held.value : value;
  const onScreen = useRef(shown);
  useLayoutEffect(() => {
    onScreen.current = shown;
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      setHeld(null);
    };
    const down = (e: PointerEvent) => {
      clearTimeout(timer);
      const on = (e.target as Element | null)?.closest?.(selector);
      setHeld(on ? { value: onScreen.current } : null);
    };
    const up = () => {
      clearTimeout(timer);
      timer = setTimeout(release, NO_CLICK_MS);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    // Not in the capture phase: the text's own click handler comes first.
    document.addEventListener('click', release);
    document.addEventListener('pointercancel', release, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('click', release);
      document.removeEventListener('pointercancel', release, true);
    };
  }, [selector]);
  return shown;
}
