import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { makeCard, makeSense } from '../test/factories';
import { PULL_BACKFILL_KEY } from './backfill';
import { EngDb, STAGE_RULE_NOTICE_KEY } from './db';

/** The current schema version; bump with every new Dexie version. */
const LATEST = 47;

/** A re-pull list after the later upgrades: v29 (reader) adds settings, texts and encounters; v33 (dictation) cards; v34 settings; v47 senses and user_sentences. */
const withLater = (list: readonly string[] | undefined) =>
  list && [...new Set([...list, 'settings', 'texts', 'encounters', 'cards', 'senses', 'user_sentences'])];

describe('Dexie schema', () => {
  it('opens with every table and the indexes the queries rely on', async () => {
    const d = new EngDb('schema-test');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(d.tables.map((t) => t.name).sort()).toEqual(
      ['cards', 'chunk_cache', 'daily_activity', 'error_log', 'import_candidates', 'import_jobs', 'lexicon_cache', 'meta', 'notes', 'outbox', 'practice_logs', 'ref_cache', 'review_logs', 'senses', 'settings', 'sources', 'lexicon_examples', 'content_feedback', 'user_content', 'decks', 'theme_previews', 'level_tests', 'known_terms', 'anki_imports', 'lexicon_pair_notes', 'weekly_reports', 'report_drafts', 'word_bank', 'texts', 'encounters', 'graded_catalog', 'graded_bodies', 'user_sentences'].sort(),
    );
    const idx = (table: string) => d.table(table).schema.indexes.map((i) => i.name);
    expect(idx('decks')).toEqual(expect.arrayContaining(['sort', 'deleted_at']));
    expect(idx('cards')).toEqual(expect.arrayContaining(['[state+due]', 'note_id', 'sense_id']));
    expect(idx('review_logs')).toEqual(expect.arrayContaining(['card_id', 'reviewed_at', 'undo_of']));
    expect(idx('practice_logs')).toEqual(expect.arrayContaining(['card_id', 'practiced_at', 'session_id']));
    expect(d.table('notes').schema.indexes.find((i) => i.name === 'term_norm')?.unique).toBeFalsy();
    expect(idx('known_terms')).toEqual(expect.arrayContaining(['term_norm', 'deleted_at']));
    expect(idx('level_tests')).toEqual(expect.arrayContaining(['taken_at']));
    expect(idx('texts')).toEqual(expect.arrayContaining(['kind', 'updated_at', 'graded_id']));
    expect(idx('encounters')).toEqual(expect.arrayContaining(['note_id', 'day']));
    expect(idx('graded_catalog')).toEqual(expect.arrayContaining(['level', 'topic', 'server_seq']));
    expect(idx('graded_bodies')).toEqual(expect.arrayContaining(['fetched_at']));
    d.close();
    await d.delete();
  });

  it('v2 upgrade fills source_sentence_tr = null on existing senses and candidates', async () => {
    const name = 'upgrade-test';
    const v1 = new Dexie(name);
    v1.version(1).stores({
      senses: 'id, note_id, [note_id+lexicon_sense_id], lexicon_sense_id, deleted_at',
      import_candidates: 'id, job_id',
    });
    const { source_sentence_tr: _, ...old } = makeSense({ id: 's1', note_id: 'n1', source_sentence: 'I went to the bank.' });
    await v1.table('senses').add(old);
    await v1.table('import_candidates').add({ id: 'c1', job_id: 'j1', source_sentence: 'I went to the bank.' });
    v1.close();

    const d = new EngDb(name);
    await d.open();
    const sense = await d.senses.get('s1');
    expect(sense).toMatchObject({ source_sentence: 'I went to the bank.', source_sentence_tr: null });
    expect(await d.import_candidates.get('c1')).toMatchObject({ source_sentence_tr: null });
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v3 upgrade adds practice_logs and keeps every existing row', async () => {
    const name = 'upgrade-v3-test';
    // A database as v0.1 left it (version 2).
    const old = new Dexie(name);
    old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', review_logs: 'id, card_id, reviewed_at, undo_of', meta: 'key' });
    old.version(2).stores({});
    await old.open();
    await old.table('cards').add({ id: 'c1', note_id: 'n1', state: 2, due: 5 });
    await old.table('review_logs').add({ id: 'l1', card_id: 'c1', reviewed_at: 1, undo_of: null });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBeGreaterThanOrEqual(3);
    expect(await d.cards.get('c1')).toMatchObject({ state: 2, due: 5 });
    expect(await d.review_logs.count()).toBe(1);
    expect(await d.practice_logs.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v4 upgrade fills level_override = null on notes and re-pulls the lexicon cache', async () => {
    const name = 'upgrade-v4-test';
    // A database as v0.2 İP1 left it (version 3).
    const old = new Dexie(name);
    old.version(1).stores({
      notes: 'id, term_norm, lexicon_term_id, updated_at, deleted_at, *tags',
      lexicon_cache: 'id, term_id, lemma_norm, updated_at',
      meta: 'key',
    });
    old.version(2).stores({});
    old.version(3).stores({ practice_logs: 'id, card_id, practiced_at, session_id' });
    await old.open();
    await old.table('notes').add({ id: 'n1', term: 'bank', term_norm: 'bank', tags: [], deleted_at: null });
    await old.table('lexicon_cache').add({ id: 'l1', term_id: 't1', lemma_norm: 'bank', updated_at: 1 });
    await old.table('meta').put({ key: 'lexicon_cursor', value: 1234 });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(await d.notes.get('n1')).toMatchObject({ term: 'bank', level_override: null });
    expect(await d.lexicon_cache.get('l1')).toMatchObject({ lemma_norm: 'bank' });
    expect(await d.meta.get('lexicon_cursor')).toEqual({ key: 'lexicon_cursor', value: 0 });
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v5 adds the example sentence tables and keeps every existing row', async () => {
    const name = 'upgrade-v5-test';
    // A database as İP1 left it (version 3).
    const old = new Dexie(name);
    old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', meta: 'key' });
    old.version(2).stores({});
    old.version(3).stores({ practice_logs: 'id, card_id, practiced_at, session_id' });
    await old.open();
    await old.table('cards').add({ id: 'c1', note_id: 'n1', state: 2, due: 5 });
    await old.table('practice_logs').add({ id: 'p1', card_id: 'c1', practiced_at: 1, session_id: 's' });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.cards.get('c1')).toMatchObject({ state: 2, due: 5 });
    expect(await d.practice_logs.count()).toBe(1);
    expect(await d.lexicon_examples.count()).toBe(0);
    const idx = (table: string) => d.table(table).schema.indexes.map((i) => i.name);
    expect(idx('lexicon_examples')).toEqual(expect.arrayContaining(['sense_id', '[sense_id+level_band]']));
    expect(idx('content_feedback')).toEqual(expect.arrayContaining(['[target_kind+target_id]']));
    expect(idx('user_content')).toEqual(expect.arrayContaining(['replaces_id', 'lexicon_sense_id', 'kind']));
    expect(d.tables.map((t) => t.name)).not.toContain('example_jobs');
    d.close();
    await d.delete();
  });

  it('v6 upgrade adds ref_cache (pair_note_feedback is gone again in v8) and keeps the sync cursor', async () => {
    const name = 'upgrade-v6-test';
    const old = new Dexie(name);
    old.version(3).stores({ notes: 'id, term_norm', error_log: '++id, at', meta: 'key' });
    await old.open();
    await old.table('notes').add({ id: 'n1', term_norm: 'bank', term_type: 'word' });
    await old.table('meta').put({ key: 'sync_cursor', value: 420 });
    await old.table('error_log').add({ at: 1, message: 'x', stack: null, context: 'sync.pull invalid senses/s9' });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.notes.get('n1')).toMatchObject({ term_norm: 'bank' });
    expect(await d.meta.get('sync_cursor')).toEqual({ key: 'sync_cursor', value: 420 });
    expect(await d.ref_cache.count()).toBe(0);
    expect(d.tables.map((t) => t.name)).not.toContain('pair_note_feedback');
    d.close();
    await d.delete();
  });

  it('v6 upgrade pulls again from the start when an older version skipped a note', async () => {
    // An older app could not read an affix note: it logged the row as invalid and moved on.
    const name = 'upgrade-v6-skipped';
    const old = new Dexie(name);
    old.version(3).stores({ notes: 'id, term_norm', error_log: '++id, at', meta: 'key' });
    await old.open();
    await old.table('meta').put({ key: 'sync_cursor', value: 420 });
    await old.table('error_log').add({ at: 1, message: 'invalid term_type', stack: null, context: 'sync.pull invalid notes/n7' });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(await d.meta.get('sync_cursor')).toEqual({ key: 'sync_cursor', value: 0 });
    d.close();
    await d.delete();
  });

  it('fresh install: latest version, no backfill, sources topic index works', async () => {
    const d = new EngDb('fresh-install-test');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(d.tables.map((t) => t.name)).not.toContain('pair_note_feedback');
    expect(await d.meta.count()).toBe(0);
    expect(d.sources.schema.indexes.find((i) => i.name === 'topics')?.multi).toBe(true);
    await d.sources.add({ id: 's1', created_at: 1, topics: ['travel', 'food'] } as never);
    expect((await d.sources.where('topics').equals('food').toArray()).map((x) => x.id)).toEqual(['s1']);
    d.close();
    await d.delete();
  });

  it('upgrades a v3 (v0.1 + İP1) database straight to the latest version with its data', async () => {
    const name = 'upgrade-from-v3';
    const old = new Dexie(name);
    old.version(1).stores({
      notes: 'id, term_norm, lexicon_term_id, updated_at, deleted_at, *tags',
      senses: 'id, note_id, [note_id+lexicon_sense_id], lexicon_sense_id, deleted_at',
      cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at',
      review_logs: 'id, card_id, reviewed_at, undo_of',
      sources: 'id, created_at',
      settings: 'id',
      lexicon_cache: 'id, term_id, lemma_norm, updated_at',
      chunk_cache: 'chunk_hash, created_at',
      import_jobs: 'id, status, created_at',
      import_candidates: 'id, job_id',
      outbox: '++seq, [table+row_id], next_attempt_at',
      daily_activity: 'date',
      error_log: '++id, at',
      meta: 'key',
    });
    old.version(2).stores({});
    old.version(3).stores({ practice_logs: 'id, card_id, practiced_at, session_id' });
    await old.open();
    await old.table('notes').add({ id: 'n1', term: 'desk', term_norm: 'desk', tags: ['iş'], deleted_at: null });
    await old.table('senses').add(makeSense({ id: 'se1', note_id: 'n1', source_id: 'src1' }));
    await old.table('cards').add(makeCard({ id: 'c1', note_id: 'n1' }));
    await old.table('review_logs').add({ id: 'r1', card_id: 'c1', reviewed_at: 5, undo_of: null });
    await old.table('practice_logs').add({ id: 'p1', card_id: 'c1', practiced_at: 6, session_id: 'x' });
    await old.table('sources').add({ id: 'src1', created_at: 1, title: 'Text' });
    await old.table('settings').add({ id: 'settings', timezone: 'Europe/Istanbul' });
    await old.table('outbox').add({ table: 'notes', row_id: 'n1', next_attempt_at: 0 });
    await old.table('meta').bulkAdd([
      { key: 'sync_cursor', value: 42 },
      { key: 'lexicon_cursor', value: 9 },
    ]);
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(d.tables.map((t) => t.name)).not.toContain('pair_note_feedback');
    expect(await d.notes.get('n1')).toMatchObject({ term: 'desk', tags: ['iş'], level_override: null });
    expect(await d.senses.get('se1')).toMatchObject({ source_id: 'src1' });
    expect(await d.cards.count()).toBe(1);
    expect(await d.review_logs.count()).toBe(1);
    expect(await d.practice_logs.count()).toBe(1);
    expect(await d.outbox.count()).toBe(1);
    expect(await d.settings.get('settings')).toMatchObject({ timezone: 'Europe/Istanbul' });
    expect((await d.sources.get('src1'))?.topics).toBeUndefined();
    expect((await d.meta.get('sync_cursor'))?.value).toBe(42);
    expect((await d.meta.get('lexicon_cursor'))?.value).toBe(0);
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(
      expect.arrayContaining(['content_feedback', 'user_content', 'decks', 'level_tests', 'known_terms']),
    );
    // v11: notes, settings and sources once more, for the columns v0.1/İP1 stripped.
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expect.arrayContaining(['notes', 'settings', 'sources']));
    expect(await d.settings.get('settings')).toMatchObject({ level_source: 'default', level_locked: false });
    d.close();
    await d.delete();
  });

  it('v9 upgrade adds the level tables, fills the level fields and re-pulls them once', async () => {
    const name = 'upgrade-v9-test';
    const old = new Dexie(name);
    old.version(1).stores({ notes: 'id, term_norm, lexicon_term_id, updated_at, deleted_at, *tags', settings: 'id', meta: 'key' });
    old.version(4).stores({});
    await old.open();
    await old.table('settings').add({ id: 'settings', level: 'B2', theme: 'dark' });
    await old.table('notes').add({ id: 'n1', term_norm: 'cope', tags: [], level_override: null });
    await old.table('meta').bulkPut([
      { key: 'sync_cursor', value: 1234 },
      { key: 'lexicon_cursor', value: 99 },
    ]);
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.settings.get('settings')).toMatchObject({
      level: 'B2',
      theme: 'dark',
      // B2 was chosen by the user (the default is B1).
      level_source: 'manual',
      level_updated_at: null,
      level_locked: false,
      level_change: null,
    });
    expect(await d.notes.get('n1')).toMatchObject({ term_norm: 'cope' });
    // Built as a one-time sync-cursor reset; now the shared re-pull of the new tables.
    expect((await d.meta.get('sync_cursor'))?.value).toBe(1234);
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(
      expect.arrayContaining(['level_tests', 'known_terms']),
    );
    expect((await d.meta.get('lexicon_cursor'))?.value).toBe(99);
    expect(await d.level_tests.count()).toBe(0);
    expect(await d.known_terms.count()).toBe(0);
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v10 upgrade adds the smart-extraction fields to import candidates and keeps their selection', async () => {
    const name = 'upgrade-v10-test';
    // A database as v0.2 İP2 left it (version 4).
    const old = new Dexie(name);
    old.version(1).stores({ import_candidates: 'id, job_id', meta: 'key' });
    old.version(2).stores({});
    old.version(3).stores({ practice_logs: 'id, card_id, practiced_at, session_id' });
    old.version(4).stores({});
    await old.open();
    await old.table('import_candidates').bulkAdd([
      { id: 'c1', job_id: 'j1', term: 'bank', selected: false, user_status: 'exists' },
      { id: 'c2', job_id: 'j1', term: 'cope', selected: true, user_status: 'new' },
      { id: 'c3', job_id: 'j1', term: 'sway', selected: false, user_status: 'add_sense' },
    ]);
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    const rows = await d.import_candidates.orderBy('id').toArray();
    expect(rows.map((r) => [r.id, r.bucket, r.selected, r.cefr, r.cefr_source, r.from_list])).toEqual([
      ['c1', 'known', false, null, null, false],
      ['c2', 'for_you', true, null, null, false],
      ['c3', 'for_you', false, null, null, false],
    ]);
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v12 adds anki_imports, keeps review logs as they are and re-pulls sources once', async () => {
    const name = 'upgrade-v12-test';
    // A database as v0.2 left it (version 11).
    const old = new Dexie(name);
    old.version(1).stores({ review_logs: 'id, card_id, reviewed_at, undo_of', sources: 'id, created_at', meta: 'key' });
    old.version(11).stores({ sources: 'id, created_at, *topics' });
    await old.open();
    await old.table('review_logs').add({ id: 'l1', card_id: 'c1', reviewed_at: 1, undo_of: null, rating: 3 });
    await old.table('meta').bulkPut([
      { key: 'sync_cursor', value: 77 },
      { key: PULL_BACKFILL_KEY, value: ['decks'] },
    ]);
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.anki_imports.count()).toBe(0);
    // Logs are never rewritten: no origin is filled in (absent = 'app').
    expect(await d.review_logs.get('l1')).toEqual({ id: 'l1', card_id: 'c1', reviewed_at: 1, undo_of: null, rating: 3 });
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expect.arrayContaining(['decks', 'sources']));
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v13 adds the lexicon_pair_notes cache and keeps import jobs and user content as they are', async () => {
    const name = 'upgrade-to-v13';
    // A database as v0.2 left it (version 11), with an import job and an edited sentence.
    const old = new Dexie(name);
    old.version(11).stores({
      import_jobs: 'id, status, created_at',
      user_content: 'id, kind, lexicon_sense_id, replaces_id, deleted_at',
      meta: 'key',
    });
    await old.open();
    await old.table('import_jobs').add({ id: 'j1', status: 'done', created_at: 1, chunk_total: 2, chunk_done: 2 });
    await old.table('user_content').add({ id: 'u1', kind: 'example_sentence', text: 'x', deleted_at: null });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    const job = await d.import_jobs.get('j1');
    expect(job).toMatchObject({ id: 'j1', chunk_done: 2 });
    expect((job as unknown as { chunk_topics?: unknown }).chunk_topics).toBeUndefined();
    expect(await d.user_content.get('u1')).toMatchObject({ kind: 'example_sentence' });
    const idx = d.lexicon_pair_notes.schema.indexes.map((i) => i.name);
    expect(idx).toEqual(expect.arrayContaining(['[sense_id+kind]', 'term_norm']));
    await d.lexicon_pair_notes.add({
      id: 'pn1',
      term_norm: 'reluctant',
      sense_id: 'ls1',
      lang_pair: 'en-tr',
      kind: 'mnemonic_suggestion',
      content_key: 'k',
      content: { type: 'sound', text_tr: 't', why: null },
      curated: false,
      status: 'active',
      updated_at: 1,
    });
    expect(await d.lexicon_pair_notes.where('[sense_id+kind]').equals(['ls1', 'mnemonic_suggestion']).count()).toBe(1);
    // A cache, not synced: nothing waits in the outbox.
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v14 upgrade (load management) keeps settings as they are and re-pulls them once', async () => {
    const name = 'upgrade-v14-test';
    const old = new Dexie(name);
    old.version(1).stores({ settings: 'id', meta: 'key' });
    old.version(11).stores({});
    await old.open();
    await old.table('settings').add({ id: 'settings', level: 'B1', daily_new_limit: 12 });
    await old.table('meta').put({ key: 'sync_cursor', value: 77 });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    const s = await d.settings.get('settings');
    expect(s).toMatchObject({ daily_new_limit: 12 });
    // Absent means the defaults (20 min, catch-up on, no vacation): nothing is written.
    expect(s && 'vacation' in s).toBe(false);
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expect.arrayContaining(['settings']));
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v15 upgrade keeps the settings and re-pulls them once (fsrs_params_prev / fsrs_opt_at)', async () => {
    const name = 'upgrade-v15-test';
    const old = new Dexie(name);
    old.version(1).stores({ settings: 'id', meta: 'key' });
    old.version(11).stores({});
    await old.open();
    await old.table('settings').add({ id: 'settings', fsrs_params: [1, 2, 3], hlc: 'h1' });
    await old.table('meta').put({ key: 'sync_cursor', value: 77 });
    old.close();

    const d = new EngDb(name);
    await d.open();
    expect(d.verno).toBe(LATEST);
    const row = await d.settings.get('settings');
    expect(row).toMatchObject({ fsrs_params: [1, 2, 3], hlc: 'h1' });
    expect(row?.fsrs_params_prev).toBeUndefined();
    expect((await d.meta.get('sync_cursor'))?.value).toBe(77);
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expect.arrayContaining(['settings']));
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v17 upgrade re-pulls settings once for the reminder setting, only on devices that pulled', async () => {
    for (const [name, cursor, expected] of [
      // 'sources' comes from v12 (Anki import), 'notes' from v19 (contrast cards) and
      // 'weekly_reports' from v20, which also run on this v11 database.
      ['upgrade-v17-synced', 77, ['sources', 'settings', 'notes', 'weekly_reports', 'cards']],
      ['upgrade-v17-fresh', 0, undefined],
    ] as const) {
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(11).stores({});
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark' });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      // The row itself is untouched: no notify key means "off".
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark' });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v19 upgrade re-pulls notes once for contrast cards, only on devices that pulled', async () => {
    for (const [name, cursor, expected] of [
      // v20 (weekly reports) runs after v19 and adds its own tables.
      ['upgrade-v19-synced', 77, ['notes', 'settings', 'weekly_reports', 'cards']],
      ['upgrade-v19-fresh', 0, undefined],
    ] as const) {
      const old = new Dexie(name);
      old.version(1).stores({ notes: 'id, term_norm', settings: 'id', meta: 'key' });
      old.version(17).stores({});
      await old.open();
      await old.table('notes').add({ id: 'n1', term: 'affect', term_norm: 'affect', term_type: 'word' });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      expect(await d.notes.get('n1')).toEqual({ id: 'n1', term: 'affect', term_norm: 'affect', term_type: 'word' });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v20 upgrade adds the weekly report tables, keeps settings and re-pulls reports and settings once', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v20-synced', 91, ['settings', 'weekly_reports', 'cards']],
      ['upgrade-v20-fresh', 0, undefined],
    ] as const) {
      // A database as İP6 left it (version 19), with the backfill of v12–v19 already done.
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(19).stores({});
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', notify: null });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      // No goals key means "no goals"; the row is untouched.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', notify: null });
      expect(await d.weekly_reports.count()).toBe(0);
      expect(await d.report_drafts.count()).toBe(0);
      expect(d.weekly_reports.schema.indexes.map((i) => i.name)).toContain('week');
      expect(d.report_drafts.schema.primKey.name).toBe('week');
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });
  it('v21 upgrade keeps settings and user content, and re-pulls settings once', async () => {
    for (const [name, cursor, expected] of [
      // v22 (picture cards) runs after v21 and re-pulls cards as well.
      ['upgrade-v21-synced', 93, ['settings', 'cards']],
      ['upgrade-v21-fresh', 0, undefined],
    ] as const) {
      // A database as v0.3 left it (version 20), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(5).stores({ user_content: 'id, kind, lexicon_sense_id, replaces_id, deleted_at' });
      old.version(20).stores({});
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', goals: null });
      await old.table('user_content').add({ id: 'u1', kind: 'mnemonic', text: 'x', deleted_at: null });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      // No show_image_front key means "off"; the rows are untouched.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', goals: null });
      expect(await d.user_content.get('u1')).toEqual({ id: 'u1', kind: 'mnemonic', text: 'x', deleted_at: null });
      expect(d.tables.map((t) => t.name)).not.toContain('images'); // dropped in v46
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v22 upgrade keeps cards and settings untouched and re-pulls them once for picture cards', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v22-synced', 120, ['cards', 'settings']],
      ['upgrade-v22-fresh', 0, undefined],
    ] as const) {
      // A database as İP3 left it (version 21), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({
        cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at',
        settings: 'id',
        meta: 'key',
      });
      old.version(21).stores({ images: 'id, sense_id, fetched_at' });
      await old.open();
      const card = makeCard({ id: 'c1', note_id: 'n1', sense_id: 's1', card_type: 'production', unlocked: false });
      await old.table('cards').add(card);
      await old.table('settings').add({ id: 'settings', theme: 'dark', show_image_front: true });
      await old.table('images').add({ id: 'i1', sense_id: 'lx1', variant: 0, svg: '<svg/>', alt_tr: 'x', status: 'approved', created_at: 'x', fetched_at: 1 });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      // No image_cards key means "on"; no row is rewritten and nothing is queued.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', show_image_front: true });
      expect(await d.cards.get('c1')).toEqual(card);
      expect(d.tables.map((t) => t.name)).not.toContain('images'); // dropped in v46
      expect(d.cards.schema.indexes.map((i) => i.name)).toEqual(expect.arrayContaining(['card_type', 'sense_id']));
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v24 upgrade adds the word bank copy and leaves everything else alone', async () => {
    // A database as the picture-card package left it (version 22), with notes and settings.
    // (From 21 the v22 step would add its own pull backfill.)
    const old = new Dexie('upgrade-v24');
    old.version(1).stores({ notes: 'id, term_norm', settings: 'id', meta: 'key' });
    old.version(22).stores({ images: 'id, sense_id, fetched_at' });
    await old.open();
    await old.table('notes').add({ id: 'n1', term: 'apple', term_norm: 'apple' });
    await old.table('settings').add({ id: 'settings', level: 'B1' });
    await old.table('meta').put({ key: 'sync_cursor', value: 12 });
    old.close();

    const d = new EngDb('upgrade-v24');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.notes.get('n1')).toEqual({ id: 'n1', term: 'apple', term_norm: 'apple' });
    expect(await d.settings.get('settings')).toEqual({ id: 'settings', level: 'B1' });
    expect((await d.meta.get('sync_cursor'))?.value).toBe(12);
    // v24 itself queues no re-pull; only the later v25 step adds settings.
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(['settings']));
    expect(await d.word_bank.count()).toBe(0);
    expect(d.word_bank.schema.primKey.name).toBe('id');
    expect(d.word_bank.schema.indexes.map((i) => i.name)).toEqual(expect.arrayContaining(['cefr', 'lemma_norm']));
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v25 upgrade keeps settings and re-pulls them once for new_card_order', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v25-synced', 95, ['settings']],
      ['upgrade-v25-fresh', 0, undefined],
    ] as const) {
      // A database as the word-bank package left it (version 24), with every earlier backfill
      // done (from 21 the v22 step would add cards to the backfill as well).
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(24).stores({ word_bank: 'id, cefr, lemma_norm' });
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', show_image_front: true });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater(expected));
      // No new_card_order key means "smart"; the row is untouched.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', show_image_front: true });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v26 upgrade gives cards ramp_step 0 / learned_at null, queues nothing, and asks for the rule note', async () => {
    // A database as the new-card-order package left it (version 25), with every backfill done.
    const old = new Dexie('upgrade-v26');
    old.version(1).stores({
      cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at',
      settings: 'id',
      meta: 'key',
    });
    old.version(25).stores({ word_bank: 'id, cefr, lemma_norm' });
    await old.open();
    const { ramp_step: _r, learned_at: _l, ...oldCard } = makeCard({ id: 'c1', note_id: 'n1', state: 2, stability: 30, reps: 5 });
    await old.table('cards').add(oldCard);
    await old.table('meta').put({ key: 'sync_cursor', value: 40 });
    old.close();

    const d = new EngDb('upgrade-v26');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.cards.get('c1')).toEqual({ ...oldCard, ramp_step: 0, learned_at: null });
    expect((await d.meta.get(STAGE_RULE_NOTICE_KEY))?.value).toBe(false);
    expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(withLater([]));
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();

    // A device without cards gets no note.
    const empty = new Dexie('upgrade-v26-empty');
    empty.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', meta: 'key' });
    empty.version(25).stores({ word_bank: 'id, cefr, lemma_norm' });
    await empty.open();
    empty.close();
    const e = new EngDb('upgrade-v26-empty');
    await e.open();
    expect(await e.meta.get(STAGE_RULE_NOTICE_KEY)).toBeUndefined();
    e.close();
    await e.delete();
  });

  it('v31 upgrade adds the graded library tables and keeps every existing row', async () => {
    // A database as the reading-text contract left it (version 28).
    const old = new Dexie('upgrade-v31');
    old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', meta: 'key' });
    old.version(28).stores({ texts: 'id, kind, updated_at, deleted_at, graded_id', encounters: 'id, note_id, day' });
    await old.open();
    await old.table('texts').add({ id: 't1', kind: 'graded', graded_id: 'g1', title: 'A', body: '', updated_at: 1, deleted_at: null });
    await old.table('meta').put({ key: 'sync_cursor', value: 7 });
    old.close();

    const d = new EngDb('upgrade-v31');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.texts.get('t1')).toMatchObject({ graded_id: 'g1' });
    expect(await d.graded_catalog.count()).toBe(0);
    expect(await d.graded_bodies.count()).toBe(0);
    expect((await d.meta.get('sync_cursor'))?.value).toBe(7);
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v29 upgrade queues texts saved under v28, drops unsynced encounter rows and re-pulls the reading tables once', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v29-synced', 70, ['settings', 'texts', 'encounters', 'cards', 'senses', 'user_sentences']],
      ['upgrade-v29-fresh', 0, undefined],
    ] as const) {
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key', outbox: '++seq, [table+row_id], next_attempt_at' });
      old.version(28).stores({ texts: 'id, kind, updated_at, deleted_at, graded_id', encounters: 'id, note_id, day' });
      await old.open();
      const text = {
        id: 't1', user_id: null, created_at: 1, updated_at: 1, deleted_at: null, hlc: '000000000000001:00000:dev',
        kind: 'paste', title: 'A walk', body: 'I went for a walk.', source_url: null, graded_id: null,
        progress_offset: 0, read_ms: 0, finished_at: null,
      };
      await old.table('texts').add(text);
      await old.table('encounters').add({ id: 'n1|2026-10-26|reader', note_id: 'n1', day: '2026-10-26', source: 'reader', n: 2 });
      await old.table('settings').add({ id: 'settings', theme: 'dark' });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      expect(await d.texts.get('t1')).toEqual(text);
      expect(await d.encounters.count()).toBe(0);
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark' });
      const queued = await d.outbox.toArray();
      expect(queued.map((r) => [r.table, r.row_id, r.op])).toEqual([['texts', 't1', 'upsert']]);
      d.close();
      await d.delete();
    }
  });

  it('v36 upgrade keeps settings and re-pulls them once for reader_always_guess', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v36-synced', 40, ['settings', 'cards', 'senses', 'user_sentences']],
      ['upgrade-v36-fresh', 0, undefined],
    ] as const) {
      // A database as v0.5 left it (version 34), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(34).stores({ graded_catalog: 'id, level, topic, server_seq', graded_bodies: 'id, fetched_at' });
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', reader_highlight: false });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      // No reader_always_guess key means off; the row is untouched and nothing is queued.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', reader_highlight: false });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v39 upgrade keeps cards and re-pulls them once for rest_until', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v39-synced', 40, ['cards', 'senses', 'user_sentences']],
      ['upgrade-v39-fresh', 0, undefined],
    ] as const) {
      // A database as v0.5.2 left it (version 38), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ cards: 'id', meta: 'key' });
      old.version(38).stores({ graded_catalog: 'id, level, topic, server_seq', graded_bodies: 'id, fetched_at' });
      await old.open();
      await old.table('cards').add({ id: 'c1', card_type: 'recognition', suspended: false });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      // No rest_until key means not resting; the row is untouched and nothing is queued.
      expect(await d.cards.get('c1')).toEqual({ id: 'c1', card_type: 'recognition', suspended: false });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v38 upgrade keeps settings and re-pulls them once for study_options', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v38-synced', 40, ['settings', 'cards', 'senses', 'user_sentences']],
      ['upgrade-v38-fresh', 0, undefined],
    ] as const) {
      // A database as v0.5.1 left it (version 36), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(36).stores({ graded_catalog: 'id, level, topic, server_seq', graded_bodies: 'id, fetched_at' });
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', daily_new_limit: 15 });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      // No study_options key means the defaults; the row is untouched and nothing is queued.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', daily_new_limit: 15 });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v34 upgrade keeps settings and re-pulls them once for streak_freezes', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v34-synced', 40, ['cards', 'settings', 'senses', 'user_sentences']],
      ['upgrade-v34-fresh', 0, undefined],
    ] as const) {
      // A database as the graded library left it (version 31), with every earlier backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ settings: 'id', meta: 'key' });
      old.version(31).stores({ graded_catalog: 'id, level, topic, server_seq', graded_bodies: 'id, fetched_at' });
      await old.open();
      await old.table('settings').add({ id: 'settings', theme: 'dark', vacation: null });
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      // No streak_freezes key means none; the row is untouched and nothing is queued.
      expect(await d.settings.get('settings')).toEqual({ id: 'settings', theme: 'dark', vacation: null });
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v33 upgrade keeps cards untouched and re-pulls them once for dictation cards', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v33-synced', 140, ['cards', 'settings', 'senses', 'user_sentences']],
      ['upgrade-v33-fresh', 0, undefined],
    ] as const) {
      // A database as the graded-library package left it (version 31), every backfill done.
      const old = new Dexie(name);
      old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', meta: 'key' });
      old.version(31).stores({ graded_catalog: 'id, level, topic, server_seq', graded_bodies: 'id, fetched_at' });
      await old.open();
      const card = makeCard({ id: 'c1', note_id: 'n1', sense_id: 's1', card_type: 'cloze', unlocked: false });
      await old.table('cards').add(card);
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      expect(await d.cards.get('c1')).toEqual(card);
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });

  it('v37 upgrade drops the example preparation queue and its meta keys, and keeps the sentences', async () => {
    // A database as v0.5.1 left it (version 36): a queued job, its meta keys and a shared sentence.
    const old = new Dexie('upgrade-v37');
    old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', meta: 'key' });
    old.version(5).stores({
      lexicon_examples: 'id, sense_id, [sense_id+level_band], updated_at',
      content_feedback: 'id, [target_kind+target_id], deleted_at',
      user_content: 'id, kind, lexicon_sense_id, replaces_id, deleted_at',
      example_jobs: 'key, status, next_attempt_at',
    });
    await old.open();
    await old.table('example_jobs').add({ key: 'ls1|B1', sense_id: 'ls1', status: 'queued', next_attempt_at: 0 });
    await old.table('lexicon_examples').add({ id: 'e1', sense_id: 'ls1', level_band: 'B1', context: 'daily', text_en: 'Hi.', updated_at: 1 });
    await old.table('content_feedback').add({ id: 'f1', target_kind: 'example', target_id: 'e1', verdict: 'like', deleted_at: null });
    await old.table('meta').bulkPut([
      { key: 'examples_since', value: 1 },
      { key: 'examples_backfill', value: true },
      { key: 'example_calls:2026-11-01', value: 3 },
      { key: 'example_calls:2026-10-31', value: 50 },
      { key: 'sync_cursor', value: 9 },
      { key: 'lexicon_examples_cursor', value: 4 },
    ]);
    old.close();

    const d = new EngDb('upgrade-v37');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(d.tables.map((t) => t.name)).not.toContain('example_jobs');
    expect(await d.lexicon_examples.get('e1')).toMatchObject({ text_en: 'Hi.' });
    expect(await d.content_feedback.get('f1')).toMatchObject({ verdict: 'like' });
    // sync_cursor stays; lexicon_examples_cursor is cleared later by v42 (re-read for credits).
    expect((await d.meta.toArray()).map((m) => m.key).sort()).toEqual(
      expect.arrayContaining(['sync_cursor']),
    );
    const keys = (await d.meta.toArray()).map((m) => m.key);
    expect(keys.filter((k) => k.startsWith('example'))).toEqual([]);
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v42 upgrade re-reads the word bank and shared sentences, and keeps everything else', async () => {
    // A database as v0.5.2 left it (version 38).
    const old = new Dexie('upgrade-v42');
    old.version(1).stores({ settings: 'id', meta: 'key' });
    old.version(38).stores({
      word_bank: 'id, cefr, lemma_norm',
      lexicon_examples: 'id, sense_id',
    });
    await old.open();
    await old.table('word_bank').add({ id: 'run|verb', lemma_norm: 'run', pos: 'verb', cefr: 'A1' });
    await old.table('lexicon_examples').add({ id: 'e1', sense_id: 'ls1', text_en: 'Hi.' });
    await old.table('meta').bulkPut([
      { key: 'word_bank_cursor', value: 120 },
      { key: 'word_bank_synced_at', value: 5 },
      { key: 'lexicon_examples_cursor', value: 40 },
      { key: 'sync_cursor', value: 9 },
    ]);
    old.close();

    const d = new EngDb('upgrade-v42');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(await d.meta.get('word_bank_cursor')).toBeUndefined();
    expect(await d.meta.get('lexicon_examples_cursor')).toBeUndefined();
    expect((await d.meta.get('sync_cursor'))?.value).toBe(9);
    expect((await d.meta.get('word_bank_synced_at'))?.value).toBe(5);
    // The copies stay until the pull overwrites them (offline still works).
    expect(await d.word_bank.count()).toBe(1);
    expect(await d.lexicon_examples.get('e1')).toMatchObject({ text_en: 'Hi.' });
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v46 upgrade drops the picture cache and its fetch mark, and leaves picture cards to the app', async () => {
    // A database as v0.5.3 left it (version 42).
    const old = new Dexie('upgrade-v46');
    old.version(1).stores({ cards: 'id, note_id, sense_id, [state+due], due, card_type, deleted_at', review_logs: 'id, card_id, reviewed_at, undo_of', meta: 'key' });
    old.version(42).stores({ images: 'id, sense_id, fetched_at' });
    await old.open();
    const card = makeCard({ id: 'c1', note_id: 'n1', sense_id: 's1', card_type: 'image' });
    await old.table('cards').add(card);
    await old.table('images').add({ id: 'i1', sense_id: 'lx1', fetched_at: 1 });
    await old.table('meta').bulkPut([{ key: 'images_fetch', value: { at: 1, key: 'k' } }, { key: 'sync_cursor', value: 9 }]);
    old.close();

    const d = new EngDb('upgrade-v46');
    await d.open();
    expect(d.verno).toBe(LATEST);
    expect(d.tables.map((t) => t.name)).not.toContain('images');
    expect(await d.meta.get('images_fetch')).toBeUndefined();
    expect((await d.meta.get('sync_cursor'))?.value).toBe(9);
    // Removed after start-up through the sync writer (data/pictureCards.ts), not here.
    expect(await d.cards.get('c1')).toEqual(card);
    expect(await d.outbox.count()).toBe(0);
    d.close();
    await d.delete();
  });

  it('v47 upgrade adds user_sentences, leaves senses as they are and re-pulls both once', async () => {
    for (const [name, cursor, expected] of [
      ['upgrade-v47-synced', 12, ['senses', 'user_sentences']],
      ['upgrade-v47-guest', 0, undefined],
    ] as const) {
      // A database as v0.6.0 left it (version 46).
      const old = new Dexie(name);
      old.version(1).stores({ senses: 'id, note_id, [note_id+lexicon_sense_id], lexicon_sense_id, deleted_at', meta: 'key' });
      old.version(46).stores({});
      await old.open();
      const sense = makeSense({ id: 's1', note_id: 'n1', source_sentence: 'The sea was calm.', source_sentence_tr: 'Deniz sakindi.' });
      await old.table('senses').add(sense);
      await old.table('meta').put({ key: 'sync_cursor', value: cursor });
      await old.table('meta').put({ key: 'lexicon_examples_cursor', value: 40 });
      old.close();

      const d = new EngDb(name);
      await d.open();
      expect(d.verno).toBe(LATEST);
      expect(await d.meta.get('lexicon_examples_cursor')).toBeUndefined();
      expect(d.user_sentences.schema.indexes.map((i) => i.name)).toEqual(['text_id']);
      expect(await d.senses.get('s1')).toEqual(sense);
      expect((await d.meta.get(PULL_BACKFILL_KEY))?.value).toEqual(expected);
      expect(await d.outbox.count()).toBe(0);
      d.close();
      await d.delete();
    }
  });
});
