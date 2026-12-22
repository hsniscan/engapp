// Sentence parts of the shared content (decision 0095): adds `parts` to every sentence of the
// approved graded texts, then to the shared example sentences of meanings that stand on somebody's
// cards, with its dependencies passed in so tests run it against fakes. CLI:
// scripts/sentence-parts.ts; workflow: .github/workflows/sentence-parts.yml.
//
//   count    how many sentences have no parts yet and what they would cost. Reads only.
//   submit   sends them as one Message Batch (twelve sentences a request, the same prompt as
//            ai-sentences, with the text's own Turkish), after reserving its upper bound on the
//            shared monthly Claude budget and on the job's own cap.
//   collect  reads finished batches, places the parts (soundParts) and stores them. A sentence
//            whose parts do not hold is asked once more, then stored with parts null.
//   trial    asks each model for the hand-written golden set and scores it, and prints thirty
//            library sentences as the chosen model analyses them. Writes only the scores
//            (sentence_parts_trials).
//   auto     what the clock starts: the trial once per model and prompt; only when it passed,
//            collect and submit, until the library and then the examples are done.
//
// Resumable without a job table: what is left is what has no `parts` key; a request's custom_id
// says which sentences it asked for; failed tries are counted in graded_texts.checks.parts
// (private). While a batch is open nothing new is sent, so no sentence is paid for twice.
import type Anthropic from '@anthropic-ai/sdk';
import { claudeMaxTokens, textThinkingOff, toClaudeSchema } from '../../supabase/functions/_shared/ai-claude-text.ts';
import { checkSentences, sentencesMaxTokens } from '../../supabase/functions/_shared/analysis.ts';
import {
  type AnalysisSentenceInput,
  MAX_ANALYSIS_EN_CHARS,
  MAX_ANALYSIS_SENTENCES,
  MAX_ANALYSIS_TOTAL_CHARS,
  SENTENCES_PROMPT_VERSION,
} from '../../supabase/functions/_shared/analysis-contract.ts';
import {
  buildSentencesUserPrompt,
  SENTENCES_RESPONSE_SCHEMA,
  SENTENCES_SYSTEM_PROMPT,
} from '../../supabase/functions/_shared/analysis-prompt.ts';
import { answerText, type CalledMessage } from '../../supabase/functions/_shared/claude-message.ts';
import { callCostUsd, reserveUsd, roundUsd, tokenBound } from '../../supabase/functions/_shared/claude-models.ts';
import { type SentencePart, soundParts } from '../../supabase/functions/_shared/sentence-parts.ts';
import {
  recordTextSpend,
  reserveTextBudget,
  settleTextBudget,
  type TextBudget,
} from '../../supabase/functions/_shared/text-budget.ts';
import type { BatchApi, BatchResult, Log } from './batch-api.ts';
import { type GoldenSentence, PARTS_GOLDEN } from './parts-golden.ts';

/** Answers per sentence: the first and one more when its parts do not hold. */
export const PARTS_MAX_TRIES = 2;
/** A request's sentences lie within this many of its first one (custom_id has room for no more). */
const SPAN = 48;

export interface PartsSentence {
  en: string;
  tr: string;
  parts?: SentencePart[] | null;
  [key: string]: unknown;
}

export interface PartsText {
  id: string;
  title: string;
  title_tr: string | null;
  level: string;
  sentences: PartsSentence[];
  checks: Record<string, unknown>;
}

export interface PartsBatch {
  id: string;
  hold_id: string | null;
  model: string;
  prompt_version: string;
  /** The examples stage: which sentences each request asked for. */
  requests_map: Record<string, string[]> | null;
}

/** A shared example sentence without parts (example_parts_targets). */
export interface PartsExample {
  id: string;
  en: string;
  tr: string;
  tries: number;
}
export interface PartsExampleResult extends PartsExample {
  parts: SentencePart[] | null;
}

/** What the job needs from the database (SupabasePartsStore implements it). */
export interface PartsStore {
  approvedTexts(): Promise<PartsText[]>;
  saveParts(
    id: string,
    patch: { sentences: PartsSentence[]; title_tr: string | null; checks: Record<string, unknown> },
  ): Promise<void>;
  /** Examples still to do: the first `limit`, and how many in all. */
  exampleTargets(limit: number, version: string): Promise<{ total: number; rows: PartsExample[] }>;
  /** Writes parts and tries, only while the sentence and its Turkish are unchanged. */
  saveExampleParts(rows: PartsExampleResult[], version: string): Promise<void>;
  lastTrial(model: string, promptVersion: string): Promise<{ passed: boolean } | null>;
  saveTrial(row: TrialRow): Promise<void>;
  insertBatch(row: {
    requests_map: Record<string, string[]> | null;
    id: string;
    hold_id: string | null;
    reserved_usd: number;
    requests: number;
    model: string;
    prompt_version: string;
  }): Promise<void>;
  openBatches(): Promise<PartsBatch[]>;
  closeBatch(id: string, costUsd: number): Promise<void>;
}

