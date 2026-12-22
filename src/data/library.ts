// The graded reading library on this device (v0.5 İP5, decision 0047).
//
// `graded_catalog` is a read-only copy of the approved texts' metadata in public.graded_texts
// (system content, the same for every user and guest), pulled page by page after
// meta.graded_cursor like the word bank; `graded_bodies` keeps the sentences of every text the
// user opened, so it reads offline after the first open. Nothing is ever written back. The
// user's own reading rows (`texts`, kind 'graded') point at a library text by graded_id and,
// from v0.5.1 (decision 0054), carry its plain text too, so progress works like any text's.
//
// The reader (İP1) shows suggestedGradedTexts on Bugün and reads a text's sentences with
// getGradedBody; GradedLibraryList (Desteler → Okuma, /kitaplik) uses the rest.
import { z } from 'zod';
import {
  GRADED_PAGE,
  gradedBodySchema,
  gradedCatalogRowSchema,
  topicInterests,
} from '../../supabase/functions/_shared/graded-contract';
import type { GradedRemote } from '@/ai/graded';
import {
  gradedReaderBody,
  scoreGradedText,
  stretchTexts,
  suggestTexts,
  type GradedBody,
  type GradedCatalogEntry,
  type ScoredGradedText,
} from '../domain/library';
import { DEFAULT_DIFFICULTY, DIFFICULTY_BANDS, readingProgress, type ReaderText, type ReadingDifficulty } from '../domain/texts';
import type { Id, Millis } from '../domain/types';
import { db } from './db';
import { logError } from './errorLog';
import { loadKnowledge } from './knowledge';
import { getMeta, setMeta } from './meta';
import { getSettings } from './settings';
import { MAX_TITLE_CHARS } from './texts';
import { writeTx } from './writer';

export interface GradedSummary {
  id: string;
  title: string;
  level: string;
  topic: string;
  words: number;
  /** Expected unknown share for this user (domain/coverage.ts). */
  unknownRate: number;
  /** Where the text sits against the chosen difficulty: -1 easier, 0 inside, 1 harder. */
  fit?: -1 | 0 | 1;
}

export const GRADED_META = {
  /** server_seq of the last pulled catalogue row. */
  cursor: 'graded_cursor',
  /** When the last full pull finished (ms). */
  syncedAt: 'graded_synced_at',
} as const;

/** A filled catalogue is asked for changes again after this long (new texts come nightly). */
export const GRADED_REFRESH_MS = 6 * 60 * 60_000;
/** Safety stop: never more pages than this in one pull (~10 000 texts). */
const MAX_PAGES = 20;

// ------------------------------------------------------------------ the network seam

let remoteOverride: GradedRemote | null | undefined;

/** Tests: the remote to use (null = no backend); undefined restores the real one. */
export function setGradedRemoteForTests(remote: GradedRemote | null | undefined): void {
  remoteOverride = remote;
}

async function gradedRemote(): Promise<GradedRemote | null> {
  if (remoteOverride !== undefined) return remoteOverride;
  // Loaded on first use: the data layer itself holds no network code.
  return (await import('@/ai/graded')).supabaseGradedRemote;
}

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine);

// ------------------------------------------------------------------ catalogue

export const catalogEntryOf = (r: z.infer<typeof gradedCatalogRowSchema>): GradedCatalogEntry => ({
  id: r.id,
  level: r.level,
  topic: r.topic,
  title: r.title,
  words: r.words,
  tokens: r.tokens,
  cov_level: r.cov_level,
  lemma_profile: r.lemma_profile,
  target_lemmas: r.target_lemmas,
  server_seq: r.server_seq,
});

export async function getGradedCursor(): Promise<number> {
  const cursor = (await getMeta<number>(GRADED_META.cursor)) ?? 0;
  // A copy that was cleared starts over.
  if (cursor > 0 && (await db.graded_catalog.count()) === 0) return 0;
  return cursor;
}

/**
 * Stores one pulled page and moves the cursor past it, in one transaction: approved texts are
 * written, withdrawn ones (and their cached bodies) removed. Invalid rows are skipped.
 */
