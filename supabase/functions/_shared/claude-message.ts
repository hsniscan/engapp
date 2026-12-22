// The parts of a Claude answer the content jobs read (no SDK import: prompts and tests use it).
import type { TokenUsage } from './claude-models.ts';

/** The parts of a Message (or BetaMessage) the parsers read. */
export interface ModelMessage {
  stop_reason: string | null;
  content: readonly { type: string; text?: string }[];
}

/** A finished model call: the answer, the model that served it and what it used. */
export interface CalledMessage extends ModelMessage {
  model?: string;
  usage?: TokenUsage | null;
}

/** Text of the answer (all text blocks; thinking blocks are skipped). */
export function answerText(message: ModelMessage): string {
  return message.content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
}
