// @vitest-environment node
// The library's sentence-parts job against fakes: no network, no model calls (decision 0095).
import { describe, expect, it } from 'vitest';
import type { CalledMessage } from '../../supabase/functions/_shared/claude-message.ts';
import { SENTENCES_PROMPT_VERSION } from '../../supabase/functions/_shared/analysis-contract.ts';
import { gradedBodySchema } from '../../supabase/functions/_shared/graded-contract.ts';
import { soundParts } from '../../supabase/functions/_shared/sentence-parts.ts';
import { MemoryTextBudgetStore } from '../../supabase/functions/_shared/text-budget.ts';
import type { BatchApi, BatchResult } from './batch-api.ts';
import { PARTS_GOLDEN } from './parts-golden.ts';
import {
  afterCrash,
  goldenAgreement,
  parsePartsCustomId,
  partsCapUsd,
  partsCustomId,
  openOf,
  partsRequests,
  partsRight,
  resting,
  runAuto,
  runCount,
  runPartsCollect,
  runPartsSubmit,
  runTrial,
  TITLE_INDEX,
  TRIAL_GATE,
  trialPasses,
  type TrialRow,
  type PartsBatch,
  type AskModel,
  type PartsDeps,
  type PartsExampleResult,
  type PartsText,
} from './parts-jobs.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sentence = (n: number) => ({ en: `The boat ${n} came.`, tr: `Tekne ${n} geldi.`, audio_key: null, p: 0 });
const text = (id: number, n: number): PartsText => ({
  id: ID(id), title: `T${id}`, title_tr: null, level: 'A1', checks: { checker: { ok: true } },
  sentences: Array.from({ length: n }, (_, i) => sentence(i)),
});

type Words = { role: string; en: string[]; tr: string[] }[];
const right = (en: string, tr: string): Words => [
  { role: 's', en: [en.replace(/ came\.$/, '')], tr: [tr.replace(/ geldi\.$/, '')] },
  { role: 'v', en: ['came'], tr: ['geldi'] },
];

function world(
  texts: PartsText[],
  answer: (i: number, en: string, tr: string, again: boolean) => Words | null,
  examples: PartsExampleResult[] = [],
) {
  const trials: TrialRow[] = [];
  const batches = new Map<string, { custom_id: string; user: string }[]>();
  const rows: (PartsBatch & { open: boolean; cost: number | null; reserved_usd: number })[] = [];
  let ended = true;
  const failWith = new Set<string>();
  const canceled: string[] = [];
  const budget = new MemoryTextBudgetStore();
  const respond = (user: string): CalledMessage => {
    const again = user.includes('did not match');
    const sentences = [...user.matchAll(/^(\d+)\nEN: (.+)(?:\nTR: (.+))?$/gm)].flatMap((m) => {
      const parts = answer(Number(m[1]), m[2]!, m[3] ?? 'Çeviri.', again);
      return parts ? [{ i: Number(m[1]), tr: m[3] ? '' : 'Çeviri.', parts }] : [];
    });
    return {
      stop_reason: 'end_turn', model: 'claude-sonnet-5-5', usage: { input_tokens: 2000, output_tokens: 1000 },
      content: [{ type: 'text', text: JSON.stringify({ sentences }) }],
    };
  };
  const api: BatchApi = {
    create: async (requests) => {
      const id = `b${batches.size + 1}`;
      batches.set(id, requests.map((r) => ({ custom_id: r.custom_id, user: String(r.params.messages[0]!.content) })));
      return { id };
    },
    cancel: async (id) => void canceled.push(id),
    retrieve: async (id) => ({ id, processing_status: ended ? 'ended' : 'in_progress' }),
    results: async (id) =>
      (async function* () {
        for (const r of batches.get(id)!)
          yield {
            custom_id: r.custom_id,
            result: failWith.size ? { type: [...failWith][0] } : { type: 'succeeded', message: respond(r.user) },
          } as unknown as BatchResult;
      })(),
  };
  const deps: PartsDeps = {
    model: 'claude-sonnet-5-5',
    budget: { store: budget, capUsd: 80 },
    batches: api,
    log: () => {},
    store: {
      approvedTexts: async () => structuredClone(texts),
      saveParts: async (id, patch) => {
        Object.assign(texts.find((t) => t.id === id)!, patch);
      },
      insertBatch: async (r) => void rows.push({ ...r, open: true, cost: null }),
      openBatches: async () => rows.filter((r) => r.open),
      exampleTargets: async (limit) => {
        const open = examples.filter((e) => !e.parts && e.tries < 2);
        return { total: open.length, rows: open.slice(0, limit).map(({ id, en, tr, tries }) => ({ id, en, tr, tries })) };
      },
      saveExampleParts: async (rs) => {
        for (const r of rs) Object.assign(examples.find((e) => e.id === r.id)!, { parts: r.parts, tries: r.tries });
      },
      lastTrial: async (model) => trials.filter((t) => t.model === model).at(-1) ?? null,
      saveTrial: async (t) => void trials.push(t),
      closeBatch: async (id, cost) => void Object.assign(rows.find((r) => r.id === id)!, { open: false, cost }),
    },
  };
  return { deps, failWith, canceled, trials, batches, rows, budget, respond, setEnded: (v: boolean) => (ended = v) };
}

