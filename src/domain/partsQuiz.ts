// "Cümle yapısı" (decision 0095): the learner finds the parts of an English sentence, one question
// at a time, then sees them beside the Turkish. Practice only: nothing here is stored, nothing
// touches FSRS, the day's work or review_logs. Pure.
//
// A sentence with several clauses has more than one part with the same role ("She opened the door
// and he left": two yüklem). There is one question per role: any part of that role is right, and
// all of them take their colour together. Asking clause by clause would need words for "the second
// yüklem" before the learner has seen where the clauses are.
import { type PartRole, partRuns, type SentencePart } from './sentenceParts';

/** Sentences in a round. */
export const PARTS_ROUND_SIZE = 10;

/** Asked in this order: the yüklem carries the sentence, the rest hangs on it. */
export const ASK_ORDER: readonly PartRole[] = ['v', 's', 'o', 'y', 'z'];

export interface PartsQuiz {
  /** The roles of this sentence, in the order they are asked. */
  steps: readonly PartRole[];
  /** Index of the open question; steps.length = every part is found. */
  at: number;
  /** Wrong tries on the open question. */
  misses: number;
  /** Roles that were not found on the first try. */
  missed: readonly PartRole[];
  /** "Hepsini göster" ended the questions. */
  skipped: boolean;
}

export type TapResult =
  /** Right: every part of the role has its colour now. */
  | { kind: 'found'; role: PartRole; count: number }
  /** First miss: the part that was tapped. */
  | { kind: 'hint'; asked: PartRole; tapped: PartRole }
  /** A word outside every part ("and"): no miss, it never ends a question. */
  | { kind: 'outside'; asked: PartRole }
  /** Second miss: the part is shown and the next question follows. */
  | { kind: 'shown'; role: PartRole; count: number }
  /** A part that already has its colour: no miss, only its name. */
  | { kind: 'known'; asked: PartRole; tapped: PartRole };

export function startQuiz(parts: readonly SentencePart[]): PartsQuiz {
  const present = new Set(parts.filter((p) => p.en.length > 0).map((p) => p.r));
  return {
    steps: ASK_ORDER.filter((r) => present.has(r)),
    at: 0,
    misses: 0,
    missed: [],
    skipped: false,
  };
}

export const askedRole = (q: PartsQuiz): PartRole | null => q.steps[q.at] ?? null;
export const isSolved = (q: PartsQuiz): boolean => q.at >= q.steps.length;
/** The roles that show their colour. */
export const openRoles = (q: PartsQuiz): readonly PartRole[] => q.steps.slice(0, q.at);
/** Every part was found on the first try. */
export const isFirstTry = (q: PartsQuiz): boolean =>
  isSolved(q) && !q.skipped && q.missed.length === 0;

/**
 * Which part a tap on a written word means. A short form is cut at the apostrophe ("It's raining":
 * özne "It", yüklem "'s raining"), so its one word stands for two parts: the asked one when it is
 * among them, else the first that has no colour yet.
 */
export function pickedPart(
  q: PartsQuiz,
  parts: readonly SentencePart[],
  picked: readonly number[],
): number | null {
  const asked = askedRole(q);
  return (
    picked.find((p) => parts[p]?.r === asked) ??
    picked.find((p) => parts[p] && !openRoles(q).includes(parts[p].r)) ??
    picked[0] ??
    null
  );
}

