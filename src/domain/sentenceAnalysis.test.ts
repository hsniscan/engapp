import { describe, expect, it } from 'vitest';
import {
  analysisByEnglish,
  analysisChunks,
  gradedAnalysis,
  isAnalysable,
  isStudyable,
  joinPieces,
  missingSentences,
  pairKey,
  pickStudySentences,
  planRequests,
  readerSentences,
  senseAnalysis,
  splitLong,
  storedParts,
  type StudySentence,
} from './sentenceAnalysis';
import { placeParts, type SentencePart } from './sentenceParts';

const EN = 'The sea was calm.';
const TR = 'Deniz sakindi.';
const PARTS: SentencePart[] = placeParts(EN, TR, [
  { role: 's', en: ['The sea'], tr: ['Deniz'] },
  { role: 'v', en: ['was calm'], tr: ['sakindi'] },
])!;

describe('a card sentence', () => {
  const sense = { source_sentence: EN, source_sentence_tr: TR, source_sentence_parts: storedParts(EN, TR, PARTS) };
  it('shows its parts only for exactly the two sentences they were made for', () => {
    expect(senseAnalysis(sense)).toEqual({ en: EN, tr: TR, parts: PARTS });
    expect(senseAnalysis({ ...sense, source_sentence_tr: 'Deniz durgundu.' })?.parts).toBeNull();
    expect(senseAnalysis({ ...sense, source_sentence: 'the sea was calm.' })?.parts).toBeNull();
    expect(senseAnalysis({ ...sense, source_sentence_tr: null })).toBeNull();
    expect(storedParts(EN, TR, null)).toBeNull();
  });
});

describe('text sentences', () => {
  it('uses the reader’s sentence numbers', () => {
    expect(readerSentences(`Old Harbour\n\n${EN} Mr. Lee waited.`)).toEqual(['Old Harbour', EN, 'Mr. Lee waited.']);
  });
  it('asks for each missing sentence once, from the place the reader is at', () => {
    const list = ['One boat came.', '* * *', EN, 'One boat came.', 'It left.'];
    expect(missingSentences(list, new Map([[EN, 1]]), 3).map((s) => s.i)).toEqual([3, 4]);
    expect(missingSentences(list, new Map(), 0).map((s) => s.i)).toEqual([0, 2, 4]);
    expect(isAnalysable('x'.repeat(12_001))).toBe(false);
  });
  it('keeps requests within twelve sentences and the character limit', () => {
    const s = (n: number) => ({ en: 'x'.repeat(n) });
    expect(analysisChunks(Array.from({ length: 25 }, () => s(20))).map((c) => c.length)).toEqual([12, 12, 1]);
    expect(analysisChunks([s(1000), s(1000), s(1000), s(1000), s(1000)]).map((c) => c.length)).toEqual([2, 2, 1]);
    expect(analysisChunks([])).toEqual([]);
  });
  it('an analysed row wins over a translated one; deleted rows are gone', () => {
    const none = { en: EN, tr: TR, parts: null };
    const full = { en: EN, tr: TR, parts: PARTS };
    for (const order of [[none, full], [full, none]])
      expect(analysisByEnglish(order.map((x) => ({ deleted_at: null, sentences: [x] }))).get(EN)).toBe(full);
    expect(analysisByEnglish([{ deleted_at: 5, sentences: [full] }]).size).toBe(0);
  });
  it('library sentences: by reader index, parts dropped when spaces were folded', () => {
    const row = { en: EN, tr: TR, audio_key: null, p: 0 };
    const m = gradedAnalysis([{ ...row, parts: PARTS }, { ...row, en: ' ', tr: 'x' }, { ...row, en: 'The  sea was calm.', parts: PARTS, p: 1 }, row]);
    expect([...m].map(([i, s]) => [i, s.en, s.parts !== null])).toEqual([[0, EN, true], [1, EN, false], [2, EN, false]]);
  });
});

