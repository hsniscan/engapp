// The Turkish and the sentence parts on this device (decision 0095; rules in
// domain/sentenceAnalysis.ts). Reading never touches the network. Asking (ai-sentences) needs an
// account and happens only from here: for a text the user tapped "Türkçe" on, for a text the app
// has just written, and for card sentences after "Türkçe ve renkleri hazırla". A library text
// comes with its Turkish and parts from the shared library and is never sent.
//
// Practice with these sentences ("Cümle yapısı") stores nothing: no FSRS, no review_logs.
import {
  analysisByEnglish,
  gradedAnalysis,
  isAnalysable,
  isStudyable,
  missingSentences,
  pairKey,
  pickStudySentences,
  planRequests,
  readerSentences,
  senseAnalysis,
  storedParts,
  type StudySentence,
} from '../domain/sentenceAnalysis';
import {
  MAX_ANALYSIS_EN_CHARS,
  MAX_ANALYSIS_SENTENCES,
  MAX_ANALYSIS_TR_CHARS,
  SENTENCES_PROMPT_VERSION,
} from '../../supabase/functions/_shared/analysis-contract';
import { LEVEL_BANDS } from '../../supabase/functions/_shared/examples-contracts';
import { bandFor } from '../domain/examples';
import { LIMITS } from '../domain/limits';
import type { AnalysedSentence } from '../domain/sentenceParts';
import { tokenizeReaderText } from '../domain/readerTokens';
import { NEW_MARK_BELOW } from '../domain/readerView';
import type { ReaderText } from '../domain/texts';
import type { Id, Millis, Note, Sense } from '../domain/types';
import type { AnalysisRequest, AnalysisResponse } from '../ai/sentences';
import { db } from './db';
import { logError } from './errorLog';
import { loadKnowledge } from './knowledge';
import { getGradedBody, getReadingDifficulty, GRADED_REFRESH_MS, lacksParts, refreshGradedBody, suggestedGradedTexts } from './library';
import { getMeta, META, setMeta } from './meta';
import { getSettings } from './settings';
import { writeTx } from './writer';

export type { StudySentence };

/** How an analysis request ended. 'partial': some sentences are still without Turkish. */
export type AnalysisOutcome = 'done' | 'partial' | 'offline' | 'signin' | 'limit' | 'error';

type Analyse = (req: AnalysisRequest, opts: { signal?: AbortSignal }) => Promise<AnalysisResponse>;

let analyseOverride: Analyse | null = null;
/** Tests: the function that answers instead of ai-sentences; null restores the real one. */
export function setAnalyseForTests(fn: Analyse | null): void {
  analyseOverride = fn;
}

async function analyse(req: AnalysisRequest, signal?: AbortSignal): Promise<AnalysisResponse> {
  const opts = signal ? { signal } : {};
  if (analyseOverride) return analyseOverride(req, opts);
  // Loaded on first use: the data layer itself holds no network code.
  return (await import('@/ai/sentences')).analyseSentences(req, opts);
}

let pullOverride: (() => Promise<void>) | null = null;
/** Tests: what runs instead of a sync before the card fill; null restores it. */
export function setPullForTests(fn: (() => Promise<void>) | null): void {
  pullOverride = fn;
}

/** The account's latest rows, so that nothing another device has done is asked for again. */
async function pullFirst(): Promise<void> {
  try {
    if (pullOverride) return await pullOverride();
    await (await import('@/sync/instance')).engine.sync();
  } catch (e) {
    void logError(e, 'sentences.pull'); // the stamps protect the other device's edits anyway
  }
}

/** How long a tab's claim holds without a sign of life; a request takes at most 130 s. */
const LEASE_MS = 150_000;
const tabId = Math.random().toString(36).slice(2);

/**
 * Runs `fn` in one tab at a time. With Web Locks the second tab waits and then finds what the
 * first one stored; without them a lease in the database makes it step back ('partial': the
 * other tab's answers show up here as they are stored). `alive` renews the lease.
 */
