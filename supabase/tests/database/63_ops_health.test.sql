-- Backend health (20261103000400_ops_health.sql, decision 0060): ops_health() reports the
-- budgets, refusals, jobs and database size, fails on a refused shared-budget call, and is
-- closed to clients.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

set local role service_role;
select ok((select count(*) from public.ops_health() where check_name in ('text_budget', 'image_budget', 'db_size')) = 3,
  'the budgets and the database size are checked');
-- The shared Claude budget (image_budget, its old name) is not a picture budget (decision 0093).
select public.image_budget_reserve(8.5, 10, 'wordbank');
select results_eq(
  $$ select status, detail from public.ops_health() where check_name = 'image_budget' $$,
  $$ values ('info', '85 % of the monthly Claude budget of the content jobs used') $$,
  'the shared Claude budget is reported under what it is');
select is_empty($$ select check_name from public.ops_health() where detail ~* 'picture' $$, 'no check talks about pictures');
select is((select status from public.ops_health() where check_name = 'text_budget_refusals'), 'ok',
  'no refusals: ok');
select public.ops_event('text_budget_global_cap', '{"purpose": "story"}');
select is((select status from public.ops_health() where check_name = 'text_budget_refusals'), 'fail',
  'a call refused by the shared budget fails the check');
select public.text_budget_reserve(9, 10, 'graded', true);
select is((select status from public.ops_health() where check_name = 'text_budget'), 'warn',
  '90 % of the text budget is a warning');
select public.job_heartbeat('db-backup', 'ok', '{}'::jsonb);
select is((select status from public.ops_health() where check_name = 'job_db-backup'), 'ok',
  'a fresh backup heartbeat is ok');
-- The picture job is gone (decision 0091): 20261221000100 deletes its heartbeat, because any row
-- that stays in job_runs is reported for ever.
select is((select count(*)::int from public.ops_health() where check_name = 'job_images'), 0,
  'the removed picture job is not reported');
reset role;
insert into public.job_runs (job, status, last_run_at, last_ok_at)
  values ('old-job', 'ok', now() - interval '40 days', now() - interval '40 days');
set local role service_role;
select is((select status from public.ops_health() where check_name = 'job_old-job'), 'warn',
  'a row of a job that stopped running warns until it is deleted');

reset role;
set local role authenticated;
select throws_ok($$ select * from public.ops_health() $$, '42501', null, 'clients cannot read it');

select * from finish();
rollback;
