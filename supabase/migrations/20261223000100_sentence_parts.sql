-- Engapp v0.7.0 (decision 0095): the Turkish of the user's sentences and their parts.
--
-- user_sentences: the analysed sentences of the user's own reading texts (pasted, article,
-- photo, story), a few per row, as ai-sentences answered them: [{en, tr, parts}]. Private like
-- the text itself (AGENTS.md rule 5): RLS on auth.uid(), never copied to another account, never
-- written to a shared table; removed with the account (foreign key ON DELETE CASCADE,
-- delete_user_data()) and with the text (tombstoned by the client; when a client older than
-- v0.7 deletes the text, the row goes when the text's tombstone is purged). Library texts keep
-- theirs in graded_texts.sentences.
--
-- senses.source_sentence_parts: the parts of a card's own sentence ({k, parts}; k ties them to
-- the exact sentence and Turkish).
--
-- Safe for the clients in use (v0.6.0): a push that leaves a column out keeps the stored value,
-- a pulled row of an unknown table is skipped, an unknown column is dropped, and the update to
-- v0.7 pulls both again once (Dexie v47).
--
-- Checks are loose on purpose (a rejected row would wait in the outbox forever): they bound
-- sizes only.

-- Adding a nullable column and widening a CHECK take a short exclusive lock: give up instead of
-- queueing behind a long query.
set local lock_timeout = '5s';

create table public.user_sentences (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- user_texts.id. No foreign key: the text may still wait on the device (quota, storage).
  text_id uuid not null,
  sentences jsonb not null check (
    jsonb_typeof(sentences) = 'array'
    and jsonb_array_length(sentences) <= 50
    and octet_length(sentences::text) <= 200000),
  created_at bigint not null check (created_at >= 0),
  updated_at bigint not null check (updated_at >= 0),
  deleted_at bigint check (deleted_at >= 0),
  hlc text not null check (public.is_hlc(hlc)),
  server_seq bigint not null default 0,
  server_updated_at timestamptz not null default now()
);

create index user_sentences_user_seq on public.user_sentences (user_id, server_seq);
create index user_sentences_text on public.user_sentences (user_id, text_id);
create index user_sentences_purge on public.user_sentences (server_updated_at) where deleted_at is not null;

create trigger stamp_sync_row before insert or update on public.user_sentences
  for each row execute function public.tg_stamp_sync_row();

alter table public.user_sentences enable row level security;
revoke all on table public.user_sentences from anon, authenticated;
create policy "own rows: select" on public.user_sentences for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own rows: insert" on public.user_sentences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own rows: update" on public.user_sentences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- No DELETE: deletion is a tombstone, purged by public.purge_tombstones().
grant select, insert, update on table public.user_sentences to authenticated;

comment on table public.user_sentences is
  'v0.7: Turkish and parts of the sentences of the user''s own texts (private; never shared or copied).';

-- ---------------------------------------------------------------------------
-- quota and the database guard (decisions 0060, 0075)
-- ---------------------------------------------------------------------------

-- About four times the text it belongs to (English, Turkish and the places of the parts), so
-- 20 MB go with the 5 MB of text a user may keep.
insert into public.sync_limits (name, value) values ('sentence_bytes_per_user', 20971520)
on conflict (name) do nothing;

create or replace function public.tg_user_sentences_quota()
returns trigger
language plpgsql
security definer -- counts the user's rows regardless of the caller's grants
set search_path = ''
as $$
declare
  v_bytes bigint;
begin
  -- A BEFORE INSERT trigger also runs for the upsert of a row that is already here: a deletion
  -- or an undo is never held back.
  if new.deleted_at is not null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- The upsert's UPDATE runs this function again with the old row at hand.
    if exists (select 1 from public.user_sentences s where s.id = new.id and s.user_id = new.user_id) then
      return new;
    end if;
  elsif pg_catalog.pg_column_size(new.sentences) <= pg_catalog.pg_column_size(old.sentences) then
    return new; -- an undo, or nothing bigger than before
  end if;
  if public.db_guard_active() then
    raise exception 'storage_full: the server is nearly full, the translation waits on the device'
      using errcode = '53400';
  end if;
  select coalesce(sum(pg_catalog.pg_column_size(s.sentences)), 0) into v_bytes
  from public.user_sentences s where s.user_id = new.user_id and s.id <> new.id;
  if v_bytes + pg_catalog.pg_column_size(new.sentences)
     > (select value from public.sync_limits where name = 'sentence_bytes_per_user') then
    raise exception 'quota: too many translated sentences' using errcode = '53400';
  end if;
  return new;