export interface PartsDeps {
  store: PartsStore;
  budget: TextBudget;
  batches: BatchApi;
  model: string;
  log: Log;
}

/** This job's own cap for the month: PARTS_CAP_USD, default 40 US$ (owner, 2026-12-22). */
export const DEFAULT_PARTS_CAP_USD = 40;
export function partsCapUsd(env: (k: string) => string | undefined): number {
  const v = Number(env('PARTS_CAP_USD'));
  return roundUsd(Number.isFinite(v) && v > 0 ? v : DEFAULT_PARTS_CAP_USD);
}

// ------------------------------------------------------------------ requests

export interface PartsRequest {
  customId: string;
  textId: string;
  sentences: AnalysisSentenceInput[];
  again: boolean;
  /** Examples stage: lexicon_examples ids by position. */
  exampleIds?: string[];
}

/** The title's number in a request: past every sentence (a text has at most 160). */
export const TITLE_INDEX = 999;
/** Its key in checks.parts.tries. */
const TITLE_KEY = 'title';

/** "p_<text id>_<try>[t]_<first index>_<which of the next 48, hex>", t: the title too; ≤ 64 characters. */
export function partsCustomId(textId: string, tries: number, indexes: readonly number[], title = false): string {
  const from = indexes[0] ?? 0;
  const mask = indexes.reduce((m, i) => m | (1n << BigInt(i - from)), 0n);
  return `p_${textId.replace(/-/g, '')}_${tries}${title ? 't' : ''}_${from}_${mask.toString(16)}`;
}

export function parsePartsCustomId(
  id: string,
): { textId: string; indexes: number[]; title: boolean; tries: number } | null {
  const m = /^p_([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})_(\d)(t?)_(\d{1,3})_([0-9a-f]{1,12})$/.exec(id);
  if (!m) return null;
  const mask = BigInt(`0x${m[9]}`);
  const indexes: number[] = [];
  for (let k = 0; k < SPAN; k++) if (mask & (1n << BigInt(k))) indexes.push(Number(m[8]) + k);
  return { textId: m.slice(1, 6).join('-'), indexes, title: m[7] === 't', tries: Number(m[6]) };
}

/** checks.parts: the prompt of the parts, tries that did not hold, and what still has older parts. */
interface PartsNote {
  version?: string;
  tries?: Record<string, number>;
  stale?: number[];
}

/**
 * What is left of a text for prompt `version`: sentences never analysed, and after a change of the
 * prompt every sentence once more. Their old parts stay until the new ones are there.
 */
export function openOf(t: Pick<PartsText, 'checks' | 'sentences'>, version: string): { open: Set<number>; tries: Record<string, number> } {
  const note = (t.checks.parts ?? {}) as PartsNote;
  const same = note.version === version;
  const stale = new Set(same ? (note.stale ?? []) : t.sentences.keys());
  return {
    open: new Set([...t.sentences.keys()].filter((i) => t.sentences[i]!.parts === undefined || stale.has(i))),
    tries: same ? { ...note.tries } : {},
  };
}

/** The open sentences as requests, text by text in reading order. */
export function partsRequests(texts: readonly PartsText[]): PartsRequest[] {
  const out: PartsRequest[] = [];
  for (const t of texts) {
    const { open, tries } = openOf(t, SENTENCES_PROMPT_VERSION);
    // First and second tries never share a request: the second one tells the model what went wrong.
    for (const again of [false, true]) {
      let title = !t.title_tr && (tries[TITLE_KEY] ?? 0) > 0 === again && (tries[TITLE_KEY] ?? 0) < PARTS_MAX_TRIES;
      let cur: number[] = [];
      let chars = 0;
      const flush = () => {
        if (!cur.length && !title) return;
        out.push({
          customId: partsCustomId(t.id, again ? 1 : 0, cur, title),
          textId: t.id,
          again,
          sentences: [
            ...(title ? [{ i: TITLE_INDEX, en: t.title }] : []),
            ...cur.map((i) => ({ i, en: t.sentences[i]!.en, tr: t.sentences[i]!.tr })),
          ],
        });
        title = false;
        cur = [];
        chars = 0;
      };
      t.sentences.forEach((s, i) => {
        if (!open.has(i) || (tries[i] ?? 0) > 0 !== again) return;
        if (s.en.length > MAX_ANALYSIS_EN_CHARS || !s.tr) return;
        if (
          cur.length + (title ? 1 : 0) >= MAX_ANALYSIS_SENTENCES ||
          (cur.length > 0 && (chars + s.en.length > MAX_ANALYSIS_TOTAL_CHARS || i - cur[0]! >= SPAN))
        )
          flush();
        cur.push(i);
        chars += s.en.length;
      });
      flush();
    }
  }
  return out;
}

