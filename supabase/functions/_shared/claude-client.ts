// The Claude client of the Node content jobs (word bank, graded library, bulk sentences): the
// official SDK. The API key comes only from the
// environment (ANTHROPIC_API_KEY, a GitHub secret) and is never logged.

import Anthropic from '@anthropic-ai/sdk';

type Env = (key: string) => string | undefined;

export function createAnthropic(env: Env, opts: { timeoutMs?: number } = {}): Anthropic {
  const apiKey = env('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  return new Anthropic({ apiKey, timeout: opts.timeoutMs ?? 120_000, maxRetries: 2 });
}