async function inOneTab(
  name: string,
  signal: AbortSignal | undefined,
  fn: (alive: () => Promise<void>) => Promise<AnalysisOutcome>,
): Promise<AnalysisOutcome> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (locks && typeof locks.request === 'function') {
    let out: AnalysisOutcome = 'partial';
    try {
      await locks.request(`engapp-sentences:${name}`, signal ? { signal } : {}, async () => {
        out = await fn(async () => {});
      });
    } catch (e) {
      if (!signal?.aborted) throw e;
    }
    return out;
  }
  const key = `sentences_lease:${name}`;
  const take = () =>
    db.transaction('rw', db.meta, async () => {
      const held = await getMeta<{ by: string; until: number }>(key);
      if (held && held.by !== tabId && held.until > Date.now()) return false;
      await setMeta(key, { by: tabId, until: Date.now() + LEASE_MS });
      return true;
    });
  if (!(await take())) return 'partial';
  try {
    return await fn(async () => void (await take()));
  } finally {
    await db.transaction('rw', db.meta, async () => {
      if ((await getMeta<{ by: string }>(key))?.by === tabId) await db.meta.delete(key);
    });
  }
}

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine);

function outcomeOf(e: unknown): AnalysisOutcome {
  switch ((e as { code?: unknown } | null)?.code) {
    case 'offline':
      return 'offline';
    case 'not_signed_in':
    case 'unauthorized':
    case 'not_configured':
      return 'signin';
    case 'daily_limit':
    case 'budget_exhausted':
      return 'limit';
    default:
      return 'error';
  }
}

const accountId = () => getMeta<string | null>(META.userId);

// ------------------------------------------------------------------ texts

const ownRows = (textId: Id) => db.user_sentences.where('text_id').equals(textId).toArray();

/** Cutting a long text into sentences is the slow part of a live query: the last one is kept. */
let lastCut: { id: Id; body: string; sentences: string[] } | null = null;
function sentencesOf(t: Pick<ReaderText, 'id' | 'body'>): string[] {
  if (lastCut?.id !== t.id || lastCut.body !== t.body)
    lastCut = { id: t.id, body: t.body, sentences: readerSentences(t.body) };
  return lastCut.sentences;
}

/**
 * The text's sentences that have Turkish, by the reader's sentence index (tokenizeReaderText
 * order; library texts by gradedReaderBody spans, the same order). Safe in useLiveQuery; reads
 * this device only. A missing index has no Turkish yet.
 */
export async function analysedSentences(textId: Id): Promise<Map<number, AnalysedSentence>> {
  const text = await db.texts.get(textId);
  if (!text || text.deleted_at !== null) return new Map();
  if (text.kind === 'graded' && text.graded_id) {
    const body = await db.graded_bodies.get(text.graded_id);
    return body ? gradedAnalysis(body.sentences) : new Map();
  }
  const have = analysisByEnglish(await ownRows(textId));
  const out = new Map<number, AnalysedSentence>();
  if (have.size === 0) return out;
  sentencesOf(text).forEach((en, i) => {
    const s = have.get(en);
    if (s) out.set(i, s);
  });
  return out;
}

/**
 * The Turkish of the text's title, or null while there is none (a library text's title_tr; an own
 * text's title is asked for together with its sentences). Safe in useLiveQuery.
 */
export async function analysedTitle(textId: Id): Promise<string | null> {
  const text = await db.texts.get(textId);
  if (!text || text.deleted_at !== null) return null;
  if (text.kind === 'graded' && text.graded_id)
    return (await db.graded_bodies.get(text.graded_id))?.title_tr ?? null;
  return analysisByEnglish(await ownRows(textId)).get(text.title.trim())?.tr ?? null;
}

export interface RequestAnalysisOptions {
  signal?: AbortSignal;
  /** Reader sentence index to start from (what the user sees comes first). Default 0. */
  from?: number;
  /** At most this many sentences now (a long book is done in steps). Default ANALYSIS_MAX. */
  max?: number;
}
export const ANALYSIS_MAX = 120;
/** Requests of one text under way at the same time (a 20-sentence story is one wait, not two). */
const PARALLEL = 2;

const running = new Map<Id, Promise<AnalysisOutcome>>();

/**
 * Asks for the text's sentences that have no Turkish yet, chunk by chunk; each chunk is stored as
 * it arrives (analysedSentences sees it). A text already being asked for is waited for first.
 * Never throws. An aborted request keeps what has arrived and answers 'partial'.
 */
export async function requestAnalysis(textId: Id, opts: RequestAnalysisOptions = {}): Promise<AnalysisOutcome> {
  for (let before = running.get(textId); before; before = running.get(textId)) {
    const r = await before;
    if (r !== 'done' && r !== 'partial') return r;
    if (opts.signal?.aborted) return 'partial';
  }
  const run = inOneTab(`text:${textId}`, opts.signal, (alive) => analyseText(textId, opts, alive))
    .catch((e: unknown) => {
      void logError(e, 'sentences.text');
      return 'error' as const;
    })
    .finally(() => running.delete(textId));
  running.set(textId, run);
  return run;
}

