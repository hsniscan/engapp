-- The picture system is gone from the server (20261222000100_drop_pictures.sql, decision 0093):
-- no table, column, function, policy, limit or scheduled job of it is left, nothing left refers to
-- it, and what other jobs and older app versions use still works: the shared Claude budget, the
-- lexicon and its sync stamps, the legacy settings columns and card type.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- ---------------------------------------------------------------- everything is gone
select bag_eq(
  $$ select c.relname::text from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') and c.relname ~ 'image' $$,
  array['image_budget', 'image_budget_holds'],
  'only the shared budget tables are left');
select bag_eq(
  $$ select p.proname::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'image|visual|picture' $$,
  array['image_budget_reserve', 'image_budget_settle', 'image_budget_release_stale', 'image_budget_status'],
  'only the shared budget functions are left');
select bag_eq(
  $$ select table_name || '.' || column_name from information_schema.columns
      where table_schema = 'public' and column_name ~ 'image|visual' $$,
  array['settings.image_cards', 'settings.show_image_front'],
  'only the two legacy settings columns are left');
-- plpgsql bodies are not checked when a table goes: look for the names in every function.
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.prosrc ~ 'lexicon_images|image_request|image_usage|image_feedback|image_path|visual_|visualizability|purge_image' $$,
  'no function body refers to a dropped object');
select is_empty(
  $$ select tgname::text from pg_trigger where not tgisinternal and pg_get_triggerdef(oid) ~ 'visual|image' $$,
  'no trigger refers to one');
select is_empty(
  $$ select policyname::text from pg_policies where schemaname = 'public' and (policyname ~* 'image' or qual ~ 'image') $$,
  'no policy refers to one');
select hasnt_index('public', 'senses', 'senses_lexicon_live', 'the picture queue''s index is gone');
select is_empty($$ select name from public.sync_limits where name ~ 'image' $$, 'the picture request limit is gone');
select is_empty($$ select job from public.job_runs where job = 'images' $$, 'no heartbeat of the picture job');

create function pg_temp.picture_cron_jobs() returns bigint language plpgsql as $f$
declare
  n bigint := 0;
begin
  if to_regclass('cron.job') is not null then
    execute $q$ select count(*) from cron.job where command ~ 'image' or jobname ~ 'image' $q$ into n;
  end if;
  return n;
end;
$f$;
select is(pg_temp.picture_cron_jobs(), 0::bigint, 'pg_cron runs no picture job');

-- ---------------------------------------------------------------- the shared lexicon
insert into auth.users (id, email, aud, role) values
  ('93939393-9393-4393-8393-939393939301', 'p93@test.local', 'authenticated', 'authenticated');
