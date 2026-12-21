import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { knownLeftLine } from './deckUi';

const t = i18n.t.bind(i18n);

describe('knownLeftLine', () => {
  it('says how many words are left to add, with thousands separators', () => {
    expect(
      knownLeftLine(t, { total: 2000, learned: 0, studying: 100, known: 400, fresh: 1500 }),
    ).toBe('%20 biliyorsun · kalan 1.500 kelime');
  });

  it('does not say "kalan 0 kelime" when every word is already in the cards or known', () => {
    const line = knownLeftLine(t, { total: 100, learned: 0, studying: 100, known: 0, fresh: 0 });
    expect(line).toBe('%0 biliyorsun · eklenecek kelime kalmadı');
  });
});
