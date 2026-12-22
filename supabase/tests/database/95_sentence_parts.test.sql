-- Turkish and sentence parts (20261223000100_sentence_parts.sql, ADR 0095): user_sentences is a
-- registered mutable table, private per user, bounded, gone with the text and the account; the
-- parts of a card sentence survive a client that does not know them; a library text can carry
-- its parts and the parts job its batches.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

select is(
  (select name || ':' || insert_only::text || ':' || conflict_key from public.sync_tables where name = 'user_sentences'),
  'user_sentences:false:(id)', 'registered as a mutable synced table');
select ok((select relrowsecurity from pg_class where oid = 'public.user_sentences'::regclass), 'RLS is on');
select ok(
  not has_table_privilege('authenticated', 'public.user_sentences', 'DELETE')
  and not has_table_privilege('anon', 'public.user_sentences', 'SELECT'),
  'clients cannot hard-delete; anonymous users cannot read');
select ok(
  not has_function_privilege('authenticated', 'public.tg_user_sentences_quota()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.tg_user_texts_sentences_gone()', 'EXECUTE'),
  'the trigger functions are not callable');
select has_column('public', 'senses', 'source_sentence_parts', 'senses.source_sentence_parts exists');

insert into auth.users (id, email, aud, role) values
  ('95959595-9595-4595-8595-959595959501', 'p1@test.local', 'authenticated', 'authenticated'),
  ('95959595-9595-4595-8595-959595959502', 'p2@test.local', 'authenticated', 'authenticated');

create temporary table shared_before as
  select (select count(*) from public.lexicon_senses) as senses,
         (select count(*) from public.lexicon_examples) as examples,
         (select count(*) from public.ai_chunk_cache) as chunks,
         (select count(*) from public.graded_texts) as graded;
grant select on shared_before to authenticated;

set local request.jwt.claims to '{"sub":"95959595-9595-4595-8595-959595959501","role":"authenticated"}';
set local request.jwt.claim.sub to '95959595-9595-4595-8595-959595959501';
set local role authenticated;

create function pg_temp.push(p_table text, p_payload jsonb, p_op text default 'upsert')
returns jsonb language sql as $$
  select public.sync_push(jsonb_build_array(jsonb_build_object('table', p_table, 'op', p_op, 'payload', p_payload)))
$$;
create function pg_temp.row(p_id text, p_hlc text, p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'user_id', '95959595-9595-4595-8595-959595959502',
    'text_id', '0193a000-0000-7000-8000-000000009500',
    'sentences', '[{"en":"The sea was calm.","tr":"Deniz sakindi.","parts":[{"r":"v","en":[[8,16]],"tr":[[6,13]]}]}]'::jsonb,
    'created_at', 1761000000000, 'updated_at', 1761000000000, 'deleted_at', null, 'hlc', p_hlc) || p_extra
$$;
create function pg_temp.text_row(p_hlc text, p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('id', '0193a000-0000-7000-8000-000000009500', 'kind', 'paste', 'title', 'Sea',
    'body', 'The sea was calm.', 'source_url', null, 'graded_id', null, 'progress_offset', 0, 'read_ms', 0,
    'finished_at', null, 'feedback', null, 'created_at', 1761000000000, 'updated_at', 1761000000000,
    'deleted_at', null, 'hlc', p_hlc) || p_extra
$$;

-- ---------------------------------------------------------------- sync
select is(
  pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009501', '001761000000000:00001:deva')) -> 'acked',
  '["0193a000-0000-7000-8000-000000009501"]'::jsonb, 'pushed before its text arrived (no foreign key)');
select is((select user_id from public.user_sentences), '95959595-9595-4595-8595-959595959501'::uuid,
  'user_id comes from the session, not the payload');
select is(jsonb_array_length(pg_temp.push('user_texts', pg_temp.text_row('001761000000000:00002:deva')) -> 'acked'), 1, 'its text');
select is(
  (select r -> 'row' -> 'sentences' -> 0 ->> 'tr' from jsonb_array_elements(public.sync_pull_v5(0, 500, 0) -> 'rows') r
    where r ->> 'table' = 'user_sentences'),
  'Deniz sakindi.', 'pulled by the newest pull function');
select ok(
  not exists (select 1 from jsonb_array_elements(public.sync_pull(0, 500) -> 'rows') r where r ->> 'table' = 'user_sentences'),
  'never returned to v0.1 clients');
select is(
  jsonb_array_length(pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009501',
    '001761000000000:00003:deva', '{"sentences": {"not": "an array"}}')) -> 'rejected'),
  1, 'sentences must be an array');
