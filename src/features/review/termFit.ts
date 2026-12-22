// How large the study card's word may be: it grows to 66 px but its longest word always fits on
// one line (2026-12-21: "misunderstandin/g"). Letter widths are Newsreader's, in em, rounded up.
import type { CSSProperties } from 'react';

const CLASSES: [RegExp, number][] = [
  [/[ijlI'’.,:;!|()-]/, 0.35],
  [/[ftrsJ]/, 0.42],
  [/[MW@]/, 1.02],
  [/[mw]/, 0.88],
  [/[A-ZÀ-Ý]/, 0.8],
];
const OTHER = 0.59;
/** The card's word is set with -0.03em between letters. */
const TRACKING = -0.03;

/** Upper estimate of the width of the longest unbreakable part of a term, in em. */
export function longestPartEm(term: string): number {
  const parts = term.split(/\s+|(?<=-)/).filter(Boolean);
  const em = (p: string) =>
    [...p].reduce((n, c) => n + (CLASSES.find(([re]) => re.test(c))?.[1] ?? OTHER) + TRACKING, 0);
  return Math.max(1, ...parts.map(em));
}

/** Round speaker (44 px) and the gap before it, in rem. */
const SPEAKER = '3.5rem';

/**
 * Inline style of the row that holds the word (inside a size container). The word makes room for
 * the speaker beside it down to 40 px (28 px in a result); below that the speaker goes under the word.
 */
export function termRowStyle(term: string, size: 'card' | 'result' = 'card'): CSSProperties {
  const em = longestPartEm(term).toFixed(2);
  const [max, min] =
    size === 'result'
      ? ['2.25rem', '1.75rem']
      : [term.length > 22 ? '2.25rem' : term.length > 14 && /\s/.test(term) ? '3rem' : '4.125rem', '2.5rem'];
  return {
    fontSize: `min(${max}, 100cqi / ${em}, max(${min}, (100cqi - ${SPEAKER}) / ${em}))`,
  };
}

/** The room the word asks for before the speaker wraps. */
export const termBasis = (term: string): CSSProperties => ({
  flexBasis: `min(100%, ${longestPartEm(term).toFixed(2)}em)`,
});