async function analyseText(
  textId: Id,
  opts: RequestAnalysisOptions,
  alive: () => Promise<void>,
): Promise<AnalysisOutcome> {
  const text = await db.texts.get(textId);
  if (!text || text.deleted_at !== null) return 'error';
  if (text.kind === 'graded' && text.graded_id) {
    const body = await db.graded_bodies.get(text.graded_id);
    if (body && !lacksParts(body)) return 'done';
    if (!online()) return 'offline';
    const fresh = await refreshGradedBody(text.graded_id);
    // The Turkish of a library text is always there; only parts may still be missing.
    return !fresh ? 'error' : lacksParts(fresh) ? 'partial' : 'done';
  }
  const all = sentencesOf(text);
  const title = text.title.trim();
  // The title with the text, not with the one request around a sentence the reader looks at.
  const wantsTitle = (opts.max ?? ANALYSIS_MAX) > MAX_ANALYSIS_SENTENCES && isAnalysable(title);
  const missingNow = async (from: number): Promise<string[]> => {
    const have = analysisByEnglish(await ownRows(textId));
    const list = missingSentences(all, have, from).map((s) => s.en);
    return wantsTitle && !have.has(title) && !list.includes(title) ? [title, ...list] : list;
  };
  const missing = await missingNow(opts.from ?? 0);
  if (missing.length === 0) return 'done';
  if (!online()) return 'offline';
  const owner = await accountId();
  const plan = planRequests(missing.slice(0, Math.max(1, opts.max ?? ANALYSIS_MAX)).map((en) => ({ en })));
  let failed: AnalysisOutcome | null = null;
  let next = 0;
  const work = async () => {
    while (!failed && next < plan.requests.length) {
      await alive();
      if (opts.signal?.aborted || failed || next >= plan.requests.length) return;
      const sentences = plan.requests[next++]!;
      try {
        const res = await analyse({ kind: 'text', sentences }, opts.signal);
        await storeTextSentences(textId, owner, [...plan.answer(res.sentences).values()]);
      } catch (e) {
        if (opts.signal?.aborted) return;
        failed ??= outcomeOf(e);
        if (failed === 'error') void logError(e, 'sentences.text');
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, plan.requests.length) }, work));
  if (failed) return failed;
  return (await missingNow(0)).length === 0 ? 'done' : 'partial';
}

async function storeTextSentences(
  textId: Id,
  owner: string | null | undefined,
  sentences: AnalysedSentence[],
): Promise<void> {
  if (sentences.length === 0) return;
  await writeTx([db.texts, db.user_sentences], Date.now(), async (w) => {
    // Deleted, or another account signed in, while the answer was on its way.
    const text = await db.texts.get(textId);
    if (!text || text.deleted_at !== null || (w.userId ?? null) !== (owner ?? null)) return;
    await w.put('user_sentences', { ...w.base(), text_id: textId, sentences });
  });
}

/**
 * A text the app has just written opens with its Turkish: asked for at once, in the background.
 * Reading never waits for it; when it was interrupted, the reader asks again on opening the text
 * (needsNoTap).
 */
export function startAnalysis(textId: Id): void {
  void requestAnalysis(textId);
}

/**
 * Texts whose sentences may be sent without a tap (decision 0095): the ones the app wrote itself
 * (daily story, "Metin oluştur"). A text the user brought never.
 */
export const needsNoTap = (t: Pick<ReaderText, 'kind'>): boolean => t.kind === 'story';

// ------------------------------------------------------------------ cards

/** The analysis of a card's own sentence, or null (no sentence / no Turkish). Live-query safe. */
export async function analysedForSense(senseId: Id): Promise<AnalysedSentence | null> {
  const s = await db.senses.get(senseId);
  return s && s.deleted_at === null ? senseAnalysis(s) : null;
}

export interface MissingTurkish {
  /** Card sentences without Turkish that can be filled in. */
  missing: number;
  /** Card sentences in all. */
  total: number;
  /** With Turkish, but without parts (fillCardTurkish `scope: 'all'` asks for these too). */
  withoutParts?: number;
}

const hasSentence = (s: Sense) => s.deleted_at === null && !!s.source_sentence?.trim();
const lacksTurkish = (s: Sense) =>
  hasSentence(s) && !s.source_sentence_tr?.trim() && isAnalysable(s.source_sentence!);