/** Example sentences as requests of twelve; second tries apart. They do not belong together. */
export function exampleRequests(rows: readonly PartsExample[]): PartsRequest[] {
  const out: PartsRequest[] = [];
  for (const again of [false, true]) {
    const list = rows.filter((r) => r.tries > 0 === again);
    for (let k = 0; k < list.length; k += MAX_ANALYSIS_SENTENCES) {
      const part = list.slice(k, k + MAX_ANALYSIS_SENTENCES);
      out.push({
        customId: `e_${again ? 1 : 0}_${out.length}_${part[0]!.id.replace(/-/g, '')}`,
        textId: '',
        again,
        sentences: part.map((r, i) => ({ i, en: r.en, tr: r.tr })),
        exampleIds: part.map((r) => r.id),
      });
    }
  }
  return out;
}

const kindOf = (r: Pick<PartsRequest, 'exampleIds'>): 'text' | 'card' => (r.exampleIds ? 'card' : 'text');

export function partsParams(
  model: string,
  sentences: readonly AnalysisSentenceInput[],
  opts: { again?: boolean; kind?: 'text' | 'card' } = {},
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: claudeMaxTokens(model, sentencesMaxTokens(sentences)),
    ...(textThinkingOff(model) ? { thinking: { type: 'between_tools' as const } } : {}),
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: toClaudeSchema(SENTENCES_RESPONSE_SCHEMA) as Record<string, unknown> },
    },
    system: [{ type: 'text', text: SENTENCES_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [
      { role: 'user', content: buildSentencesUserPrompt({ kind: opts.kind ?? 'text', sentences, again: opts.again ?? false }) },
    ],
  };
}

const inputTokens = (p: Anthropic.MessageCreateParamsNonStreaming) =>
  tokenBound(SENTENCES_SYSTEM_PROMPT + String(p.messages[0]!.content));

function boundUsd(p: Anthropic.MessageCreateParamsNonStreaming, batch: boolean): number {
  return reserveUsd(p.model, { inputTokens: inputTokens(p), maxTokens: p.max_tokens, batch });
}

/** About 150 answer tokens a sentence (its parts in both languages), more when the model thinks. */
export function expectedUsd(model: string, r: Pick<PartsRequest, 'sentences'>): number {
  return callCostUsd(
    model,
    {
      input_tokens: inputTokens(partsParams(model, r.sentences)),
      output_tokens: 150 * r.sentences.length + (textThinkingOff(model) ? 0 : 600),
    },
    { batch: true },
  );
}

const sum = (xs: readonly number[]) => roundUsd(xs.reduce((a, b) => a + b, 0), 'up');

// ------------------------------------------------------------------ count

export interface PartsCount {
  texts: number;
  sentences: number;
  /** With parts. */
  analysed: number;
  /** Asked twice (or a title): kept without parts. */
  without: number;
  missing: number;
  /** Titles without Turkish. */
  titlesMissing: number;
  /** Example sentences on somebody's cards without parts. */
  examplesMissing: number;
  requests: number;
  estimatedUsd: number;
  upperBoundUsd: number;
}

export async function runCount(deps: Pick<PartsDeps, 'store' | 'model'>): Promise<PartsCount> {
  const texts = await deps.store.approvedTexts();
  const all = texts.flatMap((t) => {
    const { open } = openOf(t, SENTENCES_PROMPT_VERSION);
    return t.sentences.map((s, i) => ({ parts: s.parts, open: open.has(i) }));
  });
  const examples = await deps.store.exampleTargets(20_000, SENTENCES_PROMPT_VERSION);
  const reqs = [...partsRequests(texts), ...exampleRequests(examples.rows)];
  return {
    texts: texts.length,
    sentences: all.length,
    analysed: all.filter((s) => !s.open && s.parts).length,
    without: all.filter((s) => !s.open && !s.parts).length,
    missing: all.filter((s) => s.open).length,
    titlesMissing: texts.filter((t) => !t.title_tr).length,
    examplesMissing: examples.total,
    requests: reqs.length,
    estimatedUsd: sum(reqs.map((r) => expectedUsd(deps.model, r))),
    upperBoundUsd: sum(reqs.map((r) => boundUsd(partsParams(deps.model, r.sentences), true))),
  };
}

// ------------------------------------------------------------------ submit

export interface PartsSubmit {
  submitted: number;
  sentences: number;
  reservedUsd: number;
  estimatedUsd: number;
  stopped: 'done' | 'budget' | 'empty' | 'open_batch';
}

