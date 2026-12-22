# 0093 — Pictures and the picture system deleted from the server

## Context

Decision 0091 took the pictures out of the app and kept the server data, because deleting it cannot
be undone. On 2026-12-21 the owner approved the permanent deletion of the pictures and of the
whole system that made them.

## Decision

Migration `20261222000100_drop_pictures.sql`:

1. **Deleted:** the tables `lexicon_images` (29 MB), `image_requests`, `image_request_users`,
   `image_usage`, `image_feedback`; the columns `image_path`, `visualizability`, `visual_hint`,
   `visual_scored_at` of `lexicon_senses`; the 15 functions that worked on them; the cron job
   `engapp-purge-image-checks`; the limit `image_requests_per_day`; the index `senses_lexicon_live`,
   which only the picture queue and the picture policy used. No storage bucket was used.
2. **Rewritten:** `purge_usage_counters()` deleted from `image_usage` every night and would have
   failed; the update trigger of `lexicon_senses` named the dropped columns; `ops_health()` called
   the shared Claude budget "picture budget". The account deletion reads its tables from the
   catalog and needs no change.
3. **Kept:** `image_budget`, `image_budget_holds` and the four `image_budget_*` functions, the
   shared monthly Claude budget of the word bank, example and graded-library jobs. Renaming them
   would have to be released together with every job, for no gain. Also
   `settings.image_cards`, `settings.show_image_front`, the card type `image` and the users' rows
   in `content_feedback` / `user_content`: older app versions still sync them, and dropping them
   would lose rows. `app_admins` and `is_app_admin()`: no feature uses them now, but they are not
   picture data and v0.5.3 still asks. `cards` and `review_logs` are not touched.
4. **Reservations** of picture batches that were never collected are settled at their full amount,
   as `image_budget_release_stale()` does; their holds could not be found once `image_requests` is
   gone. The amount moves from reserved to spent, so the month's total does not change and no budget
   is freed: only collecting the batches first books their real, lower cost.
5. Every drop is explicit, without `cascade` or `if exists`: an unknown dependency stops the deploy.
   `lock_timeout` is 5 seconds, so a busy `auth.users` fails the deploy cleanly (run it again).

## Consequences

- **Release order.** Merge this only after the app version without pictures is live, and after the
  steps "Before merging" of decision 0091 (collect the last picture batches).
- **An installed v0.5.3** keeps syncing: its picture download is a separate request. That request
  now fails with "no such table", the app catches it and keeps the pictures already on the
  device; new words get none. It tries again after each sync and every 30 minutes and writes
  `images.fetch` into its error log each time, so `client_errors_24h` in the health check may rise
  (at most 20 rows per user and day) until the devices update. These rows can use up the user's
  20 a day, so other errors of someone still on v0.5.3 may go unreported that day. The admin's
  review page shows its load error.
- **No way back.** The deploy takes an encrypted backup right before the migration; copies with the
  pictures expire after 56 days at most, because the nightly backup now removes old copies of every
  kind; until now only the next migration removed pre-migration copies
  (`docs/runbook-backup-restore.md`).
