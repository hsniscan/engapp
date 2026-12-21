-- The pictures and everything that made them leave the server (decision 0093). The owner approved
-- the permanent deletion on 2026-12-21; the app stopped using them in decision 0091.
--
-- RELEASE ORDER: only after the app version without pictures is live. An app that still asks for
-- lexicon_images gets an error it swallows; its sync does not touch anything dropped here.
--
-- Deleted   tables   lexicon_images, image_requests, image_request_users, image_usage, image_feedback
--           columns  lexicon_senses.image_path, visualizability, visual_hint, visual_scored_at
--           the functions, the nightly purge and the request limit that worked on them
-- Kept      image_budget, image_budget_holds, image_budget_*(): the shared monthly Claude budget of
--             the word bank, example and graded-library jobs, under its old name
--           settings.image_cards / show_image_front, cards.card_type 'image', content_feedback and
--             user_content rows about pictures: installed older versions still sync them
--           review_logs and cards: not touched
--
-- Every drop is explicit and without CASCADE or IF EXISTS: something unknown that still depends
-- on one of these objects, or a database that differs from the migrations, must fail here.

-- Dropping a table with a foreign key to auth.users locks auth.users, and sign-ins queue behind a
-- lock that waits. Give up after 5 seconds: the whole file rolls back and the deploy can be run
-- again. `supabase db push` runs a file as one implicit transaction, so `set local` holds until its
-- end (Postgres only warns that there is no BEGIN); with psql use --single-transaction.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. the nightly picture jobs (the two GitHub ones went in 20261221000100; again in case that
--    step only raised its notice)
-- ---------------------------------------------------------------------------

do $$
declare
  j text;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    foreach j in array array['engapp-purge-image-checks', 'engapp-gh-images-nightly', 'engapp-gh-images-collect'] loop
      if exists (select 1 from cron.job where jobname = j) then
        perform cron.unschedule(j);
      end if;
    end loop;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. budget reservations of picture batches that were never collected
--    Only image_requests.hold_id knows them, and image_budget_release_stale() skips 'batch'
--    holds, so once that table is gone nobody could settle them. Each moves from reserved to
--    spent at its full amount, as image_budget_release_stale() does: the real cost is unknown.
--    The month's total (spent + reserved) does not change, so this frees no budget; it only
--    leaves no hold behind that looks like a running batch. Other jobs' holds stay.
-- ---------------------------------------------------------------------------

do $$
declare
  h record;
begin
  for h in
    select b.id, b.amount_usd from public.image_budget_holds b
    where b.id in (select r.hold_id from public.image_requests r where r.hold_id is not null)
  loop
    perform public.image_budget_settle(h.id, h.amount_usd);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. functions that stay but mention what goes
-- ---------------------------------------------------------------------------

-- As 20261026001020_usage_purge.sql, without image_usage.
create or replace function public.purge_usage_counters(p_days integer default 90)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cutoff date := (now() at time zone 'utc')::date - greatest(p_days, 1);
  v_tts integer;
begin
  delete from public.tts_usage where day < v_cutoff;
  get diagnostics v_tts = row_count;
  return jsonb_build_object('tts_usage', v_tts);
end;
$$;

revoke all on function public.purge_usage_counters(integer) from public, anon, authenticated;
grant execute on function public.purge_usage_counters(integer) to service_role;