export async function runPartsSubmit(
  deps: PartsDeps,
  opts: { max: number; dryRun?: boolean },
): Promise<PartsSubmit> {
  const out: PartsSubmit = { submitted: 0, sentences: 0, reservedUsd: 0, estimatedUsd: 0, stopped: 'empty' };
  if ((await deps.store.openBatches()).length > 0) return { ...out, stopped: 'open_batch' };
  // The library first; the example sentences once nothing of it is left.
  let requests = partsRequests(await deps.store.approvedTexts());
  if (requests.length === 0)
    requests = exampleRequests((await deps.store.exampleTargets(opts.max * MAX_ANALYSIS_SENTENCES, SENTENCES_PROMPT_VERSION)).rows);
  let picked = requests
    .slice(0, opts.max)
    .map((r) => {
      const params = partsParams(deps.model, r.sentences, { again: r.again, kind: kindOf(r) });
      return { r, params, bound: boundUsd(params, true) };
    });
  if (picked.length === 0) return out;
  out.stopped = 'done';
  let hold: string | null = null;
  while (picked.length > 0) {
    out.reservedUsd = sum(picked.map((p) => p.bound));
    if (opts.dryRun) break;
    hold = await reserveTextBudget(deps.budget, out.reservedUsd, 'sentence_parts', { batch: true });
    if (hold) break;
    out.stopped = 'budget';
    picked = picked.slice(0, Math.floor(picked.length / 2));
  }
  if (picked.length === 0) return { ...out, reservedUsd: 0 };
  out.submitted = picked.length;
  out.sentences = picked.reduce((n, p) => n + p.r.sentences.length, 0);
  out.estimatedUsd = sum(picked.map((p) => expectedUsd(deps.model, p.r)));
  if (opts.dryRun) return out;
  let batch: { id: string };
  try {
    batch = await deps.batches.create(picked.map((p) => ({ custom_id: p.r.customId, params: p.params })));
  } catch (e) {
    if (hold) await settleTextBudget(deps.budget, hold, 0);
    throw e;
  }
  const map = picked.flatMap((p) => (p.r.exampleIds ? [[p.r.customId, p.r.exampleIds] as const] : []));
  try {
    await deps.store.insertBatch({
      requests_map: map.length ? Object.fromEntries(map) : null,
      id: batch.id,
      hold_id: hold,
      reserved_usd: out.reservedUsd,
      requests: picked.length,
      model: deps.model,
      prompt_version: SENTENCES_PROMPT_VERSION,
    });
  } catch (e) {
    // Nobody would ever collect it, and the next run would send the same again: stop it. When even
    // that fails, its reservation stays, since it will be billed.
    if (deps.batches.cancel) {
      await deps.batches.cancel(batch.id);
      if (hold) await settleTextBudget(deps.budget, hold, 0);
    }
    deps.log('sentence parts batch canceled', { batch_id: batch.id });
    throw e;
  }
  deps.log('sentence parts batch submitted', { batch_id: batch.id, ...out });
  return out;
}

// ------------------------------------------------------------------ collect

export interface PartsCollect {
  /** Batches still being worked on. */
  open: number;
  analysed: number;
  /** Given up or without a verb: stored with parts null. */
  without: number;
  /** Will be asked once more. */
  again: number;
  failedRequests: number;
  costUsd: number;
}

function parseAnswer(msg: CalledMessage): unknown {
  if (msg.stop_reason === 'refusal') return null;
  try {
    return JSON.parse(answerText(msg));
  } catch {
    return null;
  }
}

/** The job adds parts; a changed sentence or translation would be a bug: nothing is written then. */
function assertUntouched(before: PartsText, after: readonly PartsSentence[]): void {
  const same =
    after.length === before.sentences.length &&
    after.every((s, i) => s.en === before.sentences[i]!.en && s.tr === before.sentences[i]!.tr);
  if (!same) throw new Error(`text ${before.id}: a sentence or its Turkish would change`);
}