describe('requests', () => {
  it('custom_id carries the sentences and stays within the API’s 64 characters', () => {
    const idx = [100, 101, 105, 147];
    const id = partsCustomId(ID(7), 1, idx);
    expect(id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(parsePartsCustomId(id)).toEqual({ textId: ID(7), indexes: idx, title: false, tries: 1 });
    expect(partsCustomId(ID(7), 1, [112, 159], true).length).toBeLessThanOrEqual(64);
    expect(parsePartsCustomId(partsCustomId(ID(7), 0, [], true))).toEqual({ textId: ID(7), indexes: [], title: true, tries: 0 });
    expect(parsePartsCustomId('gw_123')).toBeNull();
  });
  it('asks twelve at a time, only what has no parts key, second tries apart', () => {
    const t = text(1, 30);
    t.sentences[0]!.parts = null;
    t.checks = { parts: { version: SENTENCES_PROMPT_VERSION, tries: { 3: 1 } } };
    const reqs = partsRequests([t]);
    expect(reqs.map((r) => [r.again, r.sentences.length])).toEqual([[false, 12], [false, 12], [false, 5], [true, 1]]);
    expect(reqs[0]!.sentences[0]).toEqual({ i: TITLE_INDEX, en: 'T1' });
    expect(reqs.flatMap((r) => r.sentences.map((s) => s.i)).sort((a, b) => a - b)).toEqual([
      ...Array.from({ length: 29 }, (_, i) => i + 1),
      TITLE_INDEX,
    ]);
  });
});

describe('submit and collect', () => {
  it('fills the library, settles the real cost and has nothing left to do', async () => {
    const texts = [text(1, 14), text(2, 3)];
    const w = world(texts, (_i, en, tr) => right(en, tr));
    expect(await runCount(w.deps)).toMatchObject({ texts: 2, sentences: 17, missing: 17, titlesMissing: 2, requests: 3 });
    const s = await runPartsSubmit(w.deps, { max: 100 });
    expect(s).toMatchObject({ submitted: 3, sentences: 19, stopped: 'done' });
    expect(w.budget.reserved).toBe(s.reservedUsd);
    expect(s.estimatedUsd).toBeLessThan(s.reservedUsd);
    // While the batch runs nothing is sent twice.
    expect((await runPartsSubmit(w.deps, { max: 100 })).stopped).toBe('open_batch');
    w.setEnded(false);
    expect(await runPartsCollect(w.deps)).toMatchObject({ open: 1, analysed: 0 });
    w.setEnded(true);
    const c = await runPartsCollect(w.deps);
    expect(c).toMatchObject({ analysed: 17, without: 0, again: 0 });
    expect(w.budget.reserved).toBe(0);
    expect(w.budget.spent).toBe(c.costUsd);
    expect(w.rows[0]).toMatchObject({ open: false, cost: c.costUsd });
    expect(texts[0]!.sentences[13]).toMatchObject({ audio_key: null, p: 0, parts: [{ r: 's' }, { r: 'v' }] });
    expect(texts.map((t) => t.title_tr)).toEqual(['Çeviri.', 'Çeviri.']);
    expect(texts[0]!.checks).toMatchObject({ checker: { ok: true }, parts: { tries: {} } });
    expect((await runPartsSubmit(w.deps, { max: 100 })).stopped).toBe('empty');
    // What the app reads.
    expect(gradedBodySchema.safeParse({ ...texts[0], glosses: [], status: 'approved' }).success).toBe(true);
  });

  it('a sentence that does not hold is asked once more, then kept without parts', async () => {
    const texts = [text(1, 3)];
    const w = world(texts, (i, en, tr, again) => (i === 1 ? null : i === 2 && !again ? [{ role: 'v', en: ['went'], tr: [] }] : right(en, tr)));
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ analysed: 1, again: 2 });
    expect('parts' in texts[0]!.sentences[1]!).toBe(false);
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ analysed: 1, without: 1, again: 0 });
    expect(texts[0]!.sentences.map((s) => (s.parts ? 'yes' : s.parts))).toEqual(['yes', null, 'yes']);
    expect((await runPartsSubmit(w.deps, { max: 9 })).stopped).toBe('empty');
  });

  it('sends less, or nothing, when the budget does not cover it; a dry run sends nothing', async () => {
    const w = world([text(1, 48)], (_i, en, tr) => right(en, tr));
    const dry = await runPartsSubmit(w.deps, { max: 9, dryRun: true });
    expect(dry.submitted).toBe(5);
    expect(w.batches.size).toBe(0);
    w.deps.budget.capUsd = dry.reservedUsd / 2 + 0.001;
    expect(await runPartsSubmit(w.deps, { max: 9 })).toMatchObject({ submitted: 2, stopped: 'budget' });
    w.rows[0]!.open = false;
    w.deps.budget.capUsd = 0.0001;
    expect(await runPartsSubmit(w.deps, { max: 9 })).toMatchObject({ submitted: 0, stopped: 'budget' });
    expect(partsCapUsd(() => undefined)).toBe(40);
    expect(partsCapUsd(() => '12.5')).toBe(12.5);
  });
});