select is(
  jsonb_array_length(pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009502', '001761000000000:00004:deva',
    jsonb_build_object('sentences', (select jsonb_agg(i) from generate_series(1, 51) i)))) -> 'rejected'),
  1, 'at most 50 sentences a row');

-- ---------------------------------------------------------------- a card's sentence
select is(jsonb_array_length(pg_temp.push('notes', jsonb_build_object('id', '0193a000-0000-7000-8000-000000009510',
  'term', 'calm', 'term_norm', 'calm', 'term_type', 'word', 'lexicon_term_id', null, 'ipa', null, 'tags', '[]'::jsonb,
  'possible_duplicate', false, 'created_at', 1761000000000, 'updated_at', 1761000000000, 'deleted_at', null,
  'hlc', '001761000000000:00005:deva')) -> 'acked'), 1, 'a note');
create function pg_temp.sense(p_hlc text, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', '0193a000-0000-7000-8000-000000009511', 'note_id', '0193a000-0000-7000-8000-000000009510',
    'sense_no', 1, 'lexicon_sense_id', null, 'pos', 'adjective', 'gloss_en', null, 'meaning_tr', 'sakin',
    'meaning_tr_override', null, 'source_sentence', 'The sea was calm.', 'source_sentence_tr', 'Deniz sakindi.',
    'span', '[12,16]'::jsonb, 'source_id', null, 'created_at', 1761000000000, 'updated_at', 1761000000000,
    'deleted_at', null, 'hlc', p_hlc) || p_extra
$$;
select is(jsonb_array_length(pg_temp.push('senses', pg_temp.sense('001761000000000:00006:deva',
  '{"source_sentence_parts": {"k": "x", "parts": [{"r": "v", "en": [[8, 16]], "tr": [[6, 13]]}]}}')) -> 'acked'), 1, 'a sense with parts');
select is(jsonb_array_length(pg_temp.push('senses', pg_temp.sense('001761000000000:00007:old', '{"meaning_tr": "durgun"}')) -> 'acked'), 1,
  'v0.6.0 edits the sense without knowing the column');
select is((select meaning_tr || '|' || (source_sentence_parts ->> 'k') from public.senses
  where id = '0193a000-0000-7000-8000-000000009511'), 'durgun|x', '… and the parts are kept');

-- ---------------------------------------------------------------- privacy
set local request.jwt.claims to '{"sub":"95959595-9595-4595-8595-959595959502","role":"authenticated"}';
set local request.jwt.claim.sub to '95959595-9595-4595-8595-959595959502';
select is_empty('select 1 from public.user_sentences', 'another user sees nothing');
select is(
  jsonb_array_length(pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009501',
    '009000000000000:00000:evil', '{"sentences": []}')) -> 'acked'), 0, 'another user cannot take the row over');
reset role;
select is((select jsonb_array_length(sentences) from public.user_sentences where id = '0193a000-0000-7000-8000-000000009501'), 1,
  'the row is unchanged');
select ok(
  (select count(*) from public.lexicon_senses) = b.senses and (select count(*) from public.lexicon_examples) = b.examples and (select count(*) from public.ai_chunk_cache) = b.chunks
  and (select count(*) from public.graded_texts) = b.graded, 'no shared table has a row more') from shared_before b;