export async function applyGradedCatalogPage(
  rows: readonly unknown[],
): Promise<{ stored: number; removed: number; cursor: number }> {
  let maxSeq = 0;
  const keep: GradedCatalogEntry[] = [];
  const gone: string[] = [];
  for (const raw of rows) {
    const seq = Number((raw as { server_seq?: unknown } | null)?.server_seq);
    if (Number.isFinite(seq)) maxSeq = Math.max(maxSeq, seq);
    const r = gradedCatalogRowSchema.safeParse(raw);
    if (!r.success) continue;
    if (r.data.status === 'approved') keep.push(catalogEntryOf(r.data));
    else gone.push(r.data.id);
  }
  return db.transaction('rw', db.graded_catalog, db.graded_bodies, db.meta, async () => {
    const before = (await getMeta<number>(GRADED_META.cursor)) ?? 0;
    const cursor = Math.max(before, maxSeq);
    if (keep.length) await db.graded_catalog.bulkPut(keep);
    if (gone.length) {
      await db.graded_catalog.bulkDelete(gone);
      await db.graded_bodies.bulkDelete(gone);
    }
    await setMeta(GRADED_META.cursor, cursor);
    return { stored: keep.length, removed: gone.length, cursor };
  });
}

export type GradedPullOutcome =
  | { status: 'no_backend' | 'offline' | 'fresh' }
  | { status: 'done'; stored: number; removed: number }
  | { status: 'failed'; error: string };

/** One catalogue pull (pages after the cursor). Never throws. */
export async function pullGradedCatalog(
  opts: { force?: boolean; now?: Millis; isOnline?: () => boolean } = {},
): Promise<GradedPullOutcome> {
  const now = opts.now ?? Date.now();
  try {
    const remote = await gradedRemote();
    if (!remote) return { status: 'no_backend' };
    if (!(opts.isOnline ?? online)()) return { status: 'offline' };
    const last = (await getMeta<number>(GRADED_META.syncedAt)) ?? null;
    const filled = (await db.graded_catalog.count()) > 0;
    if (!opts.force && filled && last !== null && now - last < GRADED_REFRESH_MS) return { status: 'fresh' };
    let cursor = await getGradedCursor();
    let stored = 0;
    let removed = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await remote.catalogPage(cursor, GRADED_PAGE);
      const r = await applyGradedCatalogPage(rows);
      stored += r.stored;
      removed += r.removed;
      if (rows.length < GRADED_PAGE || r.cursor <= cursor) break;
      cursor = r.cursor;
    }
    await setMeta(GRADED_META.syncedAt, now);
    return { status: 'done', stored, removed };
  } catch (e) {
    void logError(e, 'library.pull');
    return { status: 'failed', error: e instanceof Error ? e.message : String(e) };
  }
}

let inflight: Promise<GradedPullOutcome> | null = null;