export async function runPartsCollect(deps: PartsDeps): Promise<PartsCollect> {
  const report: PartsCollect = { open: 0, analysed: 0, without: 0, again: 0, failedRequests: 0, costUsd: 0 };
  for (const b of await deps.store.openBatches()) {
    if ((await deps.batches.retrieve(b.id)).processing_status !== 'ended') {
      report.open++;
      continue;
    }
    const texts = new Map((await deps.store.approvedTexts()).map((t) => [t.id, t]));
    const changed = new Map<
      string,
      { sentences: PartsSentence[]; title_tr: string | null; open: Set<number>; tries: Record<string, number> }
    >();
    const examples = new Map(
      b.requests_map ? (await deps.store.exampleTargets(20_000, b.prompt_version)).rows.map((r) => [r.id, r]) : [],
    );
    const exampleResults: PartsExampleResult[] = [];
    const seen = new Set<string>();
    let cost = 0;
    for await (const res of (await deps.batches.results(b.id)) as AsyncIterable<BatchResult>) {
      if (seen.has(res.custom_id)) continue;
      seen.add(res.custom_id);
      const ok = res.result.type === 'succeeded';
      if (!ok) report.failedRequests++;
      // Canceled or expired: never looked at, asked again. An error is an answer that did not
      // hold, or a request the API refuses would be sent every hour for good.
      if (!ok && res.result.type !== 'errored') continue;
      const msg = ok ? (res.result as unknown as { message: CalledMessage }).message : null;
      if (msg) cost += callCostUsd(msg.model ?? b.model, msg.usage, { batch: true });
      const ids = b.requests_map?.[res.custom_id];
      if (ids) {
        const asked = ids.flatMap((x, i) => {
          const e = examples.get(x);
          // Gone from the cards, edited or done; or this answer is stored already (a run that was
          // cut short before the batch was closed): then its count of tries has moved on.
          return e && e.tries === (res.custom_id.startsWith('e_1_') ? 1 : 0) ? [{ e, s: { i, en: e.en, tr: e.tr } }] : [];
        });
        const answers = checkSentences(msg && parseAnswer(msg), asked.map((x) => x.s));
        for (const { e, s } of asked) {
          const a = answers.get(s.i);
          const tries = a?.parts ? e.tries : a?.sound ? PARTS_MAX_TRIES : e.tries + 1;
          exampleResults.push({ ...e, parts: a?.parts ?? null, tries });
          if (a?.parts) report.analysed++;
          else if (tries >= PARTS_MAX_TRIES) report.without++;
          else report.again++;
        }
        continue;
      }
      const id = parsePartsCustomId(res.custom_id);
      const text = id ? texts.get(id.textId) : undefined;
      if (!id || !text) continue; // withdrawn meanwhile
      const c = changed.get(text.id) ?? {
        ...openOf(text, b.prompt_version),
        sentences: text.sentences.map((s) => ({ ...s })),
        title_tr: text.title_tr,
      };
      changed.set(text.id, c);
      // Only what this request asked for as the try it was (see the examples above).
      const asked = id.indexes.filter((i) => c.sentences[i] && c.open.has(i) && (c.tries[i] ?? 0) === id.tries);
      const wantsTitle = id.title && !c.title_tr && (c.tries[TITLE_KEY] ?? 0) === id.tries;
      const answers = checkSentences(msg && parseAnswer(msg), [
        ...(wantsTitle ? [{ i: TITLE_INDEX, en: text.title }] : []),
        ...asked.map((i) => ({ i, en: c.sentences[i]!.en, tr: c.sentences[i]!.tr })),
      ]);
      if (wantsTitle) {
        const tr = answers.get(TITLE_INDEX)?.tr;
        // Only its Turkish counts: a title has no parts.
        if (tr && tr.length <= 300) {
          c.title_tr = tr;
          delete c.tries[TITLE_KEY];
        } else c.tries[TITLE_KEY] = (c.tries[TITLE_KEY] ?? 0) + 1;
      }
      for (const i of asked) {
        const a = answers.get(i);
        if (a?.sound) {
          c.sentences[i]!.parts = a.parts;
          c.open.delete(i);
          delete c.tries[i];
          if (a.parts) report.analysed++;
          else report.without++;
          continue;
        }
        const tries = (c.tries[i] ?? 0) + 1;
        if (tries >= PARTS_MAX_TRIES) {
          c.sentences[i]!.parts = null;
          c.open.delete(i);
          delete c.tries[i];
          report.without++;
        } else {
          c.tries[i] = tries;
          report.again++;
        }
      }
    }
    // Texts first, then the batch: a run cut short here reads the batch again, and what is
    // already stored is skipped.
    if (exampleResults.length) await deps.store.saveExampleParts(exampleResults, b.prompt_version);
    for (const [id, c] of changed) {
      assertUntouched(texts.get(id)!, c.sentences);
      const stale = [...c.open].filter((i) => c.sentences[i]!.parts !== undefined);
      const note: PartsNote & { model: string } = {
        version: b.prompt_version,
        model: b.model,
        tries: c.tries,
        ...(stale.length ? { stale } : {}),
      };
      const checks = { ...texts.get(id)!.checks, parts: note };
      await deps.store.saveParts(id, { sentences: c.sentences, title_tr: c.title_tr, checks });
    }
    cost = roundUsd(cost);
    // Closed first: a run cut short between the two must not book the cost twice. (Then the
    // reservation stays until the month ends: too much held, never too little.)
    await deps.store.closeBatch(b.id, cost);
    if (b.hold_id) await settleTextBudget(deps.budget, b.hold_id, cost);
    report.costUsd = roundUsd(report.costUsd + cost);
    deps.log('sentence parts batch collected', { batch_id: b.id, cost_usd: cost });
  }
  return report;
}

// ------------------------------------------------------------------ trial

/** One direct model call (not a batch), for the trial. */
export type AskModel = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<CalledMessage>;

/** The role of every letter of a sentence, '-' outside the parts. */
function roleMap(sentence: string, parts: readonly SentencePart[] | null, lang: 'en' | 'tr'): string {
  const out = [...Array(sentence.length)].map(() => '-');
  for (const p of parts ?? []) for (const [a, b] of p[lang]) out.fill(p.r, a, b);
  return out.join('');
}

