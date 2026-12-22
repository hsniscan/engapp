// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  callCostUsd,
  checkModel,
  monthlyCapUsd,
  reserveUsd,
  tokenBound,
  DEFAULT_CHECK_MODEL,
} from './claude-models.ts';

describe('models and prices', () => {
  it('reads the checking model from the environment only', () => {
    expect(checkModel(() => undefined)).toBe(DEFAULT_CHECK_MODEL);
    expect(checkModel((k) => (k === 'CLAUDE_CHECK_MODEL' ? ' y ' : undefined))).toBe('y');
  });

  it('prices usage with caching, batches and fallbacks', () => {
    expect(callCostUsd('claude-opus-5-5', { input_tokens: 1000, output_tokens: 2000 })).toBe(0.044);
    expect(
      callCostUsd('claude-opus-5-5', {
        input_tokens: 100,
        output_tokens: 1000,
        cache_read_input_tokens: 5000,
        cache_creation_input_tokens: 0,
      }),
    ).toBe(0.0214);
    expect(
      callCostUsd('claude-opus-5-5', {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 5000,
        cache_creation: { ephemeral_1h_input_tokens: 5000, ephemeral_5m_input_tokens: 0 },
      }),
    ).toBe(0.04);
    expect(
      callCostUsd('claude-opus-5-5', { input_tokens: 1000, output_tokens: 2000 }, { batch: true }),
    ).toBe(0.022);
    expect(
      callCostUsd('claude-opus-5-5', {
        input_tokens: 2000,
        output_tokens: 3000,
        iterations: [
          { type: 'message', model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 1000 },
          {
            type: 'fallback_message',
            model: 'claude-opus-4-8',
            input_tokens: 1000,
            output_tokens: 2000,
          },
        ],
      }),
    ).toBe(0.024 + 0.055);
    expect(callCostUsd('claude-opus-5-5', null)).toBe(0);
  });

  it('the reservation is never below the real cost of a call within its limits', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('claude-opus-5-5', 'claude-haiku-5-5', 'unknown-model'),
        fc.integer({ min: 0, max: 20000 }),
        fc.integer({ min: 0, max: 16000 }),
        fc.integer({ min: 0, max: 20000 }),
        fc.boolean(),
        (model, input, output, cacheSplit, batch) => {
          const cached = Math.min(cacheSplit, input);
          const usage = {
            input_tokens: input - cached,
            output_tokens: output,
            cache_creation_input_tokens: cached,
            cache_creation: { ephemeral_1h_input_tokens: cached },
          };
          const cost = callCostUsd(model, usage, { batch });
          expect(
            reserveUsd(model, { inputTokens: input, maxTokens: 16000, batch }),
          ).toBeGreaterThanOrEqual(cost);
        },
      ),
    );
  });

  it('caps the budget at 80 % of the monthly credit', () => {
    expect(monthlyCapUsd(() => undefined)).toBe(80);
    expect(monthlyCapUsd((k) => (k === 'CLAUDE_MONTHLY_CREDIT_USD' ? '200' : undefined))).toBe(160);
    expect(monthlyCapUsd(() => 'abc')).toBe(80);
    expect(tokenBound('x'.repeat(300))).toBe(164);
  });
});
