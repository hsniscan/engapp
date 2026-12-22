// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { AiError, type AiProvider, type GenerateJsonRequest } from './ai-provider.ts';
import { createTextAiProvider } from './ai.ts';
import { checkSentences, runSentences, SENTENCES_DEADLINE_MS, sentencesMaxTokens, sentencesModel } from './analysis.ts';
import { analysisRequest, analysisResponse, SENTENCES_PROMPT_VERSION } from './analysis-contract.ts';
import { buildSentencesUserPrompt } from './analysis-prompt.ts';
import { DEFAULT_CLAUDE_TEXT_MODEL } from './model-defaults.ts';
import { DEFAULT_AI_DAILY_LIMIT, featureDailyLimit } from './setup.ts';
import type { AiStore } from './store.ts';
import { MemoryAiStore } from './testing/memory-store.ts';

const BOAT = { i: 3, en: 'A small boat appeared.' };
const SEA = { i: 4, en: 'The sea was calm.' };
const boatParts = [
  { role: 's', en: ['A small boat'], tr: ['Küçük bir tekne'] },
  { role: 'v', en: ['appeared'], tr: ['göründü'] },
];
const seaParts = [
  { role: 's', en: ['The sea'], tr: ['Deniz'] },
  { role: 'v', en: ['was calm'], tr: ['sakindi'] },
];
const good = {
  sentences: [
    { i: 3, tr: 'Küçük bir tekne göründü.', parts: boatParts },
    { i: 4, tr: 'Deniz sakindi.', parts: seaParts },
  ],
};

function scripted(...outputs: unknown[]) {
  const requests: GenerateJsonRequest[] = [];
  let i = 0;
  const provider: AiProvider = {
    name: 'fake',
    generateJson: vi.fn(async (req: GenerateJsonRequest) => {
      requests.push(req);
      const data = outputs[Math.min(i++, outputs.length - 1)];
      if (data instanceof Error) throw data;
      return { data, model: 'fake-model', attempts: 1, usage: null };
    }),
  };
  return { provider, requests };
}
const setup = (dailyLimit = 5) => {
  const store = new MemoryAiStore();
  const log = vi.fn();
  return { store, log, deps: (provider: AiProvider) => ({ userId: 'u1', store, provider: () => provider, dailyLimit, log }) };
};

