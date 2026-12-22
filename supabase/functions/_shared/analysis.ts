// ai-sentences pipeline (decision 0095): the Turkish of up to twelve sentences and the parts of
// each (özne, yüklem, nesne, yer, zaman) in both languages.
//
//   request (closed: sentences, a Turkish the app has, the kind)
//   -> daily limit (one per request) -> one model call -> checks per sentence
//   -> one more call for the sentences whose parts did not hold (or were left out)
//   -> response; nothing is stored on the server
//
// The model only names words; where they stand is computed here (soundParts), so a wrong copy
// can never colour a wrong place. A sentence whose parts fail twice keeps its Turkish with parts
// null. The sentences are the user's own text: they are not cached, logged or written anywhere
// on the server (AGENTS.md rule 5); the device stores the answer in the user's own rows.

import { claudeTextModel } from './ai-claude-text.ts';
import { AiError } from './ai-provider.ts';
import {
  type AnalysisRequest,
  analysisRequest,
  type AnalysisResponse,
  type AnalysisSentenceInput,
  MAX_ANALYSIS_TR_CHARS,
  SENTENCES_PROMPT_VERSION,
} from './analysis-contract.ts';
import {
  analysisModelOutput,
  analysisModelSentence,
  buildSentencesUserPrompt,
  SENTENCES_RESPONSE_SCHEMA,
  SENTENCES_SYSTEM_PROMPT,
} from './analysis-prompt.ts';
import { ApiError } from './errors.ts';
import type { PipelineDeps } from './extract.ts';
import { type SentencePart, soundParts } from './sentence-parts.ts';

export const SENTENCES_TIMEOUT_MS = 50_000;
/** The whole request, both tries and every fallback: the client waits 130 s, the platform 150. */
export const SENTENCES_DEADLINE_MS = 110_000;
/** With less than this left the second try is not begun: the first answer is worth more. */
export const SECOND_TRY_MIN_MS = 40_000;

/** `work`, or an AiError when it takes longer than `ms`. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AiError('ai_failed', 'the request took too long')), Math.max(0, ms));
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The model of the sentence analysis: CLAUDE_SENTENCES_MODEL, else the text model (decision 0095). */
export const sentencesModel = (env: (k: string) => string | undefined): string =>
  env('CLAUDE_SENTENCES_MODEL')?.trim() || claudeTextModel(env);

/** Answer room for these sentences: Turkish, and every word of both languages once more. */
export function sentencesMaxTokens(sentences: readonly Pick<AnalysisSentenceInput, 'en'>[]): number {
  const chars = sentences.reduce((n, s) => n + s.en.length, 0);
  return Math.min(8192, 512 + sentences.length * 160 + Math.ceil(chars * 1.6));
}

/** Control characters and runs of spaces out; null when there is no text. */
export function cleanTr(raw: string | null | undefined): string | null {
  const v = (raw ?? '').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return v && v.length <= MAX_ANALYSIS_TR_CHARS && /\p{L}/u.test(v) ? v : null;
}

export interface CheckedSentence {
  i: number;
  tr: string;
  parts: SentencePart[] | null;
  /** False: the parts did not hold (parts null and worth another try). */
  sound: boolean;
}

/**
 * The usable sentences of a model answer. A given Turkish is kept whatever the model wrote; an
 * empty parts list is an answer ("no verb here"), not a failure.
 */
export function checkSentences(
  data: unknown,
  asked: readonly AnalysisSentenceInput[],
): Map<number, CheckedSentence> {
  const out = new Map<number, CheckedSentence>();
  const parsed = analysisModelOutput.safeParse(data);
  if (!parsed.success) return out;
  const byI = new Map(asked.map((s) => [s.i, s]));
  for (const raw of parsed.data.sentences) {
    const m = analysisModelSentence.safeParse(raw);
    const s = m.success ? byI.get(m.data.i) : undefined;
    if (!m.success || !s || out.has(s.i)) continue;
    const tr = s.tr ?? cleanTr(m.data.tr);
    if (!tr) continue;
    const words = m.data.parts;
    const parts = words?.length ? soundParts(s.en, tr, words) : null;
    out.set(s.i, { i: s.i, tr, parts, sound: parts !== null || words?.length === 0 });
  }
  return out;
}

/** The card fill's own daily counter (ai_feature_usage.feature). */
export const CARD_FILL_FEATURE = 'ai-sentences-cards';
/**
 * The two kinds are the client's word for it, so the card count cannot be a second helping for
 * texts without end: together they stop this far above the card limit.
 */
