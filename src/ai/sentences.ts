// Client of the ai-sentences edge function (decision 0095): sentences in, their Turkish and
// parts out. Validated with the server's own contract; the request is closed, so nothing about
// the user, the text or the card can travel with a sentence.
import {
  analysisRequest,
  analysisResponse,
  type AnalysisRequest,
  type AnalysisResponse,
} from '../../supabase/functions/_shared/analysis-contract';
import { call, type AiClientDeps } from './client';

export type { AnalysisRequest, AnalysisResponse };

export async function analyseSentences(input: AnalysisRequest, deps: AiClientDeps = {}): Promise<AnalysisResponse> {
  const body = analysisRequest.parse(input);
  return call('ai-sentences', body, (x) => analysisResponse.parse(x), { timeoutMs: 130_000, ...deps });
}