end;
$$;

create trigger quota_user_sentences before insert or update of sentences on public.user_sentences
  for each row execute function public.tg_user_sentences_quota();

revoke all on function public.tg_user_sentences_quota() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- the text is gone for good → its sentences go too
-- ---------------------------------------------------------------------------

create or replace function public.tg_user_texts_sentences_gone()
returns trigger
language plpgsql
security definer -- clients have no DELETE; only the purge and the account deletion get here
set search_path = ''
as $$
begin
  delete from public.user_sentences s where s.text_id = old.id and s.user_id = old.user_id;
  return old;
end;
$$;

create trigger sentences_gone after delete on public.user_texts
  for each row execute function public.tg_user_texts_sentences_gone();

revoke all on function public.tg_user_texts_sentences_gone() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- cards
-- ---------------------------------------------------------------------------

alter table public.senses
  add column source_sentence_parts jsonb
    check (source_sentence_parts is null
      or (jsonb_typeof(source_sentence_parts) = 'object' and octet_length(source_sentence_parts::text) <= 20000));

comment on column public.senses.source_sentence_parts is
  'v0.7: the parts of source_sentence and source_sentence_tr ({k, parts}); private like the sentence.';

-- ---------------------------------------------------------------------------
-- a daily counter of its own for the card fill
-- ---------------------------------------------------------------------------

-- As ai_consume_feature (20261103000100) without the shared ai_usage counter: preparing all card
-- sentences once takes more requests than a day of reading, and neither may block the other.
-- p_with, p_sum: refused as well when this feature and p_with have p_sum calls together.
create or replace function public.ai_consume_own(
  p_user uuid, p_feature text, p_limit integer, p_with text, p_sum integer)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_used integer;
begin
  if p_user is null or p_feature is null or p_limit is null or p_limit < 1
     or p_with is null or p_sum is null or p_sum < 1 then
    raise exception 'invalid arguments' using errcode = '22023';
  end if;
  if (select coalesce(sum(calls), 0) from public.ai_feature_usage
      where user_id = p_user and day = v_day and feature in (p_feature, p_with)) >= p_sum then
    perform public.ops_event('ai_feature_limit', jsonb_build_object('feature', p_feature));
    return jsonb_build_object('allowed', false, 'used', p_sum, 'limit', p_sum);
  end if;
  insert into public.ai_feature_usage as u (user_id, day, feature, calls)
  values (p_user, v_day, p_feature, 1)
  on conflict (user_id, day, feature) do update
    set calls = u.calls + 1
    where u.calls + 1 <= p_limit
  returning calls into v_used;
  if v_used is null then
    perform public.ops_event('ai_feature_limit', jsonb_build_object('feature', p_feature));
    return jsonb_build_object('allowed', false, 'used', p_limit, 'limit', p_limit);
  end if;
  return jsonb_build_object('allowed', true, 'used', v_used, 'limit', p_limit);
end;
$$;