set local role service_role;
create temporary table lex as select (public.lexicon_upsert('[
  {"lemma":"Pgninethree","lemma_norm":"pgninethree","term_type":"word","pos":"noun","gloss_en":"a test word","gloss_key":"test word","meaning_tr":"deneme","ipa":null,"model":"test"}
]'::jsonb) -> 0 ->> 'sense_id')::uuid as sense;
grant select on lex to public;
create temporary table seq0 as select server_seq from public.lexicon_senses where id = (select sense from lex);
update public.lexicon_senses set meaning_tr = meaning_tr where id = (select sense from lex);
select is((select server_seq from public.lexicon_senses where id = (select sense from lex)), (select server_seq from seq0),
  'an update that changes nothing keeps server_seq (no device pulls again)');
update public.lexicon_senses set ipa = '/x/' where id = (select sense from lex);
select ok((select server_seq from public.lexicon_senses where id = (select sense from lex)) > (select server_seq from seq0),
  'a real change is stamped');
reset role;
insert into public.notes (id, user_id, term, term_norm, term_type, created_at, updated_at, hlc) values
  ('93000000-0000-4000-8000-000000000001', '93939393-9393-4393-8393-939393939301', 'Pgninethree', 'pgninethree', 'word', 1, 1, '001761000000000:00000:devt');
insert into public.senses (id, user_id, note_id, sense_no, lexicon_sense_id, meaning_tr, created_at, updated_at, hlc)
select '93000000-0000-4000-8000-000000000002', '93939393-9393-4393-8393-939393939301', '93000000-0000-4000-8000-000000000001',
  1, sense, 'deneme', 1, 1, '001761000000000:00000:devt' from lex;

-- ---------------------------------------------------------------- a client, also an old one
set local request.jwt.claims to '{"sub":"93939393-9393-4393-8393-939393939301","role":"authenticated"}';
set local request.jwt.claim.sub to '93939393-9393-4393-8393-939393939301';
set local role authenticated;
select is(jsonb_array_length(public.lexicon_pull(0, 500) -> 'rows'), 1, 'lexicon_pull works');
select is(jsonb_array_length(public.lexicon_get(array[(select sense from lex)])), 1, 'lexicon_get works');
-- What v0.5.3 asked for: a plain error the app catches; its sync is a different call.
select throws_ok($$ select id, sense_id, status from public.lexicon_images $$, '42P01', null, 'an old app gets "no such table"');
select is(public.sync_push('[
  {"table": "settings", "op": "upsert", "payload": {"id": "settings", "daily_new_limit": 10, "request_retention": 0.9,
    "timezone": "Europe/Istanbul", "day_start_hour": 4, "theme": "system", "voice": "en-US", "level": "B1", "fsrs_params": null,
    "last_backup_at": null, "image_cards": true, "show_image_front": true, "created_at": 1, "updated_at": 1, "deleted_at": null,
    "hlc": "001761000000000:00001:devp"}},
  {"table": "cards", "op": "upsert", "payload": {"id": "93000000-0000-4000-8000-000000000003",
    "note_id": "93000000-0000-4000-8000-000000000001", "sense_id": "93000000-0000-4000-8000-000000000002", "card_type": "image",
    "due": 0, "stability": 0, "difficulty": 0, "elapsed_days": 0, "scheduled_days": 0, "reps": 0, "lapses": 0, "learning_steps": 0,
    "state": 0, "last_review": null, "suspended": false, "unlocked": false, "created_at": 1, "updated_at": 1, "deleted_at": null,
    "hlc": "001761000000000:00001:devp"}}
]'::jsonb) -> 'rejected', '[]'::jsonb, 'and still syncs its settings and picture cards');
select ok((select image_cards and show_image_front from public.settings), 'with both legacy settings stored');
select throws_ok($$ select public.image_budget_reserve(1, 1000, 'wordbank') $$, '42501', null, 'clients cannot reserve budget');
select throws_ok($$ select * from public.image_budget $$, '42501', null, 'or read it');
select throws_ok($$ select * from public.app_admins $$, '42501', null, 'clients cannot read app_admins');
select throws_ok($$ insert into public.app_admins values ('93939393-9393-4393-8393-939393939301') $$, '42501', null,
  'or make themselves admin');
select is(public.is_app_admin(), false, 'is_app_admin() still answers (an old app asks at start-up)');

-- ---------------------------------------------------------------- the shared Claude budget
reset role;
set local role service_role;
create temporary table h as select public.image_budget_reserve(30, 80, 'batch') as a, public.image_budget_reserve(40, 80, 'check') as b;
select ok((select a is not null and b is not null from h), 'reservations under the cap pass');
select is(public.image_budget_reserve(10.000001, 80, 'wordbank'), null, 'a reservation over the cap is refused');
select is(public.image_budget_reserve(100, 80, 'wordbank'), null, 'one larger than the cap is refused');
select lives_ok($$ select public.image_budget_settle((select a from h), 2.5) $$, 'settle with the real cost');
select is((public.image_budget_status() ->> 'spent_usd')::numeric, 2.5, 'spent is the real cost');
select is((public.image_budget_status() ->> 'reserved_usd')::numeric, 40::numeric, 'the other hold is still reserved');
select is(public.image_budget_release_stale('-1 second'::interval), 1, 'stale holds are released');
select is((public.image_budget_status() ->> 'spent_usd')::numeric, 42.5, 'counted in full, on the safe side');
select is(public.purge_usage_counters(90), '{"tts_usage": 0}'::jsonb, 'the nightly usage purge works without the picture counter');

select * from finish();
rollback;