-- ---------------------------------------------------------------- quota and guard
set local request.jwt.claims to '{"sub":"95959595-9595-4595-8595-959595959501","role":"authenticated"}';
set local request.jwt.claim.sub to '95959595-9595-4595-8595-959595959501';
update public.sync_limits set value = 300 where name = 'sentence_bytes_per_user';
set local role authenticated;
select is(
  pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009503', '001761000000000:00008:deva')) -> 'rejected' -> 0 ->> 'code',
  '53400', 'the quota holds the row back (it waits on the device)');
select is(
  pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009501', '001761000000000:00008:deva',
    jsonb_build_object('sentences', jsonb_build_array(jsonb_build_object('en', repeat('x', 900), 'tr', 'x', 'parts', null))))) -> 'rejected' -> 0 ->> 'code',
  '53400', 'a row cannot grow past the quota either');
select is(
  jsonb_array_length(pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009501', '001761000000000:00009:deva',
    '{"deleted_at": 1761000000009}'), 'delete') -> 'acked'), 1, 'a deletion is never held back');
reset role;
update public.sync_limits set value = 20971520 where name = 'sentence_bytes_per_user';
update public.db_guard set db_bytes = 900000000000;
set local role authenticated;
select matches(
  pg_temp.push('user_sentences', pg_temp.row('0193a000-0000-7000-8000-000000009503', '001761000000000:00010:deva')) -> 'rejected' -> 0 ->> 'message',
  '^storage_full', 'a nearly full server takes no new ones');
reset role;
update public.db_guard set db_bytes = 0;
set local role authenticated;
select is(jsonb_array_length(pg_temp.push('user_sentences',
  pg_temp.row('0193a000-0000-7000-8000-000000009503', '001761000000000:00011:deva')) -> 'acked'), 1, 'and takes them again later');
reset role;

-- ---------------------------------------------------------------- the end of a text and of an account
delete from public.user_texts where id = '0193a000-0000-7000-8000-000000009500';
select is_empty($$ select 1 from public.user_sentences where text_id = '0193a000-0000-7000-8000-000000009500' $$,
  'a purged text takes its sentences along');
insert into public.user_sentences (id, user_id, text_id, sentences, created_at, updated_at, hlc)
  values ('0193a000-0000-7000-8000-000000009504', '95959595-9595-4595-8595-959595959501',
    '0193a000-0000-7000-8000-000000009599', '[]', 1, 1, '001761000000000:00012:deva');
select is((public.delete_user_data('95959595-9595-4595-8595-959595959501') ->> 'user_sentences')::int, 1,
  'deleting the account deletes them');

