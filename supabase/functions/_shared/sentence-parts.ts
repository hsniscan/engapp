// The parts of a sentence, the same in English and Turkish (decision 0095). A part is one job in
// the sentence (who, did what, what, where, when/how); both languages mark it with one colour.
// Pure: the model answers with the parts' words, this file finds them in the two sentences.
// Shared by the edge function ai-sentences, the library job and the app (re-exported by
// src/domain/sentenceParts.ts).

/** s özne · v yüklem · o nesne · y yer ve yön · z zaman ve durum. */
export const PART_ROLES = ['s', 'v', 'o', 'y', 'z'] as const;
export type PartRole = (typeof PART_ROLES)[number];

/** [start, end) in UTF-16 units of the sentence. */
export type PartRange = [start: number, end: number];

export interface SentencePart {
  r: PartRole;
  /** Where the part stands in the English sentence: never empty. */
  en: PartRange[];
  /** … and in the Turkish one: empty when Turkish leaves it to the ending ("taşıyordu"). */
  tr: PartRange[];
}

export interface AnalysedSentence {
  en: string;
  tr: string;
  /** Null: translated, not analysed (a title, a single word, or the analysis did not hold). */
  parts: SentencePart[] | null;
}

/** One part as the model gives it: its words, copied from the sentences. */
export interface PartWords {
  role: string;
  en: string[];
  tr: string[];
}

export interface TextRun {
  text: string;
  /** Index into `parts`, or null for words outside every part ("and", punctuation). */
  part: number | null;
}

const isRole = (r: string): r is PartRole => (PART_ROLES as readonly string[]).includes(r);
const letter = /[\p{L}\p{N}]/u;

/**
 * Typographic quotes, dashes and spaces as their plain forms, one character for one: a model
 * often answers "don't" for "don’t", and the places must stay those of the real sentence.
 */
const fold = (s: string): string =>
  s.replace(/[’‘ʼ`´]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐‑–—]/g, '-').replace(/\s/g, ' ');

/** The first whole-word place of `words` that overlaps nothing taken yet. */
function locate(sentence: string, words: string, taken: readonly PartRange[]): PartRange | null {
  const w = fold(words).trim();
  if (!w) return null;
  for (let at = sentence.indexOf(w); at >= 0; at = sentence.indexOf(w, at + 1)) {
    const end = at + w.length;
    const whole = !(letter.test(sentence[at - 1] ?? '') && letter.test(w[0]!)) &&
      !(letter.test(sentence[end] ?? '') && letter.test(w[w.length - 1]!));
    if (whole && !taken.some(([s, e]) => at < e && end > s)) return [at, end];
  }
  return null;
}

/**
 * The model's parts as places in both sentences, or null when the answer does not hold: an
 * unknown role, words that are not in the sentence, parts on top of each other, or no yüklem.
 * Longer pieces are placed first, so a short one never takes a place inside a longer one.
 */
export function placeParts(en: string, tr: string, words: readonly PartWords[]): SentencePart[] | null {
  if (!words.length) return null;
  const out: SentencePart[] = [];
  for (const w of words) {
    if (!isRole(w.role) || !w.en.length) return null;
    out.push({ r: w.role, en: [], tr: [] });
  }
  for (const lang of ['en', 'tr'] as const) {
    const sentence = fold(lang === 'en' ? en : tr);
    const taken: PartRange[] = [];
    const pieces = words.flatMap((w, part) => w[lang].map((text) => ({ text, part })));
    pieces.sort((a, b) => b.text.trim().length - a.text.trim().length);
    for (const p of pieces) {
      const range = locate(sentence, p.text, taken);
      if (!range) return null;
      taken.push(range);
      out[p.part]![lang].push(range);
    }
  }
  for (const p of out) {
    p.en.sort((a, b) => a[0] - b[0]);
    p.tr.sort((a, b) => a[0] - b[0]);
  }
  return out.some((p) => p.r === 'v') ? out : null;
}

/** Share of a sentence's letters and digits inside its parts, 0..1. */
export function partsCoverage(sentence: string, parts: readonly SentencePart[], lang: 'en' | 'tr'): number {
  const count = (s: string) => s.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  const all = count(sentence);
  if (!all) return 0;
  return parts.flatMap((p) => p[lang]).reduce((n, [a, b]) => n + count(sentence.slice(a, b)), 0) / all;
}

/** Less than this of either sentence coloured: the analysis left something out. */
export const MIN_PARTS_COVERAGE = 0.6;

/**
 * {@link placeParts} plus the check that the parts cover the sentence (only joining words and
 * punctuation may stay outside). What the server and the library job accept.
 */
export function soundParts(en: string, tr: string, words: readonly PartWords[]): SentencePart[] | null {
  const parts = placeParts(en, tr, words);
  if (!parts) return null;
  const ok = (['en', 'tr'] as const).every(
    (lang) => partsCoverage(lang === 'en' ? en : tr, parts, lang) >= MIN_PARTS_COVERAGE,
  );
  return ok ? parts : null;
}

/** The sentence cut into runs, in order, for drawing; ranges out of bounds are ignored. */
export function partRuns(sentence: string, parts: readonly SentencePart[], lang: 'en' | 'tr'): TextRun[] {
  const marks = parts
    .flatMap((p, part) => p[lang].map(([start, end]) => ({ start, end, part })))
    .filter((m) => m.start >= 0 && m.end <= sentence.length && m.start < m.end)
    .sort((a, b) => a.start - b.start);
  const runs: TextRun[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start < at) continue;
    if (m.start > at) runs.push({ text: sentence.slice(at, m.start), part: null });
    runs.push({ text: sentence.slice(m.start, m.end), part: m.part });
    at = m.end;
  }
  if (at < sentence.length) runs.push({ text: sentence.slice(at), part: null });
  return runs;
}
