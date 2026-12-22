// How the reader draws a word (sample "Okuyucu", ADR 0092). Calm on purpose: a known or learned
// word has no mark at all, a likely-new word (and a card not studied yet) sits on a pale field,
// a word being learned has a solid thin line and one that is settling a dotted one; the chosen
// word is white on night blue. The three marks differ in shape, not only in colour; each marked
// word is also described to screen readers ("yeni kelime"), high-contrast modes add a line under
// the field, and the marks can be switched off.
import type { WordMark } from '@/domain/readerView';

/** A field behind the word, lower than the line and clear of the punctuation after it. */
const BOX = 'rounded-sm px-[3px] -ml-0.5 -mr-px leading-[1.32]';
const NEW_CLASS = `${BOX} bg-accent-soft text-accent-text hover:bg-selected contrast-more:underline contrast-more:decoration-2 contrast-more:underline-offset-[5px]`;
const LINE = 'rounded-xs underline underline-offset-[6px] hover:bg-hover';

export const MARK_CLASS: Record<WordMark, string> = {
  new: NEW_CLASS,
  fresh: NEW_CLASS,
  learning: `${LINE} decoration-1 decoration-accent-text`,
  consolidating: `${LINE} decoration-2 decoration-accent-text/70 decoration-dotted`,
  plain: 'rounded-xs hover:bg-hover',
};

/** The chosen word, in place of its mark. */
export const SELECTED_CLASS = `${BOX} bg-accent text-accent-fg`;

/** The same on a coloured part, where the word is inline text. */
export const SELECTED_INLINE_CLASS = 'rounded-sm bg-accent px-1 py-0.5 text-accent-fg';

/** The hidden description each marked word points at (aria-describedby). */
export const MARK_DESCRIPTION_ID = {
  new: 'reader-mark-new',
  fresh: 'reader-mark-fresh',
  learning: 'reader-mark-learning',
  consolidating: 'reader-mark-consolidating',
  target: 'reader-mark-target',
} as const;