const lacksSenseParts = (s: Sense) =>
  hasSentence(s) &&
  !!s.source_sentence_tr?.trim() &&
  // With its Turkish given a sentence cannot be asked for in pieces.
  isAnalysable(s.source_sentence!) &&
  s.source_sentence!.length <= MAX_ANALYSIS_EN_CHARS &&
  s.source_sentence_tr.length <= MAX_ANALYSIS_TR_CHARS &&
  !senseAnalysis(s)?.parts;

/**
 * Sentence pairs that were asked for and came back without parts (device-local, by pairKey): they
 * are neither offered nor paid for again until the prompt changes.
 */
export const UNSPLIT_KEY = 'card_sentences_unsplit';
async function unsplitPairs(): Promise<Set<string>> {
  const m = await getMeta<{ v: string; keys: string[] }>(UNSPLIT_KEY);
  return new Set(m?.v === SENTENCES_PROMPT_VERSION ? m.keys : []);
}
const isUnsplit = (s: Sense, pairs: ReadonlySet<string>) =>
  pairs.size > 0 && pairs.has(pairKey(s.source_sentence!, s.source_sentence_tr!));

/**
 * Sentences whose Turkish came but cannot be kept (longer than a card may hold): pairKey(en, ''),
 * on this device. They are not asked for again until the sentence changes.
 */
const UNKEPT_KEY = 'card_sentences_unkept';
const unkept = async (): Promise<Set<string>> => new Set((await getMeta<string[]>(UNKEPT_KEY)) ?? []);
const isUnkept = (s: Sense, keys: ReadonlySet<string>) =>
  keys.size > 0 && !s.source_sentence_tr?.trim() && keys.has(pairKey(s.source_sentence ?? '', ''));

/** Live-query safe. */
export async function missingCardTurkish(): Promise<MissingTurkish> {
  const out = { missing: 0, total: 0, withoutParts: 0 };
  const skip = await unkept();
  const unsplit = await unsplitPairs();
  await db.senses.each((s) => {
    if (!hasSentence(s)) return;
    out.total++;
    if (isUnkept(s, skip)) return;
    if (lacksTurkish(s)) out.missing++;
    else if (lacksSenseParts(s) && !isUnsplit(s, unsplit)) out.withoutParts++;
  });
  return out;
}

export interface FillProgress {
  /** Card sentences handled in this run. */
  done: number;
  /** Card sentences this run set out to fill. */
  total: number;
}

export interface FillOptions {
  signal?: AbortSignal;
  onProgress?: (p: FillProgress) => void;
  /** 'missing' (default): sentences without Turkish. 'all': also those that only lack parts. */
  scope?: 'missing' | 'all';
}

let filling: Promise<AnalysisOutcome> | null = null;

/**
 * "Türkçe ve renkleri hazırla": Turkish and parts for the learner's card sentences, twelve at a
 * time, each batch stored before the next is asked for. Stopping it, closing the app or reaching
 * the day's limit (its own count, 300 requests) loses nothing: the next run goes on with what is
 * still missing. One run at a time (a second call joins it). Never throws.
 */
export function fillCardTurkish(opts: FillOptions = {}): Promise<AnalysisOutcome> {
  filling ??= inOneTab('cards', opts.signal, (alive) => fillCards(opts, alive))
    .catch((e: unknown) => {
      void logError(e, 'sentences.cards');
      return 'error' as const;
    })
    .finally(() => {
      filling = null;
    });
  return filling;
}

