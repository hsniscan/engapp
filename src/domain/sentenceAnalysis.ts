// The Turkish and the parts of the learner's sentences on the device (decision 0095). Pure.
//
// Three places keep them: a library text's sentences (shared, `parts` in graded_bodies), the
// user's own texts (UserSentences rows, private) and a card's own sentence (senses
// source_sentence_tr + source_sentence_parts). The data layer (data/sentenceParts.ts) reads
// them; the rules for finding, asking and choosing are here.
import {
  MAX_ANALYSIS_EN_CHARS,
  MAX_ANALYSIS_SENTENCES,
  MAX_ANALYSIS_TOTAL_CHARS,
} from '../../supabase/functions/_shared/analysis-contract';
import { gradedReaderBody, type GradedSentenceRow } from './library';
import { seededShuffle } from './practice';
import { tokenizeReaderText } from './readerTokens';
import { type AnalysedSentence, partRuns, type SentencePart } from './sentenceParts';
import type { Id, Sense, SyncedRow } from './types';

/**
 * One analysed chunk of a user's own text (`user_sentences`, synced, private like the text and
 * never copied to another account). Sentences are found by their English, not by position: the
 * text never changes, the way it is cut into sentences may.
 */
export interface UserSentences extends SyncedRow {
  text_id: Id;
  sentences: AnalysedSentence[];
}

/** A card sentence's parts with the key of the two sentences they were made for. */
export interface StoredParts {
  k: string;
  parts: SentencePart[];
}

/**
 * Key of a sentence pair, exact to the character (FNV-1a, two lengths): an edit on a device that
 * does not know the parts leaves them behind, and then they must not be drawn.
 */
export function pairKey(en: string, tr: string): string {
  let h = 0x811c9dc5;
  const s = `${en}\u0000${tr}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16).padStart(8, '0')}-${en.length}-${tr.length}`;
}

export const storedParts = (en: string, tr: string, parts: SentencePart[] | null): StoredParts | null =>
  parts ? { k: pairKey(en, tr), parts } : null;

/** A card's own sentence with its Turkish; parts only when they are of exactly these two. */
export function senseAnalysis(
  s: Pick<Sense, 'source_sentence' | 'source_sentence_tr' | 'source_sentence_parts'>,
): AnalysedSentence | null {
  const en = s.source_sentence;
  const tr = s.source_sentence_tr;
  if (!en?.trim() || !tr?.trim()) return null;
  const p = s.source_sentence_parts;
  return { en, tr, parts: p && p.k === pairKey(en, tr) ? p.parts : null };
}

/** Longest "sentence" translated (text without full stops); a stored row stays small with it. */
export const MAX_SENTENCE_CHARS = 12_000;

/** Something to translate. A sentence too long for one question is asked in pieces. */
export const isAnalysable = (en: string): boolean =>
  en.length <= MAX_SENTENCE_CHARS && /\p{L}{2}/u.test(en);

/**
 * A sentence in pieces of at most `max` characters that give it back when joined: cut after the
 * last ; or :, else the last comma, else between words, in the second half of the room there is.
 */