describe('runSentences', () => {
  it('answers Turkish and the places of the parts, one call and one count', async () => {
    const { deps, store } = setup();
    const { provider } = scripted(good);
    const res = await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, deps(provider));
    expect(analysisResponse.parse(res)).toEqual(res);
    expect(res).toMatchObject({ prompt_version: SENTENCES_PROMPT_VERSION, model: 'fake-model', usage: { used: 1, limit: 5 } });
    const sea = res.sentences[1]!;
    expect(sea.tr).toBe('Deniz sakindi.');
    expect(SEA.en.slice(...sea.parts![1]!.en[0]!)).toBe('was calm');
    expect(sea.tr.slice(...sea.parts![1]!.tr[0]!)).toBe('sakindi');
    expect(provider.generateJson).toHaveBeenCalledTimes(1);
    expect(store.usage.get('u1')).toBe(1);
  });

  it('asks once more for the sentences whose parts do not hold, keeping their Turkish', async () => {
    const { deps, store } = setup();
    const bad = { sentences: [good.sentences[0], { i: 4, tr: 'Deniz sakindi.', parts: [{ role: 'v', en: ['is calm'], tr: [] }] }] };
    const { provider, requests } = scripted(bad, { sentences: [{ i: 4, tr: 'Başka bir çeviri.', parts: seaParts }] });
    const res = await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, deps(provider));
    expect(requests).toHaveLength(2);
    expect(requests[1]!.user).toContain('TR: Deniz sakindi.');
    expect(requests[1]!.user).not.toContain(BOAT.en);
    expect(res.sentences.map((s) => [s.tr, s.parts?.length])).toEqual([
      ['Küçük bir tekne göründü.', 2],
      ['Deniz sakindi.', 2],
    ]);
    expect(store.usage.get('u1')).toBe(1);
  });

  it('parts that fail twice: translated, parts null', async () => {
    const { deps } = setup();
    const { provider } = scripted({ sentences: [{ i: 4, tr: 'Deniz sakindi.', parts: [{ role: 'x', en: ['The'], tr: [] }] }] });
    const res = await runSentences({ kind: 'card', sentences: [SEA] }, deps(provider));
    expect(res.sentences).toEqual([{ i: 4, tr: 'Deniz sakindi.', parts: null }]);
    expect(provider.generateJson).toHaveBeenCalledTimes(2);
  });

  it('a second try that fails leaves the first answer; a first one gives the count back', async () => {
    const a = setup();
    const half = scripted({ sentences: [good.sentences[0]] }, new AiError('ai_failed', 'down'));
    const res = await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, a.deps(half.provider));
    expect(res.sentences.map((s) => s.i)).toEqual([3]);

    const b = setup();
    b.store.refundAi = vi.fn(async () => {});
    await expect(
      runSentences({ kind: 'text', sentences: [SEA] }, b.deps(scripted(new AiError('quota_exceeded', 'busy', 30)).provider)),
    ).rejects.toMatchObject({ code: 'quota_exceeded', retryAfterS: 30 });
    await expect(
      runSentences({ kind: 'text', sentences: [SEA] }, b.deps(scripted({ sentences: [] }).provider)),
    ).rejects.toMatchObject({ code: 'ai_failed' });
    expect(b.store.refundAi).toHaveBeenCalledTimes(2);
  });

  it('stays within its deadline: no second try when time is short, no endless wait', async () => {
    const { deps, log } = setup();
    const half = scripted({ sentences: [good.sentences[0]] });
    let t = 0;
    const slow: AiProvider = { name: 'slow', generateJson: async (r) => ((t += SENTENCES_DEADLINE_MS - 30_000), half.provider.generateJson(r)) };
    const res = await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, { ...deps(slow), now: () => t });
    expect(res.sentences.map((s) => s.i)).toEqual([3]);
    expect(half.requests).toHaveLength(1);
    expect(log).toHaveBeenCalledWith('ai-sentences second try skipped', { left_ms: 30_000 });

    vi.useFakeTimers();
    try {
      const b = setup();
      b.store.refundAi = vi.fn(async () => {});
      const never: AiProvider = { name: 'never', generateJson: () => new Promise(() => {}) };
      const answer = runSentences({ kind: 'text', sentences: [SEA] }, b.deps(never)).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(SENTENCES_DEADLINE_MS);
      expect(await answer).toMatchObject({ code: 'ai_failed' });
      expect(b.store.refundAi).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a title has no parts and is not asked again', async () => {
    const { deps } = setup();
    const { provider } = scripted({ sentences: [{ i: 0, tr: 'Eski Fener', parts: [] }] });
    const res = await runSentences({ kind: 'text', sentences: [{ i: 0, en: 'The Old Lighthouse' }] }, deps(provider));
    expect(res.sentences).toEqual([{ i: 0, tr: 'Eski Fener', parts: null }]);
    expect(provider.generateJson).toHaveBeenCalledTimes(1);
  });

  it('refuses at the daily limit before the model is asked', async () => {
    const { deps } = setup(1);
    const { provider } = scripted(good);
    await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, deps(provider));
    await expect(runSentences({ kind: 'text', sentences: [BOAT] }, deps(provider))).rejects.toMatchObject({ code: 'daily_limit' });
    expect(provider.generateJson).toHaveBeenCalledTimes(1);
  });
});

describe('the card fill has a count of its own', () => {
  it('a full fill does not use up the reader’s day, and the reader’s does not stop the fill', async () => {
    const { deps, store: memory } = setup(1);
    const store: AiStore & MemoryAiStore = memory;
    const own = new Map<string, number>();
    store.consumeOwn = async (user, feature, limit, together) => {
      expect(together).toEqual({ with: 'ai-sentences', sum: limit + 40 });
      const used = (own.get(`${user}|${feature}`) ?? 0) + 1;
      if (used > limit) return { allowed: false, used: limit, limit };
      own.set(`${user}|${feature}`, used);
      return { allowed: true, used, limit };
    };
    store.refundOwn = vi.fn(async () => {});
    const d = (p: AiProvider) => ({ ...deps(p), cardLimit: 3 });
    const { provider } = scripted(good);
    for (let i = 0; i < 3; i++)
      expect((await runSentences({ kind: 'card', sentences: [BOAT, SEA] }, d(provider))).usage).toEqual({ used: i + 1, limit: 3 });
    await expect(runSentences({ kind: 'card', sentences: [SEA] }, d(provider))).rejects.toMatchObject({ code: 'daily_limit' });
    expect(store.usage.get('u1') ?? 0).toBe(0);
    await runSentences({ kind: 'text', sentences: [BOAT, SEA] }, d(provider));
    expect(store.usage.get('u1')).toBe(1);
    own.clear();
    await expect(runSentences({ kind: 'card', sentences: [SEA] }, d(scripted({ sentences: [] }).provider))).rejects.toMatchObject({ code: 'ai_failed' });
    expect(store.refundOwn).toHaveBeenCalledWith('u1', 'ai-sentences-cards');
  });
  it('all the owner’s card sentences fit in one day', () => {
    expect(featureDailyLimit(() => undefined, 'ai-sentences-cards') * 12).toBeGreaterThan(2572 * 1.3);
  });
});

