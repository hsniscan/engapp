// What closes the reader's word sheet from outside. It is not modal, so the text behind it stays
// usable, and what counts is the event itself, never how long ago something was pressed: on a slow
// phone the click or a focus change can come seconds after the press.
import { useCallback, useEffect, useRef } from 'react';
import type { SheetProps } from '@/ui';

/** A word of the text, or a sentence of the Turkish text. It matches a node already replaced too. */
const IN_TEXT = '[data-t], [data-s][role="button"]';

/**
 * - A press on a word or sentence is not a dismissal: its own click moves the sheet or closes it.
 * - Focus closes the sheet only when the user tabs on in the page behind it. Focus the page moves by itself (the
 *   closing colour legend gives it back, a pressed word takes it) does not.
 * - Escape and a press anywhere else close it, as Radix does.
 */
export function useSheetDismiss(): NonNullable<SheetProps['onInteractOutside']> {
  const tabbing = useRef(false);
  useEffect(() => {
    // The browser moves the focus between the key's down and up.
    const down = (e: KeyboardEvent) => {
      tabbing.current = e.key === 'Tab';
    };
    const over = () => {
      tabbing.current = false;
    };
    document.addEventListener('keydown', down, true);
    document.addEventListener('keyup', over, true);
    document.addEventListener('pointerdown', over, true);
    return () => {
      document.removeEventListener('keydown', down, true);
      document.removeEventListener('keyup', over, true);
      document.removeEventListener('pointerdown', over, true);
    };
  }, []);
  return useCallback((e) => {
    const keep = e.type.endsWith('focusOutside')
      ? !tabbing.current
      : (e.target as Element | null)?.closest?.(IN_TEXT);
    if (keep) e.preventDefault();
  }, []);
}
