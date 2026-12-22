import { describe, expect, it } from 'vitest';
import {
  askedRole,
  isFirstTry,
  isSolved,
  moveWord,
  openRoles,
  pickedPart,
  type PartsQuiz,
  showAll,
  startQuiz,
  summarizeParts,
  tapPart,
  wordRuns,
} from './partsQuiz';
import { placeParts } from './sentenceParts';

const EN = 'One morning a small boat appeared through the fog.';
const TR = 'Bir sabah sisin içinden küçük bir tekne göründü.';
const parts = placeParts(EN, TR, [
  { role: 'z', en: ['One morning'], tr: ['Bir sabah'] },
  { role: 's', en: ['a small boat'], tr: ['küçük bir tekne'] },
  { role: 'v', en: ['appeared'], tr: ['göründü'] },
  { role: 'y', en: ['through the fog'], tr: ['sisin içinden'] },
])!;
const [Z, S, V, Y] = [0, 1, 2, 3];

function play(...taps: (number | null)[]): PartsQuiz {
  return taps.reduce<PartsQuiz>((q, p) => tapPart(q, parts, p).quiz, startQuiz(parts));
}

describe('parts quiz', () => {
  it('asks yüklem, özne, nesne, yer, zaman: only those present', () => {
    expect(startQuiz(parts).steps).toEqual(['v', 's', 'y', 'z']);
    expect(askedRole(startQuiz(parts))).toBe('v');
  });

  it('a right tap opens the role and asks the next one', () => {
    const { quiz, result } = tapPart(startQuiz(parts), parts, V);
    expect(result).toEqual({ kind: 'found', role: 'v', count: 1 });
    expect(openRoles(quiz)).toEqual(['v']);
    expect(askedRole(quiz)).toBe('s');
  });

  it('first miss names the tapped part, second miss shows the asked one', () => {
    const first = tapPart(startQuiz(parts), parts, S);
    expect(first.result).toEqual({ kind: 'hint', asked: 'v', tapped: 's' });
    expect(openRoles(first.quiz)).toEqual([]);
    const second = tapPart(first.quiz, parts, Z);
    expect(second.result).toEqual({ kind: 'shown', role: 'v', count: 1 });
    expect(second.quiz).toMatchObject({ at: 1, misses: 0, missed: ['v'] });
  });

  it('a word outside every part is no miss, however often it is tapped', () => {
    const start = startQuiz(parts);
    expect(tapPart(start, parts, null)).toEqual({ quiz: start, result: { kind: 'outside', asked: 'v' } });
    expect(play(null, null, null)).toEqual(start);
    expect(isFirstTry(play(null, V, null, S, Y, null, Z))).toBe(true);
    // After a real miss it does not show the part either.
    expect(play(S, null)).toEqual(play(S));
  });

  it('found after one miss still counts as missed; misses start again for the next question', () => {
    const q = play(Z, V, Z);
    expect(q).toMatchObject({ at: 1, misses: 1, missed: ['v', 's'] });
  });

  it('a part that has its colour already is no miss', () => {
    const { quiz, result } = tapPart(play(V), parts, V);
    expect(result).toEqual({ kind: 'known', asked: 's', tapped: 'v' });
    expect(quiz).toEqual(play(V));
  });

  it('several clauses: one question per role, any part of it is right', () => {
    const en = 'She opened the door and he left.';
    const two = placeParts(en, 'O kapıyı açtı ve o gitti.', [
      { role: 's', en: ['She'], tr: [] },
      { role: 'v', en: ['opened'], tr: ['açtı'] },
      { role: 'o', en: ['the door'], tr: ['kapıyı'] },
      { role: 's', en: ['he'], tr: [] },
      { role: 'v', en: ['left'], tr: ['gitti'] },
    ])!;
    const q = startQuiz(two);
    expect(q.steps).toEqual(['v', 's', 'o']);
    const { quiz, result } = tapPart(q, two, 4);
    expect(result).toEqual({ kind: 'found', role: 'v', count: 2 });
    expect(askedRole(quiz)).toBe('s');
  });

  it('solved: nothing more to tap', () => {
    const q = play(V, S, Y, Z);
    expect(isSolved(q)).toBe(true);
    expect(isFirstTry(q)).toBe(true);
    expect(tapPart(q, parts, V)).toEqual({ quiz: q, result: null });
  });

  it('"Hepsini göster" opens every part and is not a first try', () => {
    const q = showAll(play(V));
    expect(openRoles(q)).toEqual(['v', 's', 'y', 'z']);
    expect(isFirstTry(q)).toBe(false);
    expect(q.missed).toEqual([]);
    expect(showAll(play(V, S, Y, Z)).skipped).toBe(false);
  });
});