-- ---------------------------------------------------------------- the library job
select ok(has_column_privilege('anon', 'public.graded_texts', 'title_tr', 'SELECT')
  and not has_column_privilege('authenticated', 'public.graded_texts', 'title_tr', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.graded_texts', 'checks', 'SELECT'),
  'everyone reads a library title in Turkish, nobody writes it, the job''s notes stay private');
select lives_ok($$ insert into public.graded_batches (id, stage, reserved_usd, requests, model, prompt_version)
  values ('msgbatch_parts', 'parts', 1, 1, 'm', 'sentences-v1') $$, 'a parts batch is kept');
select throws_ok($$ insert into public.graded_batches (id, stage, reserved_usd, requests, model, prompt_version)
  values ('msgbatch_x', 'other', 1, 1, 'm', 'v') $$, '23514', null, 'other stages are still refused');

-- ---------------------------------------------------------------- example sentences
reset role;
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
create temporary table ex as
  with u as (select public.lexicon_upsert(jsonb_build_array(
    jsonb_build_object('lemma', 'pgtapcalm', 'lemma_norm', 'pgtapcalm', 'term_type', 'word', 'pos', 'adjective',
      'gloss_en', 'not excited', 'gloss_key', 'excited', 'meaning_tr', 'sakin', 'ipa', null, 'model', 'm'),
    jsonb_build_object('lemma', 'pgtaprare', 'lemma_norm', 'pgtaprare', 'term_type', 'word', 'pos', 'adjective',
      'gloss_en', 'not common', 'gloss_key', 'common', 'meaning_tr', 'nadir', 'ipa', null, 'model', 'm'))) as r)
  select (r -> 0 ->> 'sense_id')::uuid as on_card, (r -> 1 ->> 'sense_id')::uuid as off_card from u;
select public.lexicon_examples_insert(jsonb_build_array(
  jsonb_build_object('sense_id', (select on_card from ex), 'context', 'daily', 'level_band', 'B1', 'text_en', 'The pgtapcalm sea slept.',
    'span', '[4, 13]'::jsonb, 'translations', '{"tr": "Sakin deniz uyudu."}'::jsonb, 'prompt_version', 'v'),
  jsonb_build_object('sense_id', (select on_card from ex), 'context', 'work', 'level_band', 'B1', 'text_en', 'A pgtapcalm day.',
    'span', '[2, 11]'::jsonb, 'translations', '{}'::jsonb, 'prompt_version', 'v'),
  jsonb_build_object('sense_id', (select off_card from ex), 'context', 'daily', 'level_band', 'B1', 'text_en', 'A pgtaprare bird sang.',
    'span', '[2, 11]'::jsonb, 'translations', '{"tr": "Nadir bir kuş öttü."}'::jsonb, 'prompt_version', 'v')));
select is((public.example_parts_targets(10, 'v1') ->> 'total')::int, 0, 'a sentence on nobody''s card is left alone');
insert into public.notes (id, user_id, term, term_norm, term_type, tags, possible_duplicate, created_at, updated_at, hlc)
  values ('0193a000-0000-7000-8000-000000009520', '95959595-9595-4595-8595-959595959502', 'pgtapcalm', 'pgtapcalm', 'word', '{}', false, 1, 1, '001761000000000:00020:deva');
insert into public.senses (id, user_id, note_id, sense_no, lexicon_sense_id, meaning_tr, created_at, updated_at, hlc)
  values ('0193a000-0000-7000-8000-000000009521', '95959595-9595-4595-8595-959595959502', '0193a000-0000-7000-8000-000000009520', 1,
    (select on_card from ex), 'sakin', 1, 1, '001761000000000:00021:deva');
select is(
  (select jsonb_agg(r ->> 'en') || jsonb_build_array(array_length(array(select jsonb_object_keys(r)), 1))
     from jsonb_array_elements(public.example_parts_targets(10, 'v1') -> 'rows') r group by r),
  '["The pgtapcalm sea slept.", 4]'::jsonb, 'only the translated one on a card, and nothing about whose card');
create temporary table one as select r from jsonb_array_elements(public.example_parts_targets(10, 'v1') -> 'rows') r;
select is(public.example_parts_set((select jsonb_agg(r || '{"tr": "Başka bir çeviri.", "parts": [{"r": "v"}], "tries": 0}') from one), 'v1'), 0,
  'parts of another translation are refused');
select is(public.example_parts_set((select jsonb_agg(r || '{"parts": null, "tries": 1}') from one), 'v1'), 1, 'a failed try is counted');
select is((public.example_parts_targets(10, 'v1') -> 'rows' -> 0 ->> 'tries')::int, 1, 'and asked once more');
create temporary table seq0 as select server_seq from public.lexicon_examples where text_en = 'The pgtapcalm sea slept.';
select is(public.example_parts_set((select jsonb_agg(r || '{"parts": [{"r": "v", "en": [[18, 23]], "tr": [[12, 17]]}], "tries": 1}') from one), 'v1'), 1, 'then stored');
select ok((select e.server_seq > s.server_seq from public.lexicon_examples e, seq0 s where e.text_en = 'The pgtapcalm sea slept.'),
  'devices pull the sentence again');
select is(public.lexicon_example_json(e) -> 'parts' -> 0 ->> 'r', 'v', 'with its parts') from public.lexicon_examples e
  where e.text_en = 'The pgtapcalm sea slept.';
select is((public.example_parts_targets(10, 'v1') ->> 'total')::int, 0, 'and it is done');
select is(public.example_parts_targets(10, 'v2') -> 'rows' -> 0 ->> 'tries', '0', 'until the prompt changes: then it is asked anew');
select ok(
  not has_function_privilege('authenticated', 'public.example_parts_targets(integer, text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.example_parts_set(jsonb, text)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.sentence_parts_trials', 'SELECT')
  and not has_function_privilege('service_role', 'public.sentence_parts_clock(timestamptz)', 'EXECUTE'),
  'clients cannot use the job''s functions, nobody but the database starts it');

-- ---------------------------------------------------------------- the card fill's own count
select is(
  (select array_agg(public.ai_consume_own('95959595-9595-4595-8595-959595959502', 'ai-sentences-cards', 2, 'ai-sentences', 40) ->> 'allowed')
     from generate_series(1, 3)), '{true,true,false}', 'the card fill stops at its own limit');
select is_empty($$ select 1 from public.ai_usage where user_id = '95959595-9595-4595-8595-959595959502' $$,
  'and leaves the shared daily count alone');
select public.ai_refund_own('95959595-9595-4595-8595-959595959502', 'ai-sentences-cards');
select ok((public.ai_consume_own('95959595-9595-4595-8595-959595959502', 'ai-sentences-cards', 2, 'ai-sentences', 40) ->> 'allowed')::boolean
  and not has_function_privilege('authenticated', 'public.ai_consume_own(uuid, text, integer, text, integer)', 'EXECUTE'),
  'a refund gives one back; clients cannot call it');

insert into public.ai_feature_usage (user_id, day, feature, calls)
  values ('95959595-9595-4595-8595-959595959502', (now() at time zone 'utc')::date, 'ai-sentences', 90);
select is(public.ai_consume_own('95959595-9595-4595-8595-959595959502', 'ai-sentences-cards', 300, 'ai-sentences', 92) ->> 'allowed',
  'false', 'the two counts together have a ceiling');

-- ---------------------------------------------------------------- clock and health
delete from public.job_runs where job = 'sentence-parts';
select is(public.sentence_parts_clock('2026-12-23 11:41+00'), 'no_token', 'a job that never ran is started at the next hour');
select is((select status from public.ops_parts_health()), 'info', 'health: not run yet');
select public.job_heartbeat('sentence-parts', 'ok', '{"phase": "library", "more": true, "model": "m1", "library_missing": 5, "examples_missing": 7}');
select is(public.sentence_parts_clock('2026-12-23 11:41+00'), 'no_token', 'every hour while there is more');
select public.job_heartbeat('sentence-parts', 'ok', '{"phase": "done", "more": false, "model": "m1", "library_missing": 0, "examples_missing": 0}');
select is(public.sentence_parts_clock('2026-12-23 11:41+00') || ',' || public.sentence_parts_clock('2026-12-23 04:41+00'), 'idle,no_token',
  'once a night when it is done');
select is((select status from public.ops_parts_health()), 'ok', 'health: done');
insert into public.sentence_parts_trials (model, prompt_version, passed, sentences, sound, parts_right, tr_untouched, exact)
  values ('m1', 'sentences-v1', false, 40, 30, 0.71, 1, 10);
select public.job_heartbeat('sentence-parts', 'failed', '{"phase": "gate", "more": false, "model": "m1"}');
select is((select status || '|' || detail from public.ops_parts_health()),
  'fail|trial not passed, nothing is written: m1 got 71 % of the parts right and 30 of 40 sentences sound', 'health: a failed trial is an alarm');
update public.sentence_parts_trials set at = now() - interval '3 days' where model = 'm1';
select is((select status from public.ops_parts_health()), 'warn', '… and a warning after two days');

select public.job_heartbeat('sentence-parts', 'skipped', '{"phase": "no_key", "more": false}');
select is((select status || '|' || detail from public.ops_parts_health()),
  'warn|the job cannot run: the repository secret ANTHROPIC_API_KEY is missing', 'health: a missing key is said');

select * from finish();
rollback;