describe('golden set and trial', () => {
  it('holds by its own rules: forty-nine different sentences', () => {
    for (const g of PARTS_GOLDEN) expect(soundParts(g.en, g.tr, g.words), g.en).not.toBeNull();
    expect(new Set(PARTS_GOLDEN.map((g) => g.en)).size).toBe(49);
  });
  it('scores agreement by letters', () => {
    const g = PARTS_GOLDEN[0]!;
    expect(goldenAgreement(g, soundParts(g.en, g.tr, g.words))).toBe(1);
    expect(goldenAgreement(g, null)).toBe(0);
    const swapped = soundParts(g.en, g.tr, g.words.map((w) => (w.role === 's' ? { ...w, role: 'o' } : w)));
    expect(goldenAgreement(g, swapped)).toBeGreaterThan(0.2);
    expect(goldenAgreement(g, swapped)).toBeLessThan(0.8);
  });
  it('compares the models, prints thirty sentences, books its cost and writes nothing', async () => {
    const texts = [text(1, 40), { ...text(2, 40), level: 'B1' }, { ...text(3, 40), level: 'C1' }];
    const before = structuredClone(texts);
    const w = world(texts, (_i, en, tr) => PARTS_GOLDEN.find((g) => g.en === en)?.words ?? right(en, tr));
    const t = await runTrial(
      { ...w.deps, ask: async (p) => (p.model === 'weak' ? { ...w.respond(''), usage: null } : w.respond(String(p.messages[0]!.content))) },
      { models: ['weak', 'claude-sonnet-5-5'] },
    );
    expect(t.scores.map((s) => [s.model, s.sound, s.exact, s.agreement])).toEqual([['weak', 0, 0, 0], ['claude-sonnet-5-5', 49, 49, 1]]);
    expect(t.samples).toHaveLength(30);
    expect(t.translations).toHaveLength(20);
    expect(t.costUsd).toBeGreaterThan(0);
    expect(w.budget.spent).toBeCloseTo(t.costUsd, 5);
    expect(texts).toEqual(before);
  });
});