/** Share of the golden set's letters (both languages) that got the hand-written role, 0..1. */
export function goldenAgreement(golden: GoldenSentence, parts: readonly SentencePart[] | null): number {
  if (!parts) return 0;
  const want = soundParts(golden.en, golden.tr, golden.words)!;
  let same = 0;
  let all = 0;
  for (const lang of ['en', 'tr'] as const) {
    const s = golden[lang];
    const [a, b] = [roleMap(s, want, lang), roleMap(s, parts, lang)];
    for (let i = 0; i < s.length; i++) {
      if (!/[\p{L}\p{N}]/u.test(s[i]!)) continue;
      all++;
      if (a[i] === b[i]) same++;
    }
  }
  return all ? same / all : 0;
}

/**
 * What the default model must reach on the golden set before the job writes anything (decision
 * 0095): 85 % of the parts as by hand, 95 % of the sentences sound (after the usual second try),
 * 95 % of the given translations left alone. (What is stored is always the given translation:
 * checkSentences keeps it, assertUntouched and example_parts_set refuse anything else.)
 */
export const TRIAL_GATE = { partsRight: 0.85, sound: 0.95, trUntouched: 0.95 } as const;

export function trialPasses(s: Pick<ModelScore, 'sound' | 'of' | 'partsRight' | 'trUntouched'>): boolean {
  return (
    s.of > 0 &&
    s.partsRight >= TRIAL_GATE.partsRight &&
    s.sound / s.of >= TRIAL_GATE.sound &&
    s.trUntouched >= TRIAL_GATE.trUntouched
  );
}

/** Letters of a part in one language, as positions. */
function letters(sentence: string, p: SentencePart | null, lang: 'en' | 'tr'): Set<number> {
  const out = new Set<number>();
  for (const [a, b] of p?.[lang] ?? []) for (let i = a; i < b; i++) if (/[\p{L}\p{N}]/u.test(sentence[i]!)) out.add(i);
  return out;
}

/** Overlap of two places, 0..1; both empty (Turkish leaves the part out): 1. */
function overlap(a: ReadonlySet<number>, b: ReadonlySet<number>): number {
  if (a.size === 0 && b.size === 0) return 1;
  const both = [...a].filter((x) => b.has(x)).length;
  return both / (a.size + b.size - both);
}

/**
 * Parts of one golden sentence the model got right: the same role, and four fifths of the place in
 * both languages. `of` counts the longer of the two lists, so a part too many costs as well.
 */
export function partsRight(golden: GoldenSentence, parts: readonly SentencePart[] | null): { right: number; of: number } {
  const want = soundParts(golden.en, golden.tr, golden.words)!;
  const left = [...(parts ?? [])];
  let right = 0;
  for (const w of want) {
    const at = left.findIndex(
      (g) =>
        g.r === w.r &&
        overlap(letters(golden.en, w, 'en'), letters(golden.en, g, 'en')) >= 0.8 &&
        overlap(letters(golden.tr, w, 'tr'), letters(golden.tr, g, 'tr')) >= 0.8,
    );
    if (at < 0) continue;
    left.splice(at, 1);
    right++;
  }
  return { right, of: Math.max(want.length, parts?.length ?? 0) };
}

/** One row of sentence_parts_trials. */
export interface TrialRow {
  model: string;
  prompt_version: string;
  passed: boolean;
  sentences: number;
  sound: number;
  parts_right: number;
  tr_untouched: number;
  exact: number;
  cost_usd: number;
  worst: ModelScore['worst'];
}

export interface ModelScore {
  model: string;
  /** Sentences whose parts held (after the usual second try), of the golden set. */
  sound: number;
  of: number;
  /** Share of the parts as by hand, 0..1. */
  partsRight: number;
  /** Share of the given translations the model left alone (an empty or the same tr), 0..1. */
  trUntouched: number;
  passed: boolean;
  /** Mean agreement with the hand-written parts, 0..1. */
  agreement: number;
  /** Sentences analysed exactly as by hand. */
  exact: number;
  costUsd: number;
  worst: { en: string; got: string; want: string; agreement: number }[];
}

export const showParts = (en: string, tr: string, parts: readonly SentencePart[] | null): string =>
  parts
    ? parts
        .map((p) => `${p.r}[${p.en.map(([a, b]) => en.slice(a, b)).join(' … ')} = ${p.tr.map(([a, b]) => tr.slice(a, b)).join(' … ') || '∅'}]`)
        .join(' ')
    : '(no parts)';