async function fillCards(opts: FillOptions, alive: () => Promise<void>): Promise<AnalysisOutcome> {
  if (online()) await pullFirst();
  if (opts.signal?.aborted) return 'partial';
  const skip = await unkept();
  const unsplit = await unsplitPairs();
  const open = (s: Sense) =>
    lacksTurkish(s) || (opts.scope === 'all' && lacksSenseParts(s) && !isUnsplit(s, unsplit));
  const senses = (await db.senses.filter((s) => open(s) && !isUnkept(s, skip)).toArray()).sort(
    (a, b) => Number(lacksSenseParts(a)) - Number(lacksSenseParts(b)) || b.created_at - a.created_at,
  );
  if (senses.length === 0) return 'done';
  if (!online()) return 'offline';
  const owner = await accountId();
  // One question per sentence pair, however many cards share it.
  const groups = new Map<string, { en: string; tr: string | null; ids: Id[] }>();
  for (const s of senses) {
    const en = s.source_sentence!;
    const tr = s.source_sentence_tr?.trim() ? s.source_sentence_tr : null;
    const k = pairKey(en, tr ?? '');
    const g = groups.get(k);
    if (g) g.ids.push(s.id);
    else groups.set(k, { en, tr, ids: [s.id] });
  }
  const total = senses.length;
  let done = 0;
  opts.onProgress?.({ done, total });
  const questions = [...groups.values()];
  const plan = planRequests(questions);
  /** Questions with an answer that was kept (or that the user answered meanwhile). */
  const answered = new Set<number>();
  for (const sentences of plan.requests) {
    if (opts.signal?.aborted) return 'partial';
    let res: AnalysisResponse;
    try {
      await alive();
      res = await analyse({ kind: 'card', sentences }, opts.signal);
    } catch (e) {
      if (opts.signal?.aborted) return 'partial';
      const outcome = outcomeOf(e);
      if (outcome === 'error') void logError(e, 'sentences.cards');
      return outcome;
    }
    const ready = plan.answer(res.sentences);
    const refused = [...ready].filter(([, a]) => a.tr.length > LIMITS.source_sentence_tr).map(([q]) => q);
    for (const q of refused) ready.delete(q);
    if (refused.length) {
      const keys = await unkept();
      for (const q of refused) keys.add(pairKey(questions[q]!.en, ''));
      await setMeta(UNKEPT_KEY, [...keys]);
    }
    const stored = await writeTx([db.senses], Date.now(), async (w) => {
      if ((w.userId ?? null) !== (owner ?? null)) return false;
      const rows: Sense[] = [];
      for (const [q, a] of ready) {
        const g = questions[q]!;
        for (const sense of await db.senses.bulkGet(g.ids)) {
          // Edited, filled in or deleted meanwhile: the user's own change stands.
          if (!sense || !open(sense) || sense.source_sentence !== g.en) continue;
          if (g.tr !== null && (sense.source_sentence_tr !== g.tr || !a.parts)) continue;
          rows.push({ ...sense, source_sentence_tr: a.tr, source_sentence_parts: storedParts(g.en, a.tr, a.parts) });
        }
      }
      // Not the user's decision: any edit of theirs, here or on another device, is later.
      await w.putManyDerived('senses', rows);
      return true;
    });
    if (!stored) return 'partial'; // another account signed in
    const whole = [...ready].filter(([, a]) => !a.parts).map(([q, a]) => pairKey(questions[q]!.en, questions[q]!.tr ?? a.tr));
    if (whole.length > 0) {
      const keys = [...new Set([...(await unsplitPairs()), ...whole])];
      await setMeta(UNSPLIT_KEY, { v: SENTENCES_PROMPT_VERSION, keys });
    }
    for (const q of ready.keys()) {
      if (answered.has(q)) continue;
      answered.add(q);
      done += questions[q]!.ids.length;
    }
    opts.onProgress?.({ done, total });
  }
  return answered.size === questions.length ? 'done' : 'partial';
}

// ------------------------------------------------------------------ "Cümle yapısı"

/** Library sentences with at most this share of words the user most likely does not know. */
const MAX_UNKNOWN_SHARE = 0.2;
/** Library texts fetched for the practice when the opened ones do not fill it. */
const MAX_FETCHED_TEXTS = 4;

/**
 * Sentences for "Cümle yapısı" whose every word has a part (isStudyable): the learner's own card
 * sentences and the example sentences of their words first, then those of their own texts, then
 * library sentences whose words they mostly know (texts opened before; when these are too few and
 * the device is online, up to four suggested texts are fetched). The same seed gives the same
 * order. Practice only: nothing is stored. Not for useLiveQuery.
 */
export async function studySentences(opts: { limit: number; seed: number }): Promise<StudySentence[]> {
  const [senses, notes, rows, texts] = await Promise.all([
    db.senses.filter((s) => s.deleted_at === null && !!s.source_sentence_parts).toArray(),
    db.notes.toArray(),
    db.user_sentences.toArray(),
    db.texts.toArray(),
  ]);
  const candidates: StudySentence[] = [];
  const add = (s: AnalysedSentence, rest: Pick<StudySentence, 'source' | 'label' | 'noteId'>) => {
    if (isStudyable(s)) candidates.push({ ...s, ...rest, key: pairKey(s.en, s.tr) });
  };
  const examples = await exampleSentences(notes);
  const noteById = new Map(notes.filter((n) => n.deleted_at === null).map((n) => [n.id, n]));
  for (const s of senses) {
    const note = noteById.get(s.note_id);
    const a = note && senseAnalysis(s);
    if (a) add(a, { source: 'card', label: note.term, noteId: note.id });
  }
  for (const e of examples) add(e, { source: 'card', label: e.label, noteId: e.noteId });
  const textById = new Map(texts.filter((t) => t.deleted_at === null).map((t) => [t.id, t]));
  for (const r of rows) {
    const t = r.deleted_at === null ? textById.get(r.text_id) : undefined;
    if (t) for (const s of r.sentences) add(s, { source: 'text', label: t.title, noteId: null });
  }
  if (candidates.length < opts.limit) await addLibrarySentences(add, opts.limit - candidates.length);
  return pickStudySentences(candidates, opts);
}