describe('the gate', () => {
  it('passes only when every threshold is met', () => {
    const good = { of: 40, sound: 38, partsRight: 0.85, trUntouched: 0.95 };
    expect(TRIAL_GATE).toEqual({ partsRight: 0.85, sound: 0.95, trUntouched: 0.95 });
    expect(trialPasses(good)).toBe(true);
    for (const bad of [{ sound: 37 }, { partsRight: 0.8499 }, { trUntouched: 0.94 }, { of: 0, sound: 0 }])
      expect(trialPasses({ ...good, ...bad })).toBe(false);
  });
  it('a part is right with its role and place in both languages; a part too many costs', () => {
    const g = PARTS_GOLDEN.find((x) => x.en.startsWith('Maria bought'))!;
    const parts = soundParts(g.en, g.tr, g.words)!;
    expect(partsRight(g, parts)).toEqual({ right: 4, of: 4 });
    expect(partsRight(g, null)).toEqual({ right: 0, of: 4 });
    const swapped = parts.map((p) => (p.r === 'z' ? { ...p, r: 'y' as const } : p));
    expect(partsRight(g, swapped)).toEqual({ right: 3, of: 4 });
    expect(partsRight(g, [...parts, parts[0]!])).toEqual({ right: 4, of: 5 });
    const noTurkish = parts.map((p) => (p.r === 'o' ? { ...p, tr: [] } : p));
    expect(partsRight(g, noTurkish).right).toBe(3);
  });
});

