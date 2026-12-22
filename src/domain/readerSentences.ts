// The Turkish and the parts of a text's sentences as the reader shows them (decision 0095). Pure.
import { isAnalysable } from './sentenceAnalysis';
import type { AnalysedSentence } from './sentenceParts';

/**
 * One entry per reader sentence: its Turkish and parts, null while it has none. The parts are
 * places in exactly these words, so an analysis made for other words is not used. `rowTr`: the
 * Turkish a library text carries itself.
 */
export function shownSentences(
  sentences: readonly string[],
  analysed: ReadonlyMap<number, AnalysedSentence>,
  rowTr?: readonly (string | null | undefined)[] | null,
): (AnalysedSentence | null)[] {
  return sentences.map((en, i) => {
    const a = analysed.get(i);
    if (a?.en === en && a.tr.trim()) return a;
    const tr = rowTr?.[i]?.trim();
    return tr ? { en, tr, parts: null } : null;
  });
}

/** Sentences that can still get a Turkish (a lone "***" cannot). */
export const missingTurkish = (sentences: readonly string[], shown: readonly (AnalysedSentence | null)[]): number =>
  sentences.filter((en, i) => !shown[i] && isAnalysable(en)).length;

/** The title's Turkish, when the title is also a sentence of the text (a pasted heading). */
export function titleTurkish(title: string, shown: readonly (AnalysedSentence | null)[]): string | null {
  const key = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[.…]+$/, '').toLowerCase();
  const want = key(title);
  return (want && shown.find((s) => s && key(s.en) === want)?.tr) || null;
}
