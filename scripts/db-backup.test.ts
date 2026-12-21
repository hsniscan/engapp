// scripts/db-backup.sh: which old copies a run deletes. The privacy policy promises that no backup
// is older than 56 days, so the nightly run must also clean the kinds it does not write
// (decision 0093). Runs the real script against fake supabase / docker / psql / aws commands.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Kind = 'daily' | 'weekly' | 'pre-migration';
const key = (ageDays: number) =>
  `${new Date(Date.now() - ageDays * 86_400_000).toISOString().slice(0, 19).replace(/:/g, '')}Z.tar.gz.gpg`;

/** Runs a backup over a bucket holding copies of these ages (days); returns the old ones left. */
function run(kind: 'daily' | 'pre-migration', ages: Partial<Record<Kind, number[]>>) {
  const dir = mkdtempSync(join(tmpdir(), 'db-backup-'));
  const bin = join(dir, 'bin');
  const bucket = join(dir, 'bucket');
  mkdirSync(bin);
  const names = new Map<string, number>();
  for (const k of ['daily', 'weekly', 'pre-migration'] as const) {
    mkdirSync(join(bucket, 'backups', k), { recursive: true });
    for (const age of ages[k] ?? []) {
      names.set(`${k}/${key(age)}`, age);
      writeFileSync(join(bucket, 'backups', k, key(age)), '');
    }
  }
  const fake = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}`);
    chmodSync(join(bin, name), 0o755);
  };
  fake('supabase', `while [ $# -gt 0 ]; do [ "$1" = -f ] && out="$2"; shift; done
echo 'CREATE TABLE "public"."review_logs" (); COPY "public"."review_logs"' > "$out"`);
  fake('docker', `for a in "$@"; do case "$a" in *:/out) echo dump > "\${a%:/out}/public-auth.dump" ;; esac; done`);
  fake('psql', 'echo 1');
  fake('gpg', `while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; shift; done; cat > "$out"`);
  fake('aws', `shift 2 # --endpoint-url <url>
case "$1 $2" in
  's3api list-objects-v2')
    prefix=""; query=""
    while [ $# -gt 0 ]; do case "$1" in --prefix) prefix="$2" ;; --query) query="$2" ;; esac; shift; done
    case "$query" in sum*) echo 0; exit 0 ;; esac
    keys=$(cd "${bucket}" && ls -d "$prefix"* 2>/dev/null | tr '\n' '\t'); echo "\${keys:-None}" ;;
  's3 cp') cp "$4" "${bucket}/\${5#s3://b/}" ;;
  's3 rm') rm "${bucket}/\${4#s3://b/}" ;;
  *) echo "unexpected: $*" >&2; exit 9 ;;
esac`);
  writeFileSync(join(dir, 'url'), 'postgresql://fake');
  const res = spawnSync('bash', [join(__dirname, 'db-backup.sh'), kind], {
    env: {
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      DB_URL_FILE: join(dir, 'url'),
      BACKUP_PASSPHRASE: 'x',
      R2_ACCOUNT_ID: 'a',
      R2_BACKUP_BUCKET: 'b',
      R2_BACKUP_ACCESS_KEY_ID: 'k',
      R2_BACKUP_SECRET_ACCESS_KEY: 's',
    },
    encoding: 'utf8',
  });
  expect(res.status, res.stderr).toBe(0);
  const left = (k: Kind) =>
    [...names].filter(([n]) => n.startsWith(`${k}/`) && existsSync(join(bucket, 'backups', n))).map(([, age]) => age);
  const total = (k: Kind) => readdirSync(join(bucket, 'backups', k)).length;
  return { left, total };
}

describe('db-backup.sh retention', () => {
  it('the nightly run deletes pre-migration and weekly copies before they pass 56 days', () => {
    const r = run('daily', { 'pre-migration': [90, 55.5, 54, 3], weekly: [57, 55.5, 49, 42] });
    expect(r.left('pre-migration')).toEqual([54, 3]);
    expect(r.left('weekly')).toEqual([49, 42]);
    expect(r.total('pre-migration')).toBe(2); // the nightly copy itself is not one of them
  });

  it('keeps the intended number of recent copies of each kind', () => {
    const many = Array.from({ length: 12 }, (_, i) => 24 - 2 * i); // oldest first, 24 … 2 days
    const nightly = run('daily', { 'pre-migration': many, daily: Array.from({ length: 16 }, (_, i) => 16 - i) });
    expect(nightly.left('pre-migration')).toEqual(many.slice(-10));
    expect(nightly.total('daily')).toBe(14);
    const migration = run('pre-migration', { 'pre-migration': many, daily: [60, 2, 1] });
    expect(migration.total('pre-migration')).toBe(10);
    expect(migration.left('pre-migration')).toEqual(many.slice(-9));
    expect(migration.left('daily')).toEqual([60, 2, 1]); // daily copies are the nightly run's job
  });
});