create or replace function public.ai_refund_own(p_user uuid, p_feature text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.ai_feature_usage set calls = greatest(calls - 1, 0)
  where user_id = p_user and feature = p_feature and day = (now() at time zone 'utc')::date
$$;

revoke all on function public.ai_consume_own(uuid, text, integer, text, integer) from public, anon, authenticated;
revoke all on function public.ai_refund_own(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_consume_own(uuid, text, integer, text, integer) to service_role;
grant execute on function public.ai_refund_own(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- the library's parts job (scripts/sentence-parts.ts)
-- ---------------------------------------------------------------------------

-- A text's sentences grow by about 0.5 KB each with their parts: the bound of 60,000 bytes was
-- made for sentences without them.
alter table public.graded_texts drop constraint graded_texts_sentences_check;
alter table public.graded_texts
  add constraint graded_texts_sentences_check check (
    jsonb_typeof(sentences) = 'array'
    and jsonb_array_length(sentences) between 1 and 160
    and pg_column_size(sentences) <= 150000);

-- The title's Turkish, written by the same job; clients before v0.7 never ask for it.
alter table public.graded_texts
  add column title_tr text check (title_tr is null or char_length(title_tr) between 1 and 300);
grant select (title_tr) on public.graded_texts to anon, authenticated;

-- Its Message Batches are kept next to the library's, as a stage of their own.
alter table public.graded_batches drop constraint graded_batches_stage_check;
alter table public.graded_batches
  add constraint graded_batches_stage_check check (stage in ('write', 'check', 'parts'));

-- What a request of the examples stage asked for: {custom_id: [lexicon_examples.id, ...]}.
-- Cleared when the batch is collected.
alter table public.graded_batches
  add column requests_map jsonb check (requests_map is null or jsonb_typeof(requests_map) = 'object');

-- ---------------------------------------------------------------------------
-- shared example sentences: parts (second stage of the job)
-- ---------------------------------------------------------------------------

-- Public content like the sentence itself. parts_tries: answers that did not hold; from 2 on the
-- sentence stays without parts.
alter table public.lexicon_examples
  add column parts jsonb check (
    parts is null or (jsonb_typeof(parts) = 'array' and octet_length(parts::text) <= 8000)),
  add column parts_tries smallint not null default 0 check (parts_tries between 0 and 9),
  -- The prompt that made (or could not make) them: another one asks again.
  add column parts_version text check (char_length(parts_version) between 1 and 40);

-- Same as 20261106000400, plus parts. Clients before v0.7 drop the key.
create or replace function public.lexicon_example_json(e public.lexicon_examples)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'sense_id', e.sense_id,
    'context', e.context,
    'level_band', e.level_band,
    'text_en', e.text_en,
    'span', to_jsonb(e.span),
    'translations', e.translations,
    'status', e.status,
    'updated_at', (extract(epoch from e.updated_at) * 1000)::bigint,
    'source', e.source,
    'attribution', e.attribution,
    'parts', e.parts
  )
$$;

revoke all on function public.lexicon_example_json(public.lexicon_examples) from public, anon;
grant execute on function public.lexicon_example_json(public.lexicon_examples) to authenticated, service_role;

-- Active examples with Turkish and without the parts of prompt p_version, only of meanings that
-- stand on somebody's cards. Says nothing about whose: the job never sees a user.
-- {rows: [{id, en, tr, tries}], total}; tries: answers of this prompt that did not hold.
create or replace function public.example_parts_targets(p_limit integer, p_version text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (
    select e.id, e.text_en, e.translations ->> 'tr' as tr,
      case when e.parts_version = p_version then e.parts_tries else 0 end as tries
    from public.lexicon_examples e
    where e.status = 'active'
      and (e.parts_version is distinct from p_version or (e.parts is null and e.parts_tries < 2))
      and pg_catalog.btrim(coalesce(e.translations ->> 'tr', '')) <> ''
      and e.sense_id in (
        select s.lexicon_sense_id from public.senses s
        where s.lexicon_sense_id is not null and s.deleted_at is null)
  ), page as (
    select * from t order by tries, id limit least(greatest(coalesce(p_limit, 1000), 0), 20000)
  )
  select jsonb_build_object(
    'total', (select count(*) from t),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'en', text_en, 'tr', tr, 'tries', tries) order by tries, id) from page), '[]'::jsonb))
$$;

-- p_items: [{id, en, tr, parts, tries}], at most 1000. Writes parts, tries and p_version only, and
-- only while the sentence and its Turkish are still the ones that were analysed. Returns the count.
create or replace function public.example_parts_set(p_items jsonb, p_version text)
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 1000 or p_version is null then
    raise exception 'p_items must be an array of at most 1000 items' using errcode = '22023';
  end if;
  update public.lexicon_examples e set
    parts = case when jsonb_typeof(i -> 'parts') = 'array' then i -> 'parts' end,
    parts_tries = (i ->> 'tries')::smallint,
    parts_version = p_version
  from jsonb_array_elements(p_items) i
  where e.id = (i ->> 'id')::uuid and e.text_en = i ->> 'en' and e.translations ->> 'tr' = i ->> 'tr';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.example_parts_targets(integer, text) from public, anon, authenticated;
revoke all on function public.example_parts_set(jsonb, text) from public, anon, authenticated;
grant execute on function public.example_parts_targets(integer, text) to service_role;
grant execute on function public.example_parts_set(jsonb, text) to service_role;

-- ---------------------------------------------------------------------------
-- the job's trial gate and its clock
-- ---------------------------------------------------------------------------

