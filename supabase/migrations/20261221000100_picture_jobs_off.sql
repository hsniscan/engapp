-- Pictures are gone from the app (decision 0091). The database clock must stop starting the
-- deleted workflow images.yml (scheduled in 20261106000600_ops_dispatch.sql), and the job's last
-- heartbeat goes: ops_health() (20261103000400) reads every row of job_runs and would warn about
-- a job that never runs again every night. That one counter row is all that is deleted.
-- No user data and no picture is touched: lexicon_images, image_requests and the settings columns
-- stay until the owner decides to delete the pictures. image_budget_* stays for good: it is the
-- shared monthly Claude budget of every content job and text task.

do $$
declare
  j text;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    foreach j in array array['engapp-gh-images-nightly', 'engapp-gh-images-collect'] loop
      if exists (select 1 from cron.job where jobname = j) then
        perform cron.unschedule(j);
      end if;
    end loop;
  end if;
exception when others then
  raise notice 'could not unschedule the picture jobs (%)', sqlerrm;
end;
$$;

-- Exactly the picture job's row (scripts/img-batch.ts wrote it as 'images'); nothing to do on a
-- database where the job never ran.
delete from public.job_runs where job = 'images';
