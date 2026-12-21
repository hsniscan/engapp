-- Pictures are gone from the app (decision 0091). The database clock must stop starting the
-- deleted workflow images.yml (scheduled in 20261106000600_ops_dispatch.sql).
-- No data is touched: lexicon_images, image_requests and the settings columns stay until the
-- owner decides to delete the pictures. image_budget_* stays for good: it is the shared monthly
-- Claude budget of every content job and text task.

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
