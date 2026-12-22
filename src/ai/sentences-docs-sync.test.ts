// docs/ai-sentences.md must contain the exact prompt and schema that ai-sentences sends.
import doc from '../../docs/ai-sentences.md?raw';
import { describe, expect, it } from 'vitest';
import { SENTENCES_PROMPT_VERSION } from '../../supabase/functions/_shared/analysis-contract';
import {
  SENTENCES_RESPONSE_SCHEMA,
  SENTENCES_SYSTEM_PROMPT,
} from '../../supabase/functions/_shared/analysis-prompt';

describe('docs/ai-sentences.md', () => {
  it('documents the current prompt version, prompt and schema verbatim', () => {
    expect(doc).toContain(`\`${SENTENCES_PROMPT_VERSION}\``);
    expect(doc).toContain(SENTENCES_SYSTEM_PROMPT);
    const json = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as unknown);
    expect(json).toContainEqual(SENTENCES_RESPONSE_SCHEMA);
  });
});