describe('round summary', () => {
  it('counts first tries and names the role missed in the most sentences', () => {
    const clean = play(V, S, Y, Z);
    const missY = play(V, S, Z, Y, Z);
    const missSY = play(V, Z, S, Z, Y, Z);
    expect(summarizeParts([clean, missY, missSY, showAll(startQuiz(parts))])).toEqual({
      sentences: 4,
      firstTry: 1,
      skipped: 1,
      hardest: 'y',
    });
  });

  it('nothing missed: no hardest part', () => {
    expect(summarizeParts([play(V, S, Y, Z)]).hardest).toBeNull();
    expect(summarizeParts([])).toEqual({ sentences: 0, firstTry: 0, skipped: 0, hardest: null });
  });
});

describe('words of the sentence', () => {
  it('runs keep their part and join back to the sentence', () => {
    const runs = wordRuns(EN, parts);
    expect(runs.flatMap((r) => r.pieces.map((p) => p.text)).join('')).toBe(EN);
    expect(runs.find((r) => r.part === S)!.pieces.filter((p) => p.word).map((p) => p.text)).toEqual([
      'a',
      'small',
      'boat',
    ]);
    expect(runs.at(-1)).toEqual({ part: null, pieces: [{ text: '.', word: false, parts: [] }] });
  });

  it('keeps don’t, well-known and 7:30 whole', () => {
    const words = wordRuns("I don't trust the well-known 7:30 bus, sorry.", [])
      .flatMap((r) => r.pieces)
      .filter((p) => p.word)
      .map((p) => p.text);
    expect(words).toEqual(['I', "don't", 'trust', 'the', 'well-known', '7:30', 'bus', 'sorry']);
  });

  it('arrow keys stay inside the sentence', () => {
    expect(moveWord('ArrowRight', 0, 3)).toBe(1);
    expect(moveWord('ArrowDown', 2, 3)).toBe(2);
    expect(moveWord('ArrowLeft', 0, 3)).toBe(0);
    expect(moveWord('Home', 2, 3)).toBe(0);
    expect(moveWord('End', 0, 3)).toBe(2);
    expect(moveWord('a', 1, 3)).toBeNull();
    expect(moveWord('End', 0, 0)).toBeNull();
  });
});

describe('short forms, cut at the apostrophe', () => {
  const en = "It's raining, but they don't mind.";
  const short = placeParts(en, 'Yağmur yağıyor ama aldırmıyorlar.', [
    { role: 's', en: ['It'], tr: [] },
    { role: 'v', en: ["'s raining"], tr: ['Yağmur yağıyor'] },
    { role: 's', en: ['they'], tr: [] },
    { role: 'v', en: ["don't mind"], tr: ['aldırmıyorlar'] },
  ])!;
  const words = wordRuns(en, short).flatMap((r) => r.pieces).filter((p) => p.word);

  it('one written word: both its parts, and no lone "s" to tap', () => {
    expect(words.filter((p) => !p.tail).map((p) => p.text)).toEqual(['It', 'raining', 'but', 'they', "don't", 'mind']);
    expect(words.filter((p) => p.tail)).toEqual([{ text: "'s", word: true, tail: true, parts: [0, 1] }]);
    expect(words[0]).toEqual({ text: 'It', word: true, parts: [0, 1] });
    expect(words.find((p) => p.text === "don't")!.parts).toEqual([3]);
    expect(words.find((p) => p.text === 'but')!.parts).toEqual([]);
    expect(wordRuns(en, short).flatMap((r) => r.pieces).map((p) => p.text).join('')).toBe(en);
  });

  it('a tap on it is right for either part', () => {
    const start = startQuiz(short);
    const verb = tapPart(start, short, pickedPart(start, short, [0, 1]));
    expect(verb.result).toMatchObject({ kind: 'found', role: 'v' });
    const subject = tapPart(verb.quiz, short, pickedPart(verb.quiz, short, [0, 1]));
    expect(subject.result).toMatchObject({ kind: 'found', role: 's' });
    expect(isFirstTry(subject.quiz)).toBe(true);
  });

  it('asked for something else, it means the part without a colour', () => {
    const withTime = [...short, { r: 'z' as const, en: [], tr: [] }];
    const q = { ...startQuiz(short), steps: ['v', 'o', 's'] as const, at: 1 };
    expect(pickedPart(q, withTime, [0, 1])).toBe(0);
    expect(pickedPart(q, withTime, [])).toBeNull();
  });
});