export function splitLong(en: string, max = MAX_ANALYSIS_EN_CHARS): string[] {
  const out: string[] = [];
  let rest = en;
  while (rest.length > max) {
    const room = rest.slice(0, max);
    let cut = 0;
    for (const re of [/[;:]\s+/g, /,\s+/g, /\s+/g]) {
      for (const m of room.matchAll(re)) cut = m.index + m[0].length;
      if (cut > max / 2) break;
      cut = 0;
    }
    // One endless word: never between the halves of a surrogate pair.
    if (!cut) cut = /[\uD800-\uDBFF]/.test(rest[max - 1]!) ? max - 1 : max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return rest ? [...out, rest] : out;
}

/** The answers of a sentence's pieces as one; parts of a piece without any are left out. */
export function joinPieces(pieces: readonly AnalysedSentence[]): AnalysedSentence {
  let en = '';
  let tr = '';
  const parts: SentencePart[] = [];
  for (const p of pieces) {
    if (tr) tr += ' ';
    const shift = (by: number) => ([a, b]: [number, number]): [number, number] => [a + by, b + by];
    for (const x of p.parts ?? [])
      parts.push({ r: x.r, en: x.en.map(shift(en.length)), tr: x.tr.map(shift(tr.length)) });
    en += p.en;
    tr += p.tr;
  }
  return { en, tr, parts: parts.length ? parts : null };
}

/** A sentence to ask for; `tr`: the Turkish it already has (only its parts are asked for). */
export interface Question {
  en: string;
  tr?: string | null;
}
export interface AskedPiece {
  i: number;
  en: string;
  tr?: string;
}

/**
 * Questions as requests, and their answers put together again. `answer` takes one response and
 * gives the questions that are complete with it (index into `questions`); a long sentence is
 * complete when its last piece has come.
 */
export function planRequests(questions: readonly Question[]): {
  requests: AskedPiece[][];
  answer: (rows: readonly { i: number; tr: string; parts: SentencePart[] | null }[]) => Map<number, AnalysedSentence>;
} {
  const owner: { q: number; k: number }[] = [];
  const got: (AnalysedSentence | undefined)[][] = [];
  const asked: AskedPiece[] = [];
  questions.forEach((question, q) => {
    const pieces = question.tr ? [question.en] : splitLong(question.en);
    got.push(pieces.map(() => undefined));
    pieces.forEach((en, k) => {
      // Numbers or signs only: the same in Turkish.
      if (!/\p{L}/u.test(en)) {
        got[q]![k] = { en, tr: en.trim(), parts: null };
        return;
      }
      asked.push({ i: owner.length, en, ...(question.tr ? { tr: question.tr } : {}) });
      owner.push({ q, k });
    });
  });
  return {
    requests: analysisChunks(asked),
    answer: (rows) => {
      const touched = new Set<number>();
      for (const r of rows) {
        const o = owner[r.i];
        if (!o) continue;
        const { en } = asked[r.i]!;
        got[o.q]![o.k] = { en, tr: r.tr, parts: r.parts };
        touched.add(o.q);
      }
      const out = new Map<number, AnalysedSentence>();
      for (const q of touched) {
        const pieces = got[q]!;
        if (pieces.every((p) => p !== undefined)) out.set(q, joinPieces(pieces));
      }
      return out;
    },
  };
}

/** The English of every reader sentence of a plain text, by reader index. */
export const readerSentences = (body: string): string[] =>
  tokenizeReaderText(body).sentences.map((s) => body.slice(s.start, s.end));

/** A library text's sentences by reader index (the reader's spans, one to one). */
export function gradedAnalysis(sentences: readonly GradedSentenceRow[]): Map<number, AnalysedSentence> {
  const { body, spans } = gradedReaderBody(sentences);
  const out = new Map<number, AnalysedSentence>();
  spans.forEach((span, reader) => {
    const row = sentences[span.index]!;
    if (!row.tr) return;
    const en = body.slice(span.start, span.end);
    // The parts are places in the stored sentence; folded spaces would move them.
    out.set(reader, { en, tr: row.tr, parts: en === row.en ? (row.parts ?? null) : null });
  });
  return out;
}

/** Stored sentences by their English; an analysed one wins over a translated one. */
export function analysisByEnglish(
  rows: readonly Pick<UserSentences, 'sentences' | 'deleted_at'>[],
): Map<string, AnalysedSentence> {
  const out = new Map<string, AnalysedSentence>();
  for (const r of rows) {
    if (r.deleted_at !== null) continue;
    for (const s of r.sentences) if (!out.get(s.en)?.parts) out.set(s.en, s);
  }
  return out;
}

/**
 * The sentences still without Turkish, each once, starting at reader index `from` (what the
 * reader looks at comes first) and then from the top.
 */
export function missingSentences(
  sentences: readonly string[],
  have: ReadonlyMap<string, unknown>,
  from = 0,
): { i: number; en: string }[] {
  const all = sentences.map((en, i) => ({ i, en }));
  const seen = new Set<string>();
  return [...all.slice(from), ...all.slice(0, from)].filter((s) => {
    if (have.has(s.en) || seen.has(s.en) || !isAnalysable(s.en)) return false;
    seen.add(s.en);
    return true;
  });
}

/** Requests of at most twelve sentences, within the request's character limit. */
export function analysisChunks<T extends { en: string }>(sentences: readonly T[]): T[][] {
  const out: T[][] = [];
  let chars = 0;
  for (const s of sentences) {
    const last = out.at(-1);
    if (last && last.length < MAX_ANALYSIS_SENTENCES && chars + s.en.length <= MAX_ANALYSIS_TOTAL_CHARS) {
      last.push(s);
      chars += s.en.length;
    } else {
      out.push([s]);
      chars = s.en.length;
    }
  }
  return out;
}

// ------------------------------------------------------------------ "Cümle yapısı"

export interface StudySentence extends AnalysedSentence {
  /** Stable for one sentence pair. */
  key: string;
  parts: SentencePart[];
  source: 'card' | 'text' | 'library';
  /** The card's word for source 'card', else the text's title. */
  label: string;
  noteId: Id | null;
}

// Words that only join clauses: the ones the prompt leaves outside every part.
const JOINING = new Set(
  ('and but or so nor yet for because when whenever if although though while whereas that as since until till ' +
    'unless after before once where whether than').split(' '),
);

/**
 * Only joining words and punctuation stand outside the English parts. The practice asks for every
 * word's part, so a sentence whose analysis left a real word out would call a right answer wrong.
 */
export function everyWordHasPart(s: Pick<AnalysedSentence, 'en' | 'parts'>): boolean {
  if (!s.parts) return false;
  return partRuns(s.en, s.parts, 'en')
    .filter((r) => r.part === null)
    .flatMap((r) => r.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .every((w) => JOINING.has(w));
}

/** A sentence worth practising: a real clause with something besides its verb, not too long. */
export function isStudyable(s: AnalysedSentence): s is AnalysedSentence & { parts: SentencePart[] } {
  const words = s.en.split(/\s+/).length;
  return !!s.parts && words >= 3 && words <= 22 && s.parts.length >= 2 && s.parts.length <= 9 && everyWordHasPart(s);
}

/**
 * `limit` sentences: own cards first, then own texts, then the library, each group in the
 * seed's order and each sentence once.
 */
export function pickStudySentences(
  candidates: readonly StudySentence[],
  opts: { limit: number; seed: number },
): StudySentence[] {
  const seen = new Set<string>();
  const out: StudySentence[] = [];
  for (const source of ['card', 'text', 'library'] as const) {
    const group = candidates
      .filter((c) => c.source === source && !seen.has(c.en) && !!seen.add(c.en))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    for (const c of seededShuffle(group, `${opts.seed}`)) {
      if (out.length >= opts.limit) return out;
      out.push(c);
    }
  }
  return out;
}