/** Starts a pull unless one is running (after a sync, on opening the library). */
export function kickGradedCatalogPull(opts: { force?: boolean } = {}): Promise<GradedPullOutcome> {
  inflight ??= pullGradedCatalog(opts).finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function listGradedCatalog(): Promise<GradedCatalogEntry[]> {
  return db.graded_catalog.toArray();
}

// ------------------------------------------------------------------ bodies

export class GradedUnavailableError extends Error {
  readonly reason: 'offline' | 'no_backend' | 'not_found';
  constructor(reason: 'offline' | 'no_backend' | 'not_found') {
    super(`graded text unavailable: ${reason}`);
    this.name = 'GradedUnavailableError';
    this.reason = reason;
  }
}

/** Some sentence of the text was never analysed (decision 0095): its parts may exist by now. */
export const lacksParts = (b: Pick<GradedBody, 'sentences' | 'title_tr'>): boolean =>
  b.title_tr === undefined || b.sentences.some((s) => s.parts === undefined);

/** Fetches a text's body again and keeps it; the stored one stays when that is not possible. */
export async function refreshGradedBody(gradedId: string, now: Millis = Date.now()): Promise<GradedBody | null> {
  const cached = await db.graded_bodies.get(gradedId);
  const remote = await gradedRemote();
  if (!remote || !online()) return cached ?? null;
  return (await fetchGradedBody(remote, gradedId, now)) ?? cached ?? null;
}

/**
 * A library text's sentences ({en, tr, audio_key, p, parts}) and glosses: from this device when
 * it was opened before, else fetched once and kept. A text kept before its sentence parts
 * existed is fetched again in the background, at most every GRADED_REFRESH_MS. Throws GradedUnavailableError when it is not
 * on the device and cannot be fetched (offline, no backend, withdrawn).
 */
export async function getGradedBody(gradedId: string, now: Millis = Date.now()): Promise<GradedBody> {
  const cached = await db.graded_bodies.get(gradedId);
  if (cached) {
    if (lacksParts(cached) && now - cached.fetched_at >= GRADED_REFRESH_MS)
      void refreshGradedBody(gradedId, now).catch((e: unknown) => logError(e, 'library.parts'));
    return cached;
  }
  const remote = await gradedRemote();
  if (!remote) throw new GradedUnavailableError('no_backend');
  if (!online()) throw new GradedUnavailableError('offline');
  const body = await fetchGradedBody(remote, gradedId, now);
  if (!body) throw new GradedUnavailableError('not_found');
  return body;
}

async function fetchGradedBody(remote: GradedRemote, gradedId: string, now: Millis): Promise<GradedBody | null> {
  const raw = await remote.body(gradedId);
  const r = raw ? gradedBodySchema.safeParse(raw) : null;
  if (!r?.success || r.data.status !== 'approved') return null;
  const body: GradedBody = {
    id: r.data.id,
    title: r.data.title,
    title_tr: r.data.title_tr ?? null,
    sentences: r.data.sentences.map((s) => ({
      en: s.en,
      tr: s.tr,
      audio_key: s.audio_key,
      p: s.p,
      ...(s.parts !== undefined ? { parts: s.parts } : {}),
    })),
    glosses: r.data.glosses,
    fetched_at: now,
  };
  await db.graded_bodies.put(body);
  return body;
}

// ------------------------------------------------------------------ reading rows

/** The user's reading rows of library texts, by graded_id (newest first wins). */
export async function gradedReadingRows(): Promise<Map<string, ReaderText>> {
  const rows = await db.texts.where('kind').equals('graded').toArray();
  const out = new Map<string, ReaderText>();
  for (const r of rows.sort((a, b) => b.updated_at - a.updated_at)) {
    if (r.deleted_at !== null || !r.graded_id || out.has(r.graded_id)) continue;
    out.set(r.graded_id, r);
  }
  return out;
}

/**
 * Keeps the reading row's body equal to the library text's plain text (decision 0054), so its
 * progress (offset / body length), "Devam et" and offline reading work like every other text.
 * The sentences' Turkish and audio still come from `graded_bodies`. No write when equal.
 */
export async function setGradedTextBody(
  id: Id,
  body: string,
  now: Millis = Date.now(),
): Promise<void> {
  await writeTx([db.texts], now, async (w) => {
    const row = await db.texts.get(id);
    if (!row || row.deleted_at !== null || row.kind !== 'graded' || row.body === body) return;
    // A resume point past the end (the text was rebuilt shorter) goes back to its start.
    const progress_offset = row.progress_offset > body.length ? 0 : row.progress_offset;
    await w.put('texts', { ...row, body, progress_offset });
  });
}

/**
 * The reading row for a library text: the user's existing one (resume point kept), else a new
 * `texts` row (kind 'graded'). The sentences are fetched first, so the text reads offline from
 * here on and the row gets the text's plain body (decision 0054). A text that is not on this
 * device and cannot be fetched (offline) throws GradedUnavailableError and makes no row: an
 * empty row would hide the text from the library and come back as "Devam et" (v0.5.2, B5).
 * Find-or-create is one transaction, so a double tap makes one row. Returns the row id.
 */
export async function openGradedText(entry: { id: string; title: string }, now: Millis = Date.now()): Promise<Id> {
  let plain: string | null = null;
  try {
    plain = gradedReaderBody((await getGradedBody(entry.id, now)).sentences).body;
  } catch (e) {
    if (!(e instanceof GradedUnavailableError)) void logError(e, 'library.open');
    // Read before: the stored row still opens (without its Turkish and audio).
    const existing = (await gradedReadingRows()).get(entry.id);
    if (existing) return existing.id;
    throw e;
  }
  const id = await writeTx([db.texts], now, async (w) => {
    const existing = (await gradedReadingRows()).get(entry.id);
    if (existing) return existing.id;
    const row: ReaderText = {
      ...w.base(),
      kind: 'graded',
      title: entry.title.trim().slice(0, MAX_TITLE_CHARS),
      body: plain ?? '',
      source_url: null,
      graded_id: entry.id,
      progress_offset: 0,
      read_ms: 0,
      finished_at: null,
      feedback: null,
    };
    await w.put('texts', row);
    return row.id;
  });
  if (plain !== null) await setGradedTextBody(id, plain, now);
  return id;
}

/**
 * Opens a library text by its library id (a suggestion on Bugün or Oku, a link
 * `readerPath(gradedId)`): the user's reading row for it, made when needed. Null when this
 * device knows no such text (not in the catalogue and never opened).
 */
export async function openGradedById(
  gradedId: string,
  now: Millis = Date.now(),
): Promise<Id | null> {
  if (!gradedId) return null;
  const existing = (await gradedReadingRows()).get(gradedId);
  if (existing) return openGradedText({ id: gradedId, title: existing.title }, now);
  const entry = (await db.graded_catalog.get(gradedId)) ?? (await db.graded_bodies.get(gradedId));
  if (!entry) return null;
  return openGradedText({ id: gradedId, title: entry.title }, now);
}

// ------------------------------------------------------------------ suggestions

const isDifficulty = (v: unknown): v is ReadingDifficulty =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_BANDS, v);