-- One row per model and trial on the golden set (scripts/lib/parts-golden.ts). The job writes
-- parts only while the newest row of its model and prompt says passed.
create table public.sentence_parts_trials (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  model text not null check (char_length(model) between 1 and 100),
  prompt_version text not null check (char_length(prompt_version) between 1 and 40),
  passed boolean not null,
  sentences integer not null check (sentences > 0),
  sound integer not null check (sound >= 0),
  -- Shares 0..1: parts as by hand; given translations the model left alone.
  parts_right numeric(5, 4) not null check (parts_right between 0 and 1),
  tr_untouched numeric(5, 4) not null check (tr_untouched between 0 and 1),
  exact integer not null check (exact >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  -- The sentences it did worst on: golden sentences only, no user text.
  worst jsonb not null default '[]'::jsonb check (octet_length(worst::text) <= 20000)
);
create index sentence_parts_trials_model on public.sentence_parts_trials (model, prompt_version, id desc);
alter table public.sentence_parts_trials enable row level security;
revoke all on table public.sentence_parts_trials from anon, authenticated;
grant select, insert on table public.sentence_parts_trials to service_role;

comment on table public.sentence_parts_trials is
  'v0.7: scores of the sentence-parts trial (decision 0095); the newest row of a model decides whether the job may write.';

-- Every hour: starts the workflow while the job has work under way (its last run said more, or
-- it never ran), otherwise once a night at 04:41 UTC for new texts and cards.
create or replace function public.sentence_parts_clock(p_now timestamptz default now())
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.job_runs;
begin
  select * into v_run from public.job_runs where job = 'sentence-parts';
  if v_run.job is not null
     and coalesce(v_run.details ->> 'more', 'false') <> 'true'
     and extract(hour from p_now at time zone 'utc') <> 4 then
    return 'idle';
  end if;
  return public.ops_dispatch('sentence-parts.yml', '{"job": "auto"}'::jsonb);
end;
$$;

revoke all on function public.sentence_parts_clock(timestamptz) from public, anon, authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('engapp-gh-sentence-parts', '41 * * * *', 'select public.sentence_parts_clock()');
  else
    raise notice 'pg_cron is not available: sentence-parts.yml keeps GitHub''s own schedule';
  end if;
exception when others then
  raise notice 'could not schedule the sentence-parts job with pg_cron (%)', sqlerrm;
end;
$$;

-- Read by scripts/ops-health.sh. A trial that did not pass fails the check for two days (an
-- e-mail to the owner), then stays a warning.
create or replace function public.ops_parts_health()
returns table (check_name text, status text, detail text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.job_runs;
  v_trial public.sentence_parts_trials;
begin
  select * into v_run from public.job_runs where job = 'sentence-parts';
  select * into v_trial from public.sentence_parts_trials
    where model = coalesce(v_run.details ->> 'model', model) order by id desc limit 1;
  check_name := 'sentence_parts';
  if v_run.job is null then
    status := 'info'; detail := 'the job has not run yet';
  elsif v_run.details ->> 'phase' = 'gate' and v_trial.id is not null and not v_trial.passed then
    status := case when v_trial.at > now() - interval '2 days' then 'fail' else 'warn' end;
    detail := 'trial not passed, nothing is written: ' || v_trial.model || ' got ' || round(100 * v_trial.parts_right)
      || ' % of the parts right and ' || v_trial.sound || ' of ' || v_trial.sentences || ' sentences sound';
  elsif v_run.details ->> 'phase' = 'no_key' then
    status := 'warn'; detail := 'the job cannot run: the repository secret ANTHROPIC_API_KEY is missing';
  else
    status := case when v_run.status = 'failed' then 'warn' else 'ok' end;
    detail := coalesce(v_run.details ->> 'phase', '?') || ': ' || coalesce(v_run.details ->> 'library_missing', '?')
      || ' library and ' || coalesce(v_run.details ->> 'examples_missing', '?') || ' example sentences without parts, '
      || coalesce(v_run.details ->> 'spent_usd', '?') || ' of ' || coalesce(v_run.details ->> 'cap_usd', '?') || ' USD this month';
  end if;
  return next;
end;
$$;

revoke all on function public.ops_parts_health() from public, anon, authenticated;
grant execute on function public.ops_parts_health() to service_role;

-- ---------------------------------------------------------------------------
-- registry
-- ---------------------------------------------------------------------------

insert into public.sync_tables (name, insert_only, conflict_key) values
  ('user_sentences', false, '(id)');
