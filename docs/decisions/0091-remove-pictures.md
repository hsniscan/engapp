# 0091 — Pictures removed from the app

## Context

On 2026-12-21 the owner asked to remove the picture system completely: no pictures on word cards
(ADR 0029–0032, 0036, 0061). The nightly picture job was also the largest single cost on the
shared monthly Claude budget (its own ceiling was 50 USD).

## Decision

1. **App.** Pictures are gone from every card face, the word detail, the leech sheet, the reader,
   the quick sheet, Gelişim, the settings and the admin review screen, with the background
   download and `src/features/images`, `src/features/imageReview`, `src/ai/image.ts`,
   `src/domain/images.ts`, `src/domain/imageCards.ts`.
2. **Device.** Dexie v46 drops the `images` cache and its fetch mark.
3. **Picture cards** ("Görselden hatırlama", `card_type 'image'`) are tombstoned by
   `data/pictureCards.ts`. It also stores `settings.image_cards = false`, so a device on an older
   version does not make them again. That rewrites the settings row, which merges as one row by
   its HLC, and a sync pushes before it pulls: a linked device therefore does it only after a
   successful sync (`retirePictureCards`), or a device closed for a week would overwrite newer
   settings. Data without an account does it at start-up and after a restore
   (`retireGuestPictureCards`). The study queue, practice and hands-free rounds leave the cards
   out in any case. Review logs are never touched (AGENTS.md rule 5).
4. **Legacy fields stay readable.** The card type, `settings.image_cards`,
   `settings.show_image_front`, `user_content` kinds `image_choice` / `image_feedback` and
   `content_feedback` rows with target `image` still sync in and sit in backups. Rejecting them
   would lose rows or break a restore.
5. **Jobs.** `images.yml`, `scripts/img-*.ts`, the prompts, the checks and the SVG sanitizer are
   deleted. Migration `20261221000100_picture_jobs_off.sql` stops the database clock from
   starting the deleted workflow and deletes the job's heartbeat row, which `ops_health()` would
   report as late for ever. The deploy no longer fills `app_admins`; `APP_ADMIN_USER_ID` stays for
   the owner's share of the text budget (decision 0077). The helpers other jobs share moved to `claude-models.ts`,
   `claude-client.ts`, `claude-message.ts` and `scripts/lib/batch-api.ts`, `claude-env.ts`.
6. **Server data is kept for now** (the owner gave that yes afterwards: ADR 0093 deletes it)**.** `lexicon_images`, `image_requests`, the review functions and
   the settings columns are not dropped: deleting the pictures cannot be undone, so it needs the
   owner's separate yes. `image_budget_*` stays for good; it is the shared Claude budget.

## Consequences

- An older app version keeps showing the pictures it can still read until it updates.
- Mnemonics of type "image" ("Göz önünde canlandır") are text and stay. Text from a photo (OCR)
  is unrelated and stays.

## Before merging

- **Collect the last picture batches.** A batch in flight holds a reservation on the shared
  Claude budget that only the deleted `collect` step settles (`image_budget_release_stale` skips
  purpose `batch`), so what is left would block that month's budget for the other jobs. On
  `main`, set the repository variable `IMAGE_BULK` to `false` (or the nightly run at 01:30 UTC
  sends new batches), then run **Picture jobs** with job `collect` until
  `select count(*) from public.image_requests where state = 'submitted';` is 0. The graded
  library's own holds also have purpose `batch`: leave them.
- **Dexie versions 43–45 are never used.** They were reserved for v0.5.3 and skipped; a device on 46
  would never run an upgrade given one of those numbers. The next schema change is 47.
