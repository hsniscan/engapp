/**
 * Sentence parts of the library and of the shared example sentences (decision 0095), run by
 * .github/workflows/sentence-parts.yml. Logic and tests: scripts/lib/parts-jobs.ts; golden set:
 * scripts/lib/parts-golden.ts; prompt: supabase/functions/_shared/analysis-prompt.ts.
 *
 *   node scripts/sentence-parts.ts count                  what is missing and what it would cost
 *   node scripts/sentence-parts.ts auto                   what the clock starts: the trial (once
 *                                                         per model and prompt), then, only if it
 *                                                         passed, collect + submit
 *   node scripts/sentence-parts.ts trial                  score the models on the golden set, keep
 *                                                         the scores, print 30 library sentences
 *   node scripts/sentence-parts.ts submit [--max 1000] [--dry-run]
 *   node scripts/sentence-parts.ts collect
 *   node scripts/sentence-parts.ts bulk [--hours 5.5] [--poll-minutes 3]
 *                                                         collect + submit until nothing is left
 *
 * --model text | small: the text model (Sonnet) or the small checking model (Haiku), instead of
 * the job's default (model-defaults.ts, CLAUDE_LIBRARY_PARTS_MODEL). By hand only: submit and
 * bulk do not ask for a passed trial.
 *
 * Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY (all but count and dry
 * runs), PARTS_CAP_USD (this job's own cap for the month, default 40), CLAUDE_MONTHLY_CREDIT_USD.
 */
import { parseArgs } from 'node:util';
import { SENTENCES_PROMPT_VERSION } from '../supabase/functions/_shared/analysis-contract.ts';
import { claudeTextModel } from '../supabase/functions/_shared/ai-claude-text.ts';
import { createAnthropic } from '../supabase/functions/_shared/claude-client.ts';
import type { CalledMessage } from '../supabase/functions/_shared/claude-message.ts';
import { checkModel, monthlyCapUsd } from '../supabase/functions/_shared/claude-models.ts';
import { DEFAULT_LIBRARY_PARTS_MODEL } from '../supabase/functions/_shared/model-defaults.ts';
import type { BatchApi, BatchResult } from './lib/batch-api.ts';
import { haveClaudeKey, log, serviceClient } from './lib/claude-env.ts';
import { CappedBudgetStore, ClaudeMonthlyBudgetStore, monthStartIso } from './lib/graded-budget.ts';
import { heartbeat, summary } from './lib/heartbeat.ts';
import {
  afterCrash,
  partsCapUsd,
  resting,
  runAuto,
  runCount,
  runPartsCollect,
  runPartsSubmit,
  runTrial,
  type AskModel,
  type PartsDeps,
  type TrialReport,
} from './lib/parts-jobs.ts';
import { SupabasePartsStore } from './lib/parts-store.ts';

const JOBS = ['count', 'auto', 'trial', 'submit', 'collect', 'bulk'] as const;
const env = (k: string) => process.env[k] || undefined;