/**
 * The user's reading difficulty (settings.reading_difficulty, added by the reader package);
 * 'dengeli' when it is not set or not known.
 */
export async function getReadingDifficulty(): Promise<ReadingDifficulty> {
  const s = (await getSettings()) as unknown as { reading_difficulty?: unknown };
  return isDifficulty(s.reading_difficulty) ? s.reading_difficulty : DEFAULT_DIFFICULTY;
}

export interface ScoredLibrary {
  difficulty: ReadingDifficulty;
  texts: ScoredGradedText[];
  /** Library texts the user finished. */
  finished: Set<string>;
  /** Library texts the user started (reading row with a resume point). */
  started: Set<string>;
  /** The user's reading row per library text. */
  rows: Map<string, ReaderText>;
}

/** Every catalogue text measured against what the user knows (the reader's knowledge model). */
export async function scoreLibrary(difficulty?: ReadingDifficulty): Promise<ScoredLibrary> {
  const [entries, knowledge, settings, rows, chosen] = await Promise.all([
    listGradedCatalog(),
    loadKnowledge(),
    getSettings(),
    gradedReadingRows(),
    difficulty ? Promise.resolve(difficulty) : getReadingDifficulty(),
  ]);
  const interests = new Set(settings.interests ?? []);
  const texts = entries.map((entry) =>
    scoreGradedText(entry, {
      pKnown: knowledge.pKnown,
      lemmatize: knowledge.lemmatize,
      difficulty: chosen,
      interests,
      topicInterests,
    }),
  );
  const finished = new Set<string>();
  const started = new Set<string>();
  for (const [gid, r] of rows) {
    const state = readingProgress(r).state;
    if (state === 'finished') finished.add(gid);
    else if (state === 'started') started.add(gid);
  }
  return { difficulty: chosen, texts, finished, started, rows };
}

export const summaryOf = (s: ScoredGradedText): GradedSummary => ({
  id: s.entry.id,
  title: s.entry.title,
  level: s.entry.level,
  topic: s.entry.topic,
  words: s.entry.words,
  unknownRate: s.unknownRate,
  fit: s.fit,
});

/**
 * Library texts that fit the user's difficulty, best first (domain/library.ts suggestTexts):
 * inside the band, the user's interests first, nearest the band's centre; finished texts last.
 * When every text is over the user's level, the closest harder ones (`fit` 1: say so).
 * Works offline on the downloaded catalogue (pulled after each sync for a signed-in user, and
 * when the library opens); never calls the network itself.
 */
export async function suggestedGradedTexts(difficulty: ReadingDifficulty, limit: number): Promise<GradedSummary[]> {
  // Nothing to suggest yet: skip the knowledge model (it reads every card).
  if ((await db.graded_catalog.count()) === 0) return [];
  const lib = await scoreLibrary(isDifficulty(difficulty) ? difficulty : DEFAULT_DIFFICULTY);
  // A finished text is suggested only when nothing unfinished fits (B15).
  const unfinished = lib.texts.filter((s) => !lib.finished.has(s.entry.id));
  const fresh = suggestTexts(unfinished, lib.difficulty, limit, lib.finished);
  if (fresh.length > 0) return fresh.map(summaryOf);
  const fitting = suggestTexts(lib.texts, lib.difficulty, limit, lib.finished);
  return (fitting.length > 0 ? fitting : stretchTexts(lib.texts, limit, lib.finished)).map(summaryOf);
}