export const CARD_SUM_ALLOWANCE = 40;

export interface SentencesDeps extends PipelineDeps {
  /** Requests of kind 'card' per user and day (AI_DAILY_LIMIT_SENTENCES_CARDS). */
  cardLimit?: number;
  /** Milliseconds; tests. */
  now?: () => number;
}

export async function runSentences(body: unknown, deps: SentencesDeps): Promise<AnalysisResponse> {
  const parsed = analysisRequest.safeParse(body);
  if (!parsed.success)
    throw new ApiError(
      'invalid_input',
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  const req: AnalysisRequest = parsed.data;

  // Money is guarded by the text budget for both; only the counting differs.
  const own = req.kind === 'card' && deps.cardLimit && deps.store.consumeOwn ? deps.cardLimit : null;
  const usage = own
    ? await deps.store.consumeOwn!(deps.userId, CARD_FILL_FEATURE, own, {
        with: 'ai-sentences',
        sum: own + CARD_SUM_ALLOWANCE,
      })
    : await deps.store.consumeAi(deps.userId, deps.dailyLimit);
  if (!usage.allowed)
    throw new ApiError('daily_limit', `Daily AI limit reached (${usage.used}/${usage.limit}).`);

  const clock = deps.now ?? Date.now;
  const end = clock() + SENTENCES_DEADLINE_MS;
  const done = new Map<number, CheckedSentence>();
  let model: string | null = null;
  const ask = async (sentences: AnalysisSentenceInput[], again: boolean): Promise<void> => {
    const left = end - clock();
    const work = deps.provider().generateJson({
      system: SENTENCES_SYSTEM_PROMPT,
      user: buildSentencesUserPrompt({ kind: req.kind, sentences, again }),
      schema: SENTENCES_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
      validate: (d) => (analysisModelOutput.safeParse(d).success ? null : 'expected {sentences: [...]}'),
      maxOutputTokens: sentencesMaxTokens(sentences),
      timeoutMs: Math.max(1000, Math.min(SENTENCES_TIMEOUT_MS, left)),
    });
    const r = await within(left, work);
    model = r.model;
    for (const [i, s] of checkSentences(r.data, sentences)) if (s.sound || !done.has(i)) done.set(i, s);
  };

  try {
    await ask(req.sentences, false);
    const open = req.sentences
      .filter((s) => !done.get(s.i)?.sound)
      // A Turkish that is already there stays: only its parts are asked for again.
      .map((s) => ({ ...s, ...(done.get(s.i) ? { tr: done.get(s.i)!.tr } : {}) }));
    // Late: what has come goes back now.
    const time = end - clock() >= SECOND_TRY_MIN_MS;
    if (open.length > 0 && !time) deps.log?.('ai-sentences second try skipped', { left_ms: end - clock() });
    if (open.length > 0 && time) {
      const first = done.size;
      try {
        await ask(open, true);
      } catch (e) {
        // The first answer stands; without any, the failure is the answer.
        if (!(e instanceof AiError) || first === 0) throw e;
        deps.log?.('ai-sentences second try failed', { reason: e.message.slice(0, 200) });
      }
    }
    if (done.size === 0) throw new ApiError('ai_failed', 'The model answer was not usable.');
  } catch (e) {
    // Nothing came back: the day's count is given back (as ai-extract, ADR 0063).
    const back = own ? deps.store.refundOwn?.(deps.userId, CARD_FILL_FEATURE) : deps.store.refundAi?.(deps.userId);
    await back?.catch((x: unknown) =>
      deps.log?.('ai-sentences refund failed', { error: String(x) }),
    );
    if (e instanceof AiError) throw new ApiError(e.code, e.message, e.retryAfterS);
    throw e;
  }

  // Counts only: never a word of the sentences.
  deps.log?.('ai-sentences model call', {
    model,
    kind: req.kind,
    asked: req.sentences.length,
    translated: done.size,
    analysed: [...done.values()].filter((s) => s.parts).length,
  });
  return {
    prompt_version: SENTENCES_PROMPT_VERSION,
    model,
    sentences: req.sentences.flatMap((s) => {
      const d = done.get(s.i);
      return d ? [{ i: d.i, tr: d.tr, parts: d.parts }] : [];
    }),
    usage: { used: usage.used, limit: usage.limit },
  };
}
