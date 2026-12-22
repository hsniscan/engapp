// The sentence-parts job's database access (service role): graded_texts.sentences and the
// library's batch table with stage 'parts' (migration 20261223000100).
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  PartsBatch,
  PartsExample,
  PartsExampleResult,
  PartsSentence,
  PartsStore,
  PartsText,
  TrialRow,
} from './parts-jobs.ts';

function check<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

/** Rows per read: a text's sentences are up to 100 KB with their parts. */
const PAGE = 100;

export class SupabasePartsStore implements PartsStore {
  readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async approvedTexts(): Promise<PartsText[]> {
    const out: PartsText[] = [];
    for (let from = 0; ; from += PAGE) {
      const page = check(
        await this.db
          .from('graded_texts')
          .select('id, title, title_tr, level, sentences, checks')
          .eq('status', 'approved')
          .order('id')
          .range(from, from + PAGE - 1),
        'graded_texts read',
      ) as PartsText[];
      out.push(...page);
      if (page.length < PAGE) return out;
    }
  }

  /** The new server_seq (trigger) tells every device's next catalogue pull about the row. */
  async saveParts(
    id: string,
    patch: { sentences: PartsSentence[]; title_tr: string | null; checks: Record<string, unknown> },
  ): Promise<void> {
    check(
      await this.db.from('graded_texts').update(patch).eq('id', id).eq('status', 'approved'),
      'graded_texts update',
    );
  }

  async insertBatch(row: Parameters<PartsStore['insertBatch']>[0]): Promise<void> {
    check(await this.db.from('graded_batches').insert({ ...row, stage: 'parts', state: 'submitted' }), 'graded_batches insert');
  }

  async openBatches(): Promise<PartsBatch[]> {
    return check(
      await this.db
        .from('graded_batches')
        .select('id, hold_id, model, prompt_version, requests_map')
        .eq('stage', 'parts')
        .eq('state', 'submitted')
        .order('created_at'),
      'graded_batches read',
    ) as PartsBatch[];
  }

  async closeBatch(id: string, costUsd: number): Promise<void> {
    check(
      await this.db
        .from('graded_batches')
        .update({ state: 'collected', cost_usd: costUsd, requests_map: null, collected_at: new Date().toISOString() })
        .eq('id', id),
      'graded_batches update',
    );
  }

  async exampleTargets(limit: number, version: string): Promise<{ total: number; rows: PartsExample[] }> {
    return check(await this.db.rpc('example_parts_targets', { p_limit: limit, p_version: version }), 'example_parts_targets') as {
      total: number;
      rows: PartsExample[];
    };
  }

  async saveExampleParts(rows: PartsExampleResult[], version: string): Promise<void> {
    // Small steps: every update waits for the lexicon's lock.
    for (let i = 0; i < rows.length; i += 200)
      check(
        await this.db.rpc('example_parts_set', { p_items: rows.slice(i, i + 200), p_version: version }),
        'example_parts_set',
      );
  }

  async lastTrial(model: string, promptVersion: string): Promise<{ passed: boolean } | null> {
    const rows = check(
      await this.db
        .from('sentence_parts_trials')
        .select('passed')
        .eq('model', model)
        .eq('prompt_version', promptVersion)
        .order('id', { ascending: false })
        .limit(1),
      'sentence_parts_trials read',
    ) as { passed: boolean }[];
    return rows[0] ?? null;
  }

  async saveTrial(row: TrialRow): Promise<void> {
    check(await this.db.from('sentence_parts_trials').insert(row), 'sentence_parts_trials insert');
  }

  /** The job's last heartbeat (job_runs). */
  async lastRun(): Promise<{ last_run_at: string; details: Record<string, unknown> } | null> {
    const rows = check(
      await this.db.from('job_runs').select('last_run_at, details').eq('job', 'sentence-parts'),
      'job_runs read',
    ) as { last_run_at: string; details: Record<string, unknown> }[];
    return rows[0] ?? null;
  }

  /**
   * Real cost of collected parts batches, the reservations of open ones and the trials, since
   * `sinceIso`.
   */
  async spentUsd(sinceIso: string): Promise<number> {
    const rows = check(
      await this.db
        .from('graded_batches')
        .select('state, reserved_usd, cost_usd')
        .eq('stage', 'parts')
        .gte('created_at', sinceIso)
        .limit(1000),
      'graded_batches read',
    ) as { state: string; reserved_usd: number | string; cost_usd: number | string | null }[];
    const usd = rows.reduce((n, b) => n + Number(b.state === 'collected' ? (b.cost_usd ?? 0) : b.reserved_usd), 0);
    const trials = check(
      await this.db.from('sentence_parts_trials').select('cost_usd').gte('at', sinceIso).limit(1000),
      'sentence_parts_trials read',
    ) as { cost_usd: number | string }[];
    return Math.round((usd + trials.reduce((n, t) => n + Number(t.cost_usd), 0)) * 1e6) / 1e6;
  }
}
