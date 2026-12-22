// Every edge function is bundled from its own folder: without its deno.json the server cannot
// resolve the packages and the whole deploy stops (ai-sentences, 2026-12-22). `deno check` in CI
// finds the parent folder's deno.json and does not notice.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(process.cwd(), 'supabase/functions');
const functions = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'index.ts')))
  .map((d) => d.name);
type Config = { imports: Record<string, string> };
const imports = (path: string) => (JSON.parse(readFileSync(path, 'utf8')) as Config).imports;

describe('files the deploy needs', () => {
  it('finds the functions', () => expect(functions).toContain('ai-sentences'));

  it.each(functions)('%s has its own deno.json and deno.lock, with the shared versions', (fn) => {
    expect(existsSync(join(root, fn, 'deno.lock'))).toBe(true);
    const shared = imports(join(root, 'deno.json'));
    for (const [name, version] of Object.entries(imports(join(root, fn, 'deno.json'))))
      expect(version).toBe(shared[name]);
  });
});