describe('privacy', () => {
  it('the request is closed: nothing about the user, the text or the card fits in', async () => {
    const { deps, store } = setup();
    const { provider } = scripted(good);
    const ok = { kind: 'text', sentences: [SEA] };
    expect(analysisRequest.safeParse(ok).success).toBe(true);
    for (const body of [
      { ...ok, user_id: 'u2' },
      { ...ok, title: 'My diary' },
      { kind: 'text', sentences: [{ ...SEA, sense_id: 's1' }] },
      { kind: 'text', sentences: [SEA, SEA] },
      { kind: 'text', sentences: [] },
      { kind: 'text', sentences: Array.from({ length: 13 }, (_, i) => ({ i, en: 'Hello there.' })) },
      { kind: 'text', sentences: Array.from({ length: 3 }, (_, i) => ({ i, en: 'x'.repeat(900) })) },
      { kind: 'text', sentences: [{ i: 1, en: '***' }] },
    ])
      await expect(runSentences(body, deps(provider))).rejects.toMatchObject({ code: 'invalid_input' });
    expect(provider.generateJson).not.toHaveBeenCalled();
    expect(store.usage.size).toBe(0);
  });

  it('the model sees only the sentences; the log only counts; nothing is stored', async () => {
    const { deps, log, store } = setup();
    const put = vi.spyOn(store, 'putChunkCache');
    const upsert = vi.spyOn(store, 'upsertLexicon');
    const { provider, requests } = scripted(good);
    await runSentences({ kind: 'text', sentences: [BOAT, { ...SEA, tr: 'Deniz sakindi.' }] }, deps(provider));
    expect(requests[0]!.user).toBe('KIND: text\n\n3\nEN: A small boat appeared.\n\n4\nEN: The sea was calm.\nTR: Deniz sakindi.');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/boat|Deniz|tekne/);
    expect(put).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('checkSentences', () => {
  it('keeps a given Turkish, skips unknown numbers and survives malformed rows', () => {
    const r = checkSentences(
      { sentences: [null, { i: 99, tr: 'x', parts: [] }, { i: 4, tr: 'Denizler durgundu.', parts: seaParts }, { i: 3, tr: ' ', parts: [] }] },
      [BOAT, { ...SEA, tr: 'Deniz sakindi.' }],
    );
    expect([...r.keys()]).toEqual([4]);
    expect(r.get(4)).toMatchObject({ tr: 'Deniz sakindi.', sound: true });
    expect(checkSentences('nope', [SEA]).size).toBe(0);
  });
});

describe('model, limits and prompt', () => {
  it('has its own model from the environment, passed to the Claude provider', async () => {
    expect(sentencesModel(() => undefined)).toBe(DEFAULT_CLAUDE_TEXT_MODEL);
    expect(sentencesModel((k) => (k === 'CLAUDE_TEXT_MODEL' ? 'text-model' : undefined))).toBe('text-model');
    expect(sentencesModel((k) => (k === 'CLAUDE_SENTENCES_MODEL' ? 'other-model' : 'text-model'))).toBe('other-model');
    const bodies: { model: string }[] = [];
    const provider = createTextAiProvider((k) => (k === 'ANTHROPIC_API_KEY' ? 'test-key' : undefined), {
      unbudgeted: true,
      model: 'other-model',
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)) as { model: string });
        return new Response('{}', { status: 400, headers: { 'content-type': 'application/json' } });
      },
    });
    await expect(provider.generateJson({ system: 's', user: 'u', schema: { type: 'object' } })).rejects.toThrow();
    expect(bodies[0]!.model).toBe('other-model');
  });
  it('allows about ten texts a day next to the other features', () => {
    expect(featureDailyLimit(() => undefined, 'ai-sentences')).toBe(100);
    expect(DEFAULT_AI_DAILY_LIMIT).toBeGreaterThanOrEqual(featureDailyLimit(() => undefined, 'ai-sentences') + 60);
  });
  it('says so on the second try and bounds the answer', () => {
    expect(buildSentencesUserPrompt({ kind: 'card', sentences: [SEA], again: true })).toContain('did not match');
    expect(sentencesMaxTokens([SEA])).toBeLessThan(1000);
    expect(sentencesMaxTokens(Array.from({ length: 12 }, () => ({ en: 'x'.repeat(166) })))).toBeLessThanOrEqual(8192);
  });
});