/** The shared example sentences of the learner's words, near their level, not skipped or edited. */
async function exampleSentences(
  notes: readonly Note[],
): Promise<(AnalysedSentence & { label: string; noteId: Id })[]> {
  const live = new Map(notes.filter((n) => n.deleted_at === null).map((n) => [n.id, n]));
  const noteOf = new Map<Id, Note>();
  await db.senses.each((s) => {
    const note = s.deleted_at === null && s.lexicon_sense_id ? live.get(s.note_id) : undefined;
    if (note) noteOf.set(s.lexicon_sense_id!, note);
  });
  if (noteOf.size === 0) return [];
  const [settings, feedback, edits] = await Promise.all([
    getSettings(),
    db.content_feedback.toArray(),
    db.user_content.toArray(),
  ]);
  const band = LEVEL_BANDS.indexOf(bandFor(settings));
  const left = new Set([
    ...feedback.filter((f) => f.deleted_at === null && f.verdict !== 'like').map((f) => f.target_id),
    ...edits.filter((e) => e.deleted_at === null && e.replaces_id).map((e) => e.replaces_id!),
  ]);
  const out: (AnalysedSentence & { label: string; noteId: Id })[] = [];
  await db.lexicon_examples.each((e) => {
    const note = noteOf.get(e.sense_id);
    const tr = e.translations.tr?.trim() ? e.translations.tr : null;
    if (!note || !tr || !e.parts || e.status !== 'active' || left.has(e.id)) return;
    if (Math.abs(LEVEL_BANDS.indexOf(e.level_band) - band) > 1) return;
    out.push({ en: e.text_en, tr, parts: e.parts, label: note.term, noteId: note.id });
  });
  return out;
}

async function addLibrarySentences(
  add: (s: AnalysedSentence, rest: Pick<StudySentence, 'source' | 'label' | 'noteId'>) => void,
  wanted: number,
): Promise<void> {
  const k = await loadKnowledge();
  const readable = (en: string): boolean => {
    const words = tokenizeReaderText(en).tokens.filter((t) => t.counted);
    const unknown = words.filter((t) => k.pKnown(k.lemmatize(t.norm)) < NEW_MARK_BELOW).length;
    return words.length > 0 && unknown / words.length <= MAX_UNKNOWN_SHARE;
  };
  let found = 0;
  const take = (body: { title: string; sentences: Parameters<typeof gradedAnalysis>[0] }) => {
    for (const s of gradedAnalysis(body.sentences).values()) {
      if (!isStudyable(s) || !readable(s.en)) continue;
      add(s, { source: 'library', label: body.title, noteId: null });
      found++;
    }
  };
  const cached = await db.graded_bodies.toArray();
  cached.forEach(take);
  if (found >= wanted || !online()) return;
  const have = new Set(cached.map((b) => b.id));
  let fetched = 0;
  // Texts kept before the library had sentence parts: asked for again, like on opening them.
  const stale = cached.filter((b) => lacksParts(b) && Date.now() - b.fetched_at >= GRADED_REFRESH_MS);
  for (const b of stale.slice(0, MAX_FETCHED_TEXTS)) {
    fetched++;
    const fresh = await refreshGradedBody(b.id).catch(() => null);
    if (fresh) take({ ...fresh, sentences: fresh.sentences.filter((s) => !b.sentences.some((o) => o.en === s.en && o.parts)) });
  }
  for (const t of await suggestedGradedTexts(await getReadingDifficulty(), 12)) {
    if (found >= wanted || fetched >= MAX_FETCHED_TEXTS) return;
    if (have.has(t.id)) continue;
    fetched++;
    try {
      take(await getGradedBody(t.id, Date.now() as Millis));
    } catch {
      return; // offline or no backend: the sentences found so far are enough
    }
  }
}