describe('a sentence too long for one question', () => {
  it('is cut at ; or :, else a comma, else a space, and loses nothing', () => {
    const cut = (s: string) => splitLong(s, 30);
    expect(cut('short one')).toEqual(['short one']);
    expect(cut('one two, three four; five six, seven eight')).toEqual(['one two, three four; ', 'five six, seven eight']);
    expect(cut('one two three four, five six seven')).toEqual(['one two three four, ', 'five six seven']);
    expect(cut('one two three four five six seven eight')).toEqual(['one two three four five six ', 'seven eight']);
    for (const s of ['x'.repeat(95), `a${'😀'.repeat(40)}`, `${'word, '.repeat(30)};end`]) {
      const p = cut(s);
      expect(p.join('')).toBe(s);
      expect(p.every((x) => x.length <= 30 && !/^[\uDC00-\uDFFF]/.test(x))).toBe(true);
    }
  });
  it('comes back as one, with the parts at their real places', () => {
    const second = { en: 'the wind was cold.', tr: 'rüzgâr soğuktu.', parts: placeParts('the wind was cold.', 'rüzgâr soğuktu.', [{ role: 'v', en: ['was cold'], tr: ['soğuktu'] }]) };
    const whole = joinPieces([{ en: 'The sea was calm; ', tr: 'Deniz sakindi;', parts: PARTS }, second]);
    expect(whole).toMatchObject({ en: 'The sea was calm; the wind was cold.', tr: 'Deniz sakindi; rüzgâr soğuktu.' });
    expect(whole.parts!.map((p) => [whole.en.slice(...p.en[0]!), whole.tr.slice(...p.tr[0]!)])).toEqual([['The sea', 'Deniz'], ['was calm', 'sakindi'], ['was cold', 'soğuktu']]);
    expect(joinPieces([{ en: 'a', tr: 'b', parts: null }]).parts).toBeNull();
  });
  it('is complete only with its last piece, also over several requests', () => {
    const long = `${'word '.repeat(1100)}end`;
    const plan = planRequests([{ en: long }, { en: 'Hi there.' }]);
    expect(plan.requests.length).toBe(3);
    expect(plan.requests.flat().every((s) => s.en.length <= 1000)).toBe(true);
    const reply = (n: number) => plan.requests[n]!.map((s) => ({ i: s.i, tr: `t${s.i}`, parts: null }));
    expect(plan.answer(reply(0)).size).toBe(0);
    expect(plan.answer(reply(1)).size).toBe(0);
    const out = plan.answer(reply(2));
    expect(out.get(0)).toMatchObject({ en: long, tr: 't0 t1 t2 t3 t4 t5' });
    expect(out.get(1)?.tr).toBe('t6');
  });
});

describe('practice sentences', () => {
  const s = (n: number, source: StudySentence['source']): StudySentence => ({
    en: `${source} ${n}`, tr: TR, parts: PARTS, key: pairKey(`${source} ${n}`, TR), source, label: 'x', noteId: null,
  });
  it('own cards first, then texts, then the library; the seed fixes the order', () => {
    const all = [1, 2, 3, 4, 5, 6].flatMap((n) => [s(n, 'library'), s(n, 'text'), s(n, 'card')]);
    const a = pickStudySentences([...all, ...all], { limit: 14, seed: 7 });
    expect(a.map((x) => x.source)).toEqual([...Array(6).fill('card'), ...Array(6).fill('text'), 'library', 'library']);
    expect(new Set(a.map((x) => x.en)).size).toBe(14);
    expect(pickStudySentences([...all].reverse(), { limit: 14, seed: 7 })).toEqual(a);
    expect(pickStudySentences(all, { limit: 14, seed: 8 })).not.toEqual(a);
  });
  it('leaves out a sentence with a real word outside its parts: the quiz would call it wrong', () => {
    const en = 'The old boat came home and it left quickly.';
    const tr = 'Eski tekne eve geldi ve hızla ayrıldı.';
    const all = [
      { role: 's', en: ['The old boat'], tr: ['Eski tekne'] },
      { role: 'v', en: ['came'], tr: ['geldi'] },
      { role: 'y', en: ['home'], tr: ['eve'] },
      { role: 's', en: ['it'], tr: [] },
      { role: 'v', en: ['left'], tr: ['ayrıldı'] },
      { role: 'z', en: ['quickly'], tr: ['hızla'] },
    ];
    const of = (w: typeof all) => ({ en, tr, parts: placeParts(en, tr, w) });
    expect(isStudyable(of(all))).toBe(true); // only "and" is outside
    expect(isStudyable(of(all.filter((p) => p.role !== 'z')))).toBe(false);
    expect(isStudyable(of(all.filter((p) => p.en[0] !== 'it')))).toBe(false);
  });
  it('leaves out what has no parts, one part or too many words', () => {
    expect(isStudyable({ en: EN, tr: TR, parts: PARTS })).toBe(true);
    expect(isStudyable({ en: EN, tr: TR, parts: null })).toBe(false);
    expect(isStudyable({ en: EN, tr: TR, parts: PARTS.slice(1) })).toBe(false);
    expect(isStudyable({ en: 'word '.repeat(23).trim(), tr: TR, parts: PARTS })).toBe(false);
  });
});
