// Shared wiring of the content jobs: logging, the key check and the service-role client.
// Secrets come from the environment only and are never printed; logs are JSON lines on stdout.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Log } from './batch-api.ts';

const env = (k: string): string | undefined => process.env[k] || undefined;

export const log: Log = (msg, data = {}) => {
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...data }));
};

/**
 * Without ANTHROPIC_API_KEY the jobs are skipped cleanly (exit 0), so the nightly workflow does
 * not fail before the owner adds the key. Returns false when the job should not run.
 */
export function haveClaudeKey(): boolean {
  if (env('ANTHROPIC_API_KEY')) return true;
  console.log(
    '::notice::ANTHROPIC_API_KEY is not set: job skipped (docs/setup-backend.md)',
  );
  return false;
}

function need(key: string): string {
  const v = env(key);
  if (!v) throw new Error(`${key} is not set`);
  return v;
}

export function serviceClient(): SupabaseClient {
  return createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
