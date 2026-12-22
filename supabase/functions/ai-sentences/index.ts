// POST /functions/v1/ai-sentences — the Turkish and the parts of sentences (decision 0095).
// Contract: _shared/analysis-contract.ts; prompt and design: docs/ai-sentences.md.
import { CARD_FILL_FEATURE, runSentences, sentencesModel } from '../_shared/analysis.ts';
import { createAiFunction, featureDailyLimit } from '../_shared/setup.ts';

const env = (k: string) => Deno.env.get(k);

const cardLimit = featureDailyLimit(env, CARD_FILL_FEATURE);

Deno.serve(
  createAiFunction('ai-sentences', env, (body, deps) => runSentences(body, { ...deps, cardLimit }), {
    model: sentencesModel(env),
  }),
);