/** Sentences whose given Turkish the model wrote anew (it should answer an empty tr). */
function changedTranslations(raw: unknown, asked: readonly AnalysisSentenceInput[]): number[] {
  const plain = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
  const rows = (raw as { sentences?: unknown } | null)?.sentences;
  if (!Array.isArray(rows)) return [];
  return asked.flatMap((s) => {
    const r = rows.find((x) => (x as { i?: unknown } | null)?.i === s.i) as { tr?: unknown } | undefined;
    const tr = typeof r?.tr === 'string' ? plain(r.tr) : '';
    return tr && tr !== plain(s.tr ?? '') ? [s.i] : [];
  });
}

export interface TrialReport {
  scores: ModelScore[];
  samples: { title: string; en: string; tr: string; parts: string }[];
  /** The same sentences translated without their Turkish, per model: read these by eye. */
  translations: { en: string; library: string; byModel: Record<string, string> }[];
  costUsd: number;
}

export async function runTrial(
  deps: Pick<PartsDeps, 'store' | 'budget' | 'model' | 'log'> & { ask: AskModel },
  opts: { models: readonly string[]; sentences?: number },
): Promise<TrialReport> {
  let costUsd = 0;
  const ask = async (model: string, sentences: AnalysisSentenceInput[], kind: 'text' | 'card', again = false) => {
    const params = partsParams(model, sentences, { kind, again });
    const r = await recordTextSpend(deps.budget, { purpose: 'sentence_parts', boundUsd: boundUsd(params, false) }, async () => {
      const msg = await deps.ask(params);
      return { value: msg, costUsd: callCostUsd(msg.model ?? model, msg.usage) };
    });
    if (r.kind === 'budget') throw new Error('the monthly Claude budget cannot cover the trial');
    costUsd = roundUsd(costUsd + r.costUsd);
    deps.log('trial call', { model, sentences: sentences.length, cost_usd: r.costUsd, running_usd: costUsd });
    const raw = parseAnswer(r.value);
    return { raw, answers: checkSentences(raw, sentences), costUsd: r.costUsd };
  };
  const twelves = <T>(xs: readonly T[]) =>
    Array.from({ length: Math.ceil(xs.length / MAX_ANALYSIS_SENTENCES) }, (_, k) =>
      xs.slice(k * MAX_ANALYSIS_SENTENCES, (k + 1) * MAX_ANALYSIS_SENTENCES),
    );

  const scores: ModelScore[] = [];
  for (const model of opts.models) {
    const got = new Map<number, SentencePart[] | null>();
    let cost = 0;
    const touched = new Set<number>();
    const golden = PARTS_GOLDEN.map((g, i) => ({ i, en: g.en, tr: g.tr }));
    const askAll = async (list: typeof golden, again: boolean) => {
      for (const chunk of twelves(list)) {
        const r = await ask(model, chunk, 'card', again);
        cost += r.costUsd;
        for (const [i, a] of r.answers) if (a.parts) got.set(i, a.parts);
        for (const i of changedTranslations(r.raw, chunk)) touched.add(i);
      }
    };
    await askAll(golden, false);
    await askAll(golden.filter((g) => !got.has(g.i)), true);
    const rows = PARTS_GOLDEN.map((g, i) => ({ g, parts: got.get(i) ?? null, a: goldenAgreement(g, got.get(i) ?? null) }));
    const counted = rows.map((r) => partsRight(r.g, r.parts));
    const share = (n: number, of: number) => Math.floor((n / of) * 10_000) / 10_000;
    const gate = {
      sound: rows.filter((r) => r.parts).length,
      of: rows.length,
      partsRight: share(counted.reduce((n, c) => n + c.right, 0), counted.reduce((n, c) => n + c.of, 0)),
      trUntouched: share(rows.length - touched.size, rows.length),
    };
    const score: ModelScore = {
      model,
      ...gate,
      passed: trialPasses(gate),
      agreement: Math.round((rows.reduce((n, r) => n + r.a, 0) / rows.length) * 1000) / 1000,
      exact: rows.filter((r) => r.a === 1).length,
      costUsd: roundUsd(cost),
      worst: rows
        .filter((r) => r.a < 1)
        .sort((x, y) => x.a - y.a)
        .slice(0, 8)
        .map((r) => ({
          en: r.g.en,
          got: showParts(r.g.en, r.g.tr, r.parts),
          want: showParts(r.g.en, r.g.tr, soundParts(r.g.en, r.g.tr, r.g.words)),
          agreement: Math.round(r.a * 100) / 100,
        })),
    };
    scores.push(score);
    await deps.store.saveTrial({
      model,
      prompt_version: SENTENCES_PROMPT_VERSION,
      passed: score.passed,
      sentences: score.of,
      sound: score.sound,
      parts_right: score.partsRight,
      tr_untouched: score.trUntouched,
      exact: score.exact,
      cost_usd: score.costUsd,
      worst: score.worst,
    });
  }

  // Thirty library sentences, spread over the levels: whole runs, so the text stays a text.
  const wanted = opts.sentences ?? 30;
  const byLevel = new Map<string, PartsText>();
  for (const t of await deps.store.approvedTexts()) if (!byLevel.has(t.level)) byLevel.set(t.level, t);
  const picked = [...byLevel.values()];
  const each = Math.min(MAX_ANALYSIS_SENTENCES, Math.ceil(wanted / Math.max(1, picked.length)));
  const samples: TrialReport['samples'] = [];
  const translations: TrialReport['translations'] = [];
  for (const [n, t] of picked.entries()) {
    const run = t.sentences.slice(0, Math.min(each, wanted - samples.length)).map((s, i) => ({ i, en: s.en, tr: s.tr }));
    if (run.length === 0) break;
    const { answers } = await ask(deps.model, run, 'text');
    for (const s of run)
      samples.push({ title: t.title, en: s.en, tr: s.tr, parts: showParts(s.en, s.tr, answers.get(s.i)?.parts ?? null) });
    if (n >= 2) continue;
    const byModel = new Map<string, Map<number, string>>();
    for (const model of opts.models) {
      const r = await ask(model, run.map(({ i, en }) => ({ i, en })), 'text');
      byModel.set(model, new Map([...r.answers].map(([i, a]) => [i, a.tr])));
    }
    for (const s of run)
      translations.push({
        en: s.en,
        library: s.tr,
        byModel: Object.fromEntries([...byModel].map(([m, a]) => [m, a.get(s.i) ?? '(none)'])),
      });
  }
  return { scores, samples, translations, costUsd };
}