-- As 20261103000400_ops_health.sql; only the wording of the image_budget row changed: it is the
-- shared Claude budget, not a picture budget. The check keeps its name (scripts/ops-health.sh
-- prints name, status and detail as they are).
create or replace function public.ops_health()
returns table (check_name text, status text, detail text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_pct numeric;
  v_n bigint;
  v_size bigint;
  r record;
begin
  -- Monthly budgets.
  select case when b.cap_usd > 0 then round(100 * (b.spent_usd + b.reserved_usd) / b.cap_usd) end
  into v_pct from public.text_budget b where b.month = v_month;
  check_name := 'text_budget'; detail := coalesce(v_pct, 0) || ' % of the monthly text budget used';
  status := case when coalesce(v_pct, 0) >= 100 then 'fail' when v_pct >= 80 then 'warn' else 'ok' end;
  return next;

  select case when b.cap_usd > 0 then round(100 * (b.spent_usd + b.reserved_usd) / b.cap_usd) end
  into v_pct from public.image_budget b where b.month = v_month;
  check_name := 'image_budget'; detail := coalesce(v_pct, 0) || ' % of the monthly Claude budget of the content jobs used';
  status := case when coalesce(v_pct, 0) >= 100 then 'warn' when v_pct >= 80 then 'info' else 'ok' end;
  return next;

  select count(*) into v_n from public.ops_events
  where kind = 'text_budget_global_cap' and at > now() - interval '1 day';
  check_name := 'text_budget_refusals'; detail := v_n || ' AI calls refused in the last day because the shared text budget was used up';
  status := case when v_n > 0 then 'fail' else 'ok' end;
  return next;

  select count(*) into v_n from public.ops_events
  where kind = 'text_budget_user_cap' and at > now() - interval '1 day';
  check_name := 'text_budget_user_caps'; detail := v_n || ' AI calls refused in the last day by a user''s monthly share';
  status := case when v_n > 50 then 'warn' when v_n > 0 then 'info' else 'ok' end;
  return next;

  select count(*) into v_n from public.ops_events
  where kind in ('ai_daily_limit', 'ai_feature_limit') and at > now() - interval '1 day';
  check_name := 'ai_daily_limits'; detail := v_n || ' AI calls refused in the last day by the daily limits';
  status := case when v_n > 200 then 'warn' when v_n > 0 then 'info' else 'ok' end;
  return next;

  select count(*) into v_n from public.text_budget_holds
  where not batch and created_at < now() - interval '1 hour';
  check_name := 'stale_text_holds'; detail := v_n || ' text budget holds older than an hour (pg_cron should release them)';
  status := case when v_n > 0 then 'warn' else 'ok' end;
  return next;

  -- Nightly jobs (scripts/lib/heartbeat.ts and db-backup.sh write job_runs).
  for r in select j.job, j.status as st, j.last_ok_at from public.job_runs j order by j.job loop
    check_name := 'job_' || r.job;
    detail := 'last good run ' || coalesce(to_char(r.last_ok_at at time zone 'utc', 'YYYY-MM-DD HH24:MI') || ' UTC', 'never')
      || ', last status ' || r.st;
    status := case
      when r.last_ok_at is null or r.last_ok_at < now() - interval '3 days' then
        case when r.job = 'db-backup' then 'fail' else 'warn' end
      when r.last_ok_at < now() - interval '36 hours' then 'warn'
      else 'ok' end;
    return next;
  end loop;

  -- pg_cron (purges, push reminders, the budget job).
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    execute 'select count(*) from cron.job_run_details where status = ''failed'' and start_time > now() - interval ''1 day'''
    into v_n;
    check_name := 'pg_cron'; detail := v_n || ' failed pg_cron runs in the last day';
    status := case when v_n > 0 then 'fail' else 'ok' end;
    return next;
  end if;

  -- Database size (Supabase Free: 500 MB, read-only beyond).
  v_size := pg_catalog.pg_database_size(pg_catalog.current_database());
  check_name := 'db_size'; detail := (v_size / 1048576) || ' MB';
  status := case when v_size > 450 * 1048576 then 'fail' when v_size > 350 * 1048576 then 'warn' else 'ok' end;
  return next;

  -- Lexicon moderation (decision 0060).
  select count(*) into v_n from public.lexicon_terms where needs_review;
  check_name := 'lexicon_review'; detail := v_n || ' new lexicon terms outside the reference lists to look at';
  status := case when v_n > 0 then 'info' else 'ok' end;
  return next;
end;
$$;

revoke all on function public.ops_health() from public, anon, authenticated;
grant execute on function public.ops_health() to service_role;

-- ---------------------------------------------------------------------------
-- 4. functions of the picture pipeline
-- ---------------------------------------------------------------------------

drop function public.purge_image_checks(integer, integer);
drop function public.image_review_decide(uuid, text, text);
drop function public.image_review_queue(integer);
drop function public.image_request(uuid);
drop function public.image_requeue_watercolour();
drop function public.image_queue_auto(integer, integer);
drop function public.image_visual_pending(integer);
drop function public.image_visual_set(jsonb);
drop function public.image_sense_priorities();
drop function public.image_auto_priority(boolean, integer, boolean, numeric, boolean);
drop function public.image_sense_inputs(uuid[]);
drop function public.image_user_has_sense(uuid, uuid);
drop function public.image_insert(jsonb);
drop function public.image_consume(uuid, integer);

-- ---------------------------------------------------------------------------
-- 5. tables (children first; their indexes, policies and triggers go with them)
-- ---------------------------------------------------------------------------

drop table public.image_feedback;
drop table public.image_request_users;
drop function public.tg_image_request_users_cap();
drop table public.image_requests;
drop table public.image_usage;
drop table public.lexicon_images;

delete from public.sync_limits where name = 'image_requests_per_day';

-- ---------------------------------------------------------------------------
-- 6. columns of the shared senses
--    The update trigger named three of them (20261025000200). Same rule without them: an update
--    that changes nothing does not make every device pull the sense again. Dropping a column
--    fires no trigger, so no sense is re-stamped.
-- ---------------------------------------------------------------------------

drop trigger stamp_lexicon_row_update on public.lexicon_senses;

drop index public.lexicon_senses_visual_pending;
alter table public.lexicon_senses
  drop column image_path,
  drop column visualizability,
  drop column visual_hint,
  drop column visual_scored_at;

create trigger stamp_lexicon_row_update before update on public.lexicon_senses
  for each row
  when (
    (pg_catalog.to_jsonb(old) - 'server_seq') is distinct from (pg_catalog.to_jsonb(new) - 'server_seq')
  )
  execute function public.tg_stamp_lexicon_row();

-- "Senses in anyone's cards" was only asked by the picture queue and the review policy.
drop index public.senses_lexicon_live;

-- ---------------------------------------------------------------------------
-- 7. what the kept leftovers are
-- ---------------------------------------------------------------------------

comment on table public.image_budget is
  'The shared monthly Claude budget of the content jobs (word bank, examples, graded library). The name is from the removed picture jobs (decision 0093).';
comment on table public.image_budget_holds is
  'Reservations on image_budget: one per model call or batch, settled with the real cost.';
comment on column public.settings.show_image_front is
  'Legacy (pictures removed, decisions 0091 and 0093): only kept because older app versions sync it.';
comment on column public.settings.image_cards is
  'Legacy (pictures removed, decisions 0091 and 0093): only kept because older app versions sync it; false stops them from making picture cards.';