function printTrial(t: TrialReport, model: string): void {
  for (const s of t.scores) {
    const line =
      `${s.model}: ${s.passed ? 'PASSED' : 'not passed'}; parts right ${(s.partsRight * 100).toFixed(1)} %, sentences sound ${s.sound}/${s.of}, ` +
      `translations left alone ${(s.trUntouched * 100).toFixed(0)} %, exactly as by hand ${s.exact}/${s.of}, $${s.costUsd}`;
    console.log(`\n== ${line}`);
    summary(`- ${line}`);
    for (const w of s.worst) console.log(`  ${w.agreement}  ${w.en}\n     got  ${w.got}\n     want ${w.want}`);
  }
  console.log(`\n== ${t.samples.length} library sentences (${model})`);
  for (const s of t.samples) console.log(`  ${s.en}\n  ${s.tr}\n     ${s.parts}`);
  console.log('\n== translations without the library’s Turkish');
  for (const s of t.translations) {
    console.log(`  ${s.en}\n     library: ${s.library}`);
    for (const [m, tr] of Object.entries(s.byModel)) console.log(`     ${m}: ${tr}`);
  }
  console.log(`\ntrial cost: $${t.costUsd}`);
  summary(`- trial cost: $${t.costUsd}`);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      max: { type: 'string', default: '1000' },
      model: { type: 'string', default: '' },
      'dry-run': { type: 'boolean', default: false },
      hours: { type: 'string', default: '5.5' },
      'poll-minutes': { type: 'string', default: '3' },
    },
  });
  const job = positionals[0] as (typeof JOBS)[number] | undefined;
  if (!job || !JOBS.includes(job)) {
    console.error(`usage: node scripts/sentence-parts.ts <${JOBS.join('|')}> [options]`);
    process.exitCode = 2;
    return;
  }
  const num = (s: string, name: string, min: number, max: number) => {
    const n = Number(s);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`--${name} must be ${min}..${max}`);
    return n;
  };
  const max = Math.floor(num(values.max, 'max', 1, 5000));
  if (!['', 'text', 'small'].includes(values.model)) throw new Error('--model must be text or small');
  const model =
    values.model === 'small'
      ? checkModel(env)
      : values.model === 'text'
        ? claudeTextModel(env)
        : (env('CLAUDE_LIBRARY_PARTS_MODEL')?.trim() ?? DEFAULT_LIBRARY_PARTS_MODEL);

  const reads = job === 'count' || (job === 'submit' && values['dry-run']);
  const db = serviceClient();
  const store = new SupabasePartsStore(db);
  if (!reads && !haveClaudeKey()) {
    // Said in the health check (ops_parts_health); the clock then asks once a night only.
    if (job === 'auto') await heartbeat(db, 'sentence-parts', 'skipped', { phase: 'no_key', more: false, model }, log);
    return;
  }
  if (job === 'auto' && resting(await store.lastRun(), Date.now(), model)) {
    console.log('Nothing to do: the last run left nothing open (looked at again once a day).');
    return;
  }
  const capUsd = partsCapUsd(env);
  const budgetStore = new CappedBudgetStore(new ClaudeMonthlyBudgetStore(db), {
    capUsd,
    spentUsd: () => store.spentUsd(monthStartIso()),
  });
  const client = reads ? null : createAnthropic(env, { timeoutMs: 600_000 });
  const none = () => Promise.reject(new Error('no Claude key: nothing may be sent'));
  const batches: BatchApi = client
    ? {
        create: (requests) => client.messages.batches.create({ requests }),
        cancel: (id) => client.messages.batches.cancel(id),
        retrieve: (id) => client.messages.batches.retrieve(id),
        results: async (id) => (await client.messages.batches.results(id)) as unknown as AsyncIterable<BatchResult>,
      }
    : { create: none, retrieve: none, results: none };
  const deps: PartsDeps = { store, budget: { store: budgetStore, capUsd: monthlyCapUsd(env) }, batches, model, log };
  const money = async (prefix = 'running cost') => {
    const line = `${prefix}: $${await budgetStore.spentUsd()} spent or held this month by this job, cap $${capUsd}`;
    console.log(line);
    return line;
  };

  const ask: AskModel = async (p) => (await client!.messages.create(p)) as unknown as CalledMessage;
  const trialModels = [...new Set([model, checkModel(env), claudeTextModel(env)])];

  if (job === 'auto') {
    try {
      const r = await runAuto({ ...deps, ask }, { max, trialModels });
      if (r.trial) printTrial(r.trial, model);
      const { trial: _printed, ...rest } = r;
      log('sentence parts run', { model, ...rest });
      if (r.phase === 'gate')
        console.log('::warning::The trial did not pass: nothing is written (see sentence_parts_trials and docs/setup-backend.md, step 22).');
      await heartbeat(
        db,
        'sentence-parts',
        r.status,
        {
          phase: r.phase, more: r.more, model, prompt_version: SENTENCES_PROMPT_VERSION, fails: 0,
          library_missing: r.library_missing, examples_missing: r.examples_missing,
          spent_usd: await budgetStore.spentUsd(), cap_usd: capUsd,
        },
        log,
      );
      summary(`- ${r.phase}: ${r.library_missing} library and ${r.examples_missing} example sentences left`);
    } catch (e) {
      const before = (await store.lastRun().catch(() => null))?.details ?? null;
      await heartbeat(db, 'sentence-parts', 'failed', { ...(before ?? {}), phase: 'error', model, ...afterCrash(before) }, log);
      throw e;
    }
  } else if (job === 'count') {
    const c = await runCount(deps);
    log('sentence parts count (nothing sent)', { model, ...c });
    summary(`- ${c.missing} of ${c.sentences} sentences in ${c.texts} texts have no parts yet, ${c.titlesMissing} titles no Turkish, ${c.examplesMissing} example sentences no parts; about $${c.estimatedUsd} (upper bound $${c.upperBoundUsd})`);
  } else if (job === 'trial') {
    printTrial(await runTrial({ ...deps, ask }, { models: trialModels }), model);
  } else if (job === 'submit') {
    log('sentence parts submit', { model, dry_run: values['dry-run'], ...(await runPartsSubmit(deps, { max, dryRun: values['dry-run'] })) });
  } else if (job === 'collect') {
    log('sentence parts collect', { ...(await runPartsCollect(deps)) });
  } else {
    const deadline = Date.now() + num(values.hours, 'hours', 0.1, 6) * 3_600_000;
    const poll = num(values['poll-minutes'], 'poll-minutes', 0.5, 60) * 60_000;
    for (;;) {
      const c = await runPartsCollect(deps);
      const s = await runPartsSubmit(deps, { max });
      log('sentence parts round', { collected: c, sent: s });
      await money();
      if (c.open === 0 && s.submitted === 0) {
        if (s.stopped === 'budget') console.log('::notice::The cap stopped the run; raise cap_usd or wait for the next month.');
        break;
      }
      if (Date.now() + poll > deadline) {
        console.log('::notice::Time is up: the nightly run collects the open batch and continues.');
        break;
      }
      await new Promise((r) => setTimeout(r, poll));
    }
    const c = await runCount(deps);
    summary(`- ${c.analysed} of ${c.sentences} library sentences have parts, ${c.without} have none, ${c.missing} are left; ${c.examplesMissing} example sentences left`);
  }
  summary(`- ${await money()}`);
}

main().catch((e: unknown) => {
  // Error messages only: the SDK never puts the API key in them.
  console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