describe('auto: what the clock starts', () => {
  const golden = (en: string) => PARTS_GOLDEN.find((g) => g.en === en)?.words;
  const example = (n: number): PartsExampleResult => ({ id: ID(500 + n), en: `The boat ${n} came.`, tr: `Tekne ${n} geldi.`, tries: 0, parts: null });
  const setup = (goodModel: boolean, examples: PartsExampleResult[] = []) => {
    const texts = [text(1, 14)];
    const w = world(texts, (_i, en, tr) => golden(en) ?? right(en, tr), examples);
    let asked = 0;
    const ask: AskModel = async (p) => {
      asked++;
      const user = String(p.messages[0]!.content);
      return goodModel || p.model !== w.deps.model ? w.respond(user) : { ...w.respond(''), usage: null };
    };
    return { ...w, texts, examples, run: () => runAuto({ ...w.deps, ask }, { max: 100, trialModels: ['small'] }), asked: () => asked };
  };

  it('tries the models once, then does the library, then the examples, then rests', async () => {
    const w = setup(true, Array.from({ length: 13 }, (_, n) => example(n)));
    const first = await w.run();
    expect(first).toMatchObject({ phase: 'library', status: 'ok', more: true, sent: { submitted: 2 }, examples_missing: 13 });
    expect(w.trials.map((t) => [t.model, t.passed])).toEqual([[w.deps.model, true], ['small', true]]);
    expect(w.trials[0]).toMatchObject({ sentences: 49, sound: 49, parts_right: 1, tr_untouched: 1, exact: 49 });
    const askedOnce = w.asked();

    const second = await w.run();
    expect(second).toMatchObject({ phase: 'examples', more: true, collected: { analysed: 14 }, sent: { submitted: 2, sentences: 13 }, library_missing: 0 });
    expect(w.examples.every((e) => e.parts === null)).toBe(true);
    const third = await w.run();
    expect(third).toMatchObject({ phase: 'done', status: 'ok', more: false, examples_missing: 0 });
    expect(w.examples.every((e) => e.parts?.length === 2)).toBe(true);
    expect(w.asked()).toBe(askedOnce);

    // A later night: only what is new.
    w.texts.push(text(2, 3));
    w.examples.push(example(99));
    expect(await w.run()).toMatchObject({ phase: 'library', sent: { submitted: 1, sentences: 4 } });
  });

  it('a run while the batch is open sends nothing twice', async () => {
    const w = setup(true);
    await w.run();
    w.setEnded(false);
    expect(await w.run()).toMatchObject({ phase: 'library', more: true, sent: { submitted: 0, stopped: 'open_batch' } });
    expect(w.batches.size).toBe(1);
  });

  it('a model that does not pass writes nothing, says so and is not asked again', async () => {
    const w = setup(false, [example(1)]);
    const before = structuredClone(w.texts);
    expect(await w.run()).toMatchObject({ phase: 'gate', status: 'failed', more: false, sent: null, library_missing: 15, examples_missing: 1 });
    // The small model passing does not open the gate for the default one.
    expect(w.trials.map((t) => t.passed)).toEqual([false, true]);
    const n = w.asked();
    expect(await w.run()).toMatchObject({ phase: 'gate', trial: null });
    expect(w.asked()).toBe(n);
    expect(w.batches.size).toBe(0);
    expect(w.texts).toEqual(before);
    expect(w.examples[0]!.parts).toBeNull();
  });

  it('stops for the month when the budget is used up', async () => {
    const w = setup(true);
    await w.run();
    w.rows[0]!.open = false;
    w.deps.budget.capUsd = 0.0001;
    expect(await w.run()).toMatchObject({ phase: 'budget', status: 'partial', more: false });
  });

  it('an example that fails twice stays without parts; a crash is retried twice, then nightly', async () => {
    const ex = [example(1)];
    const w = world([], () => [{ role: 'v', en: ['went'], tr: [] }], ex);
    await runPartsSubmit(w.deps, { max: 9 });
    expect(w.rows[0]!.requests_map).toEqual({ [Object.keys(w.rows[0]!.requests_map!)[0]!]: [ex[0]!.id] });
    expect(await runPartsCollect(w.deps)).toMatchObject({ again: 1 });
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ without: 1 });
    expect(ex[0]).toMatchObject({ parts: null, tries: 2 });
    expect((await runPartsSubmit(w.deps, { max: 9 })).stopped).toBe('empty');
    expect(afterCrash(null)).toEqual({ fails: 1, more: true });
    expect(afterCrash({ fails: 2 })).toEqual({ fails: 3, more: false });
  });
});

