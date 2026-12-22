import { describe, expect, it } from 'vitest';
import { partRuns, partsCoverage, placeParts, soundParts, type PartWords } from './sentenceParts';

const en = 'One morning a small boat appeared through the fog.';
const tr = 'Bir sabah sisin içinden küçük bir tekne göründü.';
const words: PartWords[] = [
  { role: 'z', en: ['One morning'], tr: ['Bir sabah'] },
  { role: 's', en: ['a small boat'], tr: ['küçük bir tekne'] },
  { role: 'v', en: ['appeared'], tr: ['göründü'] },
  { role: 'y', en: ['through the fog'], tr: ['sisin içinden'] },
];

describe('placeParts', () => {
  it('finds every part in both languages', () => {
    const parts = placeParts(en, tr, words)!;
    expect(parts.map((p) => [p.r, en.slice(...p.en[0]!), tr.slice(...p.tr[0]!)])).toEqual([
      ['z', 'One morning', 'Bir sabah'],
      ['s', 'a small boat', 'küçük bir tekne'],
      ['v', 'appeared', 'göründü'],
      ['y', 'through the fog', 'sisin içinden'],
    ]);
  });
  it('a subject Turkish leaves out has no Turkish place', () => {
    const parts = placeParts('She was carrying a book.', 'Bir kitap taşıyordu.', [
      { role: 's', en: ['She'], tr: [] },
      { role: 'v', en: ['was carrying'], tr: ['taşıyordu'] },
      { role: 'o', en: ['a book'], tr: ['Bir kitap'] },
    ])!;
    expect(parts[0]!.tr).toEqual([]);
  });
  it('a verb in two pieces, and whole words only', () => {
    const parts = placeParts('Did he see his hat?', 'Şapkasını gördü mü?', [
      { role: 's', en: ['he'], tr: [] },
      { role: 'v', en: ['Did', 'see'], tr: ['gördü mü'] },
      { role: 'o', en: ['his hat'], tr: ['Şapkasını'] },
    ])!;
    expect(parts[1]!.en).toEqual([[0, 3], [7, 10]]);
    expect(placeParts('The theatre opened.', 'x açıldı.', [{ role: 'v', en: ['eat'], tr: [] }])).toBeNull();
  });
  it('refuses words that are not there, unknown roles, overlaps and a missing verb', () => {
    expect(placeParts(en, tr, [...words, { role: 'o', en: ['a big boat'], tr: [] }])).toBeNull();
    expect(placeParts(en, tr, [...words, { role: 'q', en: ['.'], tr: [] }])).toBeNull();
    expect(placeParts(en, tr, [...words, { role: 'o', en: ['small boat'], tr: [] }])).toBeNull();
    expect(placeParts(en, tr, words.filter((w) => w.role !== 'v'))).toBeNull();
    expect(placeParts(en, tr, [])).toBeNull();
  });
});

describe('typographic characters', () => {
  it('finds plain quotes in a sentence with curly ones, at the real places', () => {
    const s = 'I don’t know.';
    const parts = placeParts(s, 'Bilmiyorum.', [
      { role: 's', en: ['I'], tr: [] },
      { role: 'v', en: ["don't know"], tr: ['Bilmiyorum'] },
    ])!;
    expect(s.slice(...parts[1]!.en[0]!)).toBe('don’t know');
  });
});

describe('soundParts', () => {
  it('accepts a full analysis and refuses one that leaves most of a sentence out', () => {
    const parts = soundParts(en, tr, words)!;
    expect(partsCoverage(en, parts, 'en')).toBe(1);
    expect(soundParts(en, tr, words.filter((w) => w.role === 'v' || w.role === 'z'))).toBeNull();
    expect(partsCoverage('…', [], 'en')).toBe(0);
  });
});

describe('partRuns', () => {
  it('gives the whole sentence back, in order', () => {
    const parts = placeParts(en, tr, words)!;
    for (const [lang, s] of [['en', en], ['tr', tr]] as const) {
      const runs = partRuns(s, parts, lang);
      expect(runs.map((r) => r.text).join('')).toBe(s);
      expect(runs.filter((r) => r.part !== null)).toHaveLength(4);
    }
    expect(partRuns(en, [], 'en')).toEqual([{ text: en, part: null }]);
  });
});