// ------------------------------------------------------------------ auto

export interface AutoReport {
  /** gate: the trial did not pass; library / examples: at work there; done: nothing left. */
  phase: 'gate' | 'library' | 'examples' | 'budget' | 'done';
  status: 'ok' | 'partial' | 'failed';
  /** There is more to do soon: the clock starts the next run within the hour. */
  more: boolean;
  trial: TrialReport | null;
  collected: PartsCollect | null;
  sent: PartsSubmit | null;
  library_missing: number;
  examples_missing: number;
}

/**
 * One run of the clock (decision 0095). Writes nothing before the default model has passed the
 * trial for this prompt; a failed trial is not repeated until the model or the prompt changes
 * (or a trial started by hand passes).
 */
export async function runAuto(
  deps: PartsDeps & { ask: AskModel },
  opts: { max: number; trialModels: readonly string[] },
): Promise<AutoReport> {
  const left = async () => {
    const c = await runCount(deps);
    return { library_missing: c.missing + c.titlesMissing, examples_missing: c.examplesMissing, c };
  };
  let trial: TrialReport | null = null;
  let gate = await deps.store.lastTrial(deps.model, SENTENCES_PROMPT_VERSION);
  if (!gate) {
    trial = await runTrial(deps, { models: [...new Set([deps.model, ...opts.trialModels])] });
    gate = { passed: trial.scores.find((s) => s.model === deps.model)!.passed };
  }
  if (!gate.passed) {
    const { library_missing, examples_missing } = await left();
    return { phase: 'gate', status: 'failed', more: false, trial, collected: null, sent: null, library_missing, examples_missing };
  }
  const collected = await runPartsCollect(deps);
  const sent = await runPartsSubmit(deps, { max: opts.max });
  const { library_missing, examples_missing, c } = await left();
  const budget = sent.stopped === 'budget' && sent.submitted === 0;
  const waiting = collected.open > 0 || sent.submitted > 0;
  const base = { trial, collected, sent, library_missing, examples_missing };
  if (budget) return { ...base, phase: 'budget', status: 'partial', more: false };
  if (!waiting && c.requests === 0) return { ...base, phase: 'done', status: 'ok', more: false };
  return { ...base, phase: library_missing > 0 ? 'library' : 'examples', status: 'ok', more: true };
}

/** A finished job is not looked at again for this long, whoever starts it (the backstop does). */
export const REST_MS = 20 * 3_600_000;

/**
 * Nothing to do for an automatic run: the last one ended with nothing more to do (or stopped at
 * the gate or the budget) less than REST_MS ago, with the same model and prompt. Decided from the
 * heartbeat alone, before anything is read.
 */
export function resting(
  last: { last_run_at: string; details: Record<string, unknown> } | null,
  now: number,
  model: string,
): boolean {
  if (!last) return false;
  const d = last.details;
  return (
    ['done', 'gate', 'budget'].includes(String(d.phase)) &&
    d.more === false &&
    d.model === model &&
    d.prompt_version === SENTENCES_PROMPT_VERSION &&
    now - Date.parse(last.last_run_at) < REST_MS
  );
}

/**
 * Whether a crashed run is tried again within the hour: twice, then the next night. `before`: the
 * details of the job's last heartbeat.
 */
export function afterCrash(before: Record<string, unknown> | null): { fails: number; more: boolean } {
  const fails = (typeof before?.fails === 'number' ? before.fails : 0) + 1;
  return { fails, more: fails < 3 };
}