/** The answer to the open question: `part` is the tapped word's part (pickedPart), or null. */
export function tapPart(
  q: PartsQuiz,
  parts: readonly SentencePart[],
  part: number | null,
): { quiz: PartsQuiz; result: TapResult | null } {
  const asked = askedRole(q);
  if (!asked) return { quiz: q, result: null };
  const tapped = part === null ? null : (parts[part]?.r ?? null);
  const count = parts.filter((p) => p.r === asked && p.en.length > 0).length;
  if (tapped === asked) {
    return { quiz: { ...q, at: q.at + 1, misses: 0 }, result: { kind: 'found', role: asked, count } };
  }
  if (tapped === null) return { quiz: q, result: { kind: 'outside', asked } };
  if (openRoles(q).includes(tapped)) {
    return { quiz: q, result: { kind: 'known', asked, tapped } };
  }
  const missed = q.missed.includes(asked) ? q.missed : [...q.missed, asked];
  if (q.misses === 0) {
    return { quiz: { ...q, misses: 1, missed }, result: { kind: 'hint', asked, tapped } };
  }
  return {
    quiz: { ...q, at: q.at + 1, misses: 0, missed },
    result: { kind: 'shown', role: asked, count },
  };
}

/** "Hepsini göster": the learner only wants to look. */
export function showAll(q: PartsQuiz): PartsQuiz {
  return isSolved(q) ? q : { ...q, at: q.steps.length, misses: 0, skipped: true };
}

export interface PartsRoundSummary {
  sentences: number;
  /** Sentences whose every part was found on the first try. */
  firstTry: number;
  /** Sentences opened with "Hepsini göster". */
  skipped: number;
  /** The role missed in the most sentences; null when nothing was missed. */
  hardest: PartRole | null;
}

export function summarizeParts(done: readonly PartsQuiz[]): PartsRoundSummary {
  let hardest: PartRole | null = null;
  let most = 0;
  for (const role of ASK_ORDER) {
    const n = done.filter((q) => q.missed.includes(role)).length;
    if (n > most) {
      most = n;
      hardest = role;
    }
  }
  return {
    sentences: done.length,
    firstTry: done.filter(isFirstTry).length,
    skipped: done.filter((q) => q.skipped).length,
    hardest,
  };
}

/** A piece of the sentence on screen: a word to tap, or the space and signs between two words. */
export interface SentencePiece {
  text: string;
  word: boolean;
  /** Words: the parts the whole written word stands in ("It's": two), in order. */
  parts: readonly number[];
  /** The rest of a word that began in the part before ("'s"): tapped with it, no stop of its own. */
  tail?: boolean;
}

/** One run of the sentence (a part or the text between parts) cut into words. */
export interface WordRun {
  part: number | null;
  pieces: SentencePiece[];
}

// Letters and digits, with the signs that live inside a word: don't, well-known, 3.5, 7:30.
const WORD = /[\p{L}\p{N}]+(?:['’.,:-][\p{L}\p{N}]+)*/gu;

/** The English sentence as runs of words, in order. */
export function wordRuns(sentence: string, parts: readonly SentencePart[]): WordRun[] {
  let end = 0;
  const runs = partRuns(sentence, parts, 'en').map((r) => ({ ...r, start: end, end: (end += r.text.length) }));
  const words = [...sentence.matchAll(WORD)].map((m) => {
    const [from, to] = [m.index, m.index + m[0].length];
    const inside = runs.flatMap((r) => (r.part !== null && r.start < to && r.end > from ? [r.part] : []));
    return { from, to, parts: [...new Set(inside)] };
  });
  return runs.map((run) => {
    const pieces: SentencePiece[] = [];
    let at = run.start;
    const gap = (to: number) => {
      if (to > at) pieces.push({ text: sentence.slice(at, to), word: false, parts: [] });
      at = Math.max(at, to);
    };
    for (const w of words) {
      if (w.to <= run.start || w.from >= run.end) continue;
      gap(Math.max(w.from, run.start));
      const to = Math.min(w.to, run.end);
      pieces.push({
        text: sentence.slice(at, to),
        word: true,
        parts: w.parts,
        ...(w.from < run.start ? { tail: true } : {}),
      });
      at = to;
    }
    gap(run.end);
    return { part: run.part, pieces };
  });
}

/** Where the arrow keys go from word `at`; null for a key that does not move. */
export function moveWord(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.min(count - 1, at + 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return Math.max(0, at - 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
