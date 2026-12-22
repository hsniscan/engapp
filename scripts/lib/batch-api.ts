// The Message Batches API as the content jobs use it (a fake stands in for it in the tests).
import type Anthropic from '@anthropic-ai/sdk';

export type Log = (msg: string, data?: Record<string, unknown>) => void;

export interface BatchApi {
  create(
    requests: { custom_id: string; params: Anthropic.MessageCreateParamsNonStreaming }[],
  ): Promise<{ id: string }>;
  retrieve(id: string): Promise<{ id: string; processing_status: string }>;
  /** Stops a batch that nobody will collect. */
  cancel?(id: string): Promise<unknown>;
  results(id: string): Promise<AsyncIterable<BatchResult>>;
}

export interface BatchResult {
  custom_id: string;
  result:
    | { type: 'succeeded'; message: Anthropic.Message }
    | { type: 'errored' | 'canceled' | 'expired'; error?: unknown };
}
