import { describe, expect, it } from 'vitest';
import { missingTurkish, shownSentences, titleTurkish } from './readerSentences';
import type { AnalysedSentence } from './sentenceParts';

const S: AnalysedSentence = { en: 'He left.', tr: 'Gitti.', parts: [{ r: 'v', en: [[3, 7]], tr: [[0, 5]] }] };

describe('the reader’s sentences', () => {
  it('uses an analysis only for exactly these words; the text’s own Turkish stands in', () => {
    expect(shownSentences(['He left.', 'She came.'], new Map([[0, S], [1, S]]))).toEqual([S, null]);
    expect(shownSentences(['He  left.', 'Hm.'], new Map([[0, S]]), ['Gitti.', ' '])).toEqual([
      { en: 'He  left.', tr: 'Gitti.', parts: null },
      null,
    ]);
  });
  it('counts what is missing, without lines that cannot have a Turkish', () => {
    expect(missingTurkish(['He left.', '***', 'She came.'], [S, null, null])).toBe(1);
  });
  it('knows the title’s Turkish only when it is a sentence of the text', () => {
    const list = [{ en: 'The Old Lighthouse.', tr: 'Eski Deniz Feneri', parts: null }, null];
    expect(titleTurkish('The old lighthouse', list)).toBe('Eski Deniz Feneri');
    expect(titleTurkish('A walk', list)).toBeNull();
    expect(titleTurkish('', list)).toBeNull();
  });
});