describe('when something goes wrong', () => {
  it('a new prompt does everything again; the old parts stay until then', async () => {
    const texts = [text(1, 14)];
    const w = world(texts, (_i, en, tr) => right(en, tr));
    const old = [{ r: 'v' as const, en: [[0, 3]] as [number, number][], tr: [] }];
    texts[0]!.sentences.forEach((s) => (s.parts = old));
    texts[0]!.title_tr = 'Başlık';
    texts[0]!.checks = { parts: { version: 'sentences-v0', tries: { 2: 1 } } };
    expect(await runCount(w.deps)).toMatchObject({ missing: 14, analysed: 0, requests: 2 });
    // Only the first request of the text: the other sentences keep their old parts and stay open.
    await runPartsSubmit(w.deps, { max: 1 });
    await runPartsCollect(w.deps);
    expect(texts[0]!.sentences[13]!.parts).toEqual(old);
    expect(texts[0]!.sentences[0]!.parts).toHaveLength(2);
    expect([...openOf(texts[0]!, SENTENCES_PROMPT_VERSION).open]).toEqual([12, 13]);
    await runPartsSubmit(w.deps, { max: 9 });
    await runPartsCollect(w.deps);
    expect(await runCount(w.deps)).toMatchObject({ missing: 0, analysed: 14 });
    expect((await runPartsSubmit(w.deps, { max: 9 })).stopped).toBe('empty');
  });

  it('a batch that cannot be written down is canceled and gives its reservation back', async () => {
    const w = world([text(1, 3)], (_i, en, tr) => right(en, tr));
    w.deps.store.insertBatch = async () => Promise.reject(new Error('database down'));
    await expect(runPartsSubmit(w.deps, { max: 9 })).rejects.toThrow('database down');
    expect(w.canceled).toEqual(['b1']);
    expect(w.budget.reserved).toBe(0);
  });

  it('a request the API refuses counts as a try; an expired one does not', async () => {
    const texts = [text(1, 2)];
    const w = world(texts, (_i, en, tr) => right(en, tr));
    w.failWith.add('expired');
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ failedRequests: 1, again: 0 });
    w.failWith.clear();
    w.failWith.add('errored');
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ failedRequests: 1, again: 2, costUsd: 0 });
    await runPartsSubmit(w.deps, { max: 9 });
    expect(await runPartsCollect(w.deps)).toMatchObject({ without: 2 });
    expect((await runPartsSubmit(w.deps, { max: 9 })).stopped).toBe('empty');
  });

  it('a run cut short before the batch was closed counts nothing twice', async () => {
    const texts = [text(1, 2)];
    const ex = [{ id: ID(501), en: 'The boat 1 came.', tr: 'Tekne 1 geldi.', tries: 0, parts: null }];
    const w = world(texts, () => [{ role: 'v', en: ['went'], tr: [] }], ex);
    const close = w.deps.store.closeBatch;
    const crashOnce = async () => {
      w.deps.store.closeBatch = async () => Promise.reject(new Error('crash'));
      await expect(runPartsCollect(w.deps)).rejects.toThrow('crash');
      expect(w.budget.spent).toBe(0);
      w.deps.store.closeBatch = close;
    };
    await runPartsSubmit(w.deps, { max: 9 });
    await crashOnce();
    expect(await runPartsCollect(w.deps)).toMatchObject({ again: 0, without: 0 });
    expect(texts[0]!.sentences.every((s) => s.parts === undefined)).toBe(true); // still has its second try
    await runPartsSubmit(w.deps, { max: 9 });
    await runPartsCollect(w.deps);
    expect(texts[0]!.sentences.every((s) => s.parts === null)).toBe(true);
    const spent = w.budget.spent;
    await runPartsSubmit(w.deps, { max: 9 });
    w.deps.store.closeBatch = async () => Promise.reject(new Error('crash'));
    await expect(runPartsCollect(w.deps)).rejects.toThrow('crash');
    w.deps.store.closeBatch = close;
    await runPartsCollect(w.deps);
    expect(ex[0]).toMatchObject({ tries: 1, parts: null });
    expect(w.budget.spent).toBeGreaterThan(spent);
    expect(w.budget.reserved).toBe(0);
  });

  it('a finished job rests for twenty hours, unless something changed', () => {
    const now = Date.UTC(2026, 11, 24, 6);
    const last = (h: number, d: Record<string, unknown> = {}) => ({
      last_run_at: new Date(now - h * 3_600_000).toISOString(),
      details: { phase: 'done', more: false, model: 'm', prompt_version: SENTENCES_PROMPT_VERSION, ...d },
    });
    expect(resting(last(3), now, 'm')).toBe(true);
    expect(resting(last(3, { phase: 'gate' }), now, 'm')).toBe(true);
    expect(resting(last(21), now, 'm')).toBe(false);
    expect(resting(null, now, 'm')).toBe(false);
    for (const d of [{ more: true }, { phase: 'error' }, { phase: 'no_key' }, { prompt_version: 'sentences-v0' }])
      expect(resting(last(3, d), now, 'm')).toBe(false);
    expect(resting(last(3), now, 'another model')).toBe(false);
  });
});
