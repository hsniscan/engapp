// Contract of the ai-sentences edge function (decision 0095): up to twelve sentences in, the
// Turkish of each and its parts out. Shared by the function and the web client (src/ai).
//
// The request is closed: sentences (and a Turkish the app already has) and the kind, nothing
// about the user, the text or the card they come from.

import { z } from 'zod';
import { usageInfo } from './contracts.ts';
import { PART_ROLES, type SentencePart } from './sentence-parts.ts';

/** Version of the prompt and response schema. Bump with every change (analysis-prompt.ts). */
export const SENTENCES_PROMPT_VERSION = 'sentences-v1';

export const MAX_ANALYSIS_SENTENCES = 12;
/** Longest English sentence analysed; longer "sentences" are lists or broken text. */
export const MAX_ANALYSIS_EN_CHARS = 1000;
export const MAX_ANALYSIS_TR_CHARS = 1500;
/** English characters of one request: about 25 s of writing for the model, so two tries fit. */
export const MAX_ANALYSIS_TOTAL_CHARS = 2000;

export const analysisRequest = z
  .strictObject({
    /** 'text': consecutive sentences of one text; 'card': sentences that do not belong together. */
    kind: z.enum(['text', 'card']),
    sentences: z
      .array(
        z.strictObject({
          i: z.number().int().min(0).max(100_000),
          en: z.string().min(1).max(MAX_ANALYSIS_EN_CHARS).regex(/\p{L}/u),
          /** The Turkish the app already has: kept as it is, only the parts are asked for. */
          tr: z.string().min(1).max(MAX_ANALYSIS_TR_CHARS).regex(/\p{L}/u).optional(),
        }),
      )
      .min(1)
      .max(MAX_ANALYSIS_SENTENCES),
  })
  .refine((r) => new Set(r.sentences.map((s) => s.i)).size === r.sentences.length, {
    message: 'i must be unique',
    path: ['sentences'],
  })
  .refine((r) => r.sentences.reduce((n, s) => n + s.en.length, 0) <= MAX_ANALYSIS_TOTAL_CHARS, {
    message: 'too much text for one request',
    path: ['sentences'],
  });
export type AnalysisRequest = z.infer<typeof analysisRequest>;
export type AnalysisSentenceInput = AnalysisRequest['sentences'][number];

const range = z.tuple([z.number().int().min(0), z.number().int().min(1)]);
export const sentencePartSchema: z.ZodType<SentencePart> = z.object({
  r: z.enum(PART_ROLES),
  en: z.array(range).min(1).max(12),
  tr: z.array(range).max(12),
});
export const sentencePartsSchema = z.array(sentencePartSchema).min(1).max(60);

export const analysisResponse = z.object({
  prompt_version: z.string(),
  model: z.string().nullable(),
  /** Sentences that got a Turkish, in the order asked; one the model left out is missing. */
  sentences: z.array(
    z.object({
      i: z.number().int(),
      tr: z.string().min(1).max(MAX_ANALYSIS_TR_CHARS),
      parts: sentencePartsSchema.nullable(),
    }),
  ),
  usage: usageInfo.nullable(),
});
export type AnalysisResponse = z.infer<typeof analysisResponse>;
