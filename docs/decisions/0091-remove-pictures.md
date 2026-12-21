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
   `data/pictureCards.ts` `retirePictureCards` at start-up and after a sync. It also stores
   `settings.image_cards = false`, so a device on an older version does not make them again. The
   study queue leaves them out in any case. Review logs are never touched (AGENTS.md rule 5).
4. **Legacy fields stay readable.** The card type, `settings.image_cards`,
   `settings.show_image_front`, `user_content` kinds `image_choice` / `image_feedback` and
   `content_feedback` rows with target `image` still sync in and sit in backups. Rejecting them
   would lose rows or break a restore.
5. **Jobs.** `images.yml`, `scripts/img-*.ts`, the prompts, the checks and the SVG sanitizer are
   deleted. Migration `20261221000100_picture_jobs_off.sql` stops the database clock from
   starting the deleted workflow. The helpers other jobs share moved to `claude-models.ts`,
   `claude-client.ts`, `claude-message.ts` and `scripts/lib/batch-api.ts`, `claude-env.ts`.
6. **Server data is kept for now.** `lexicon_images`, `image_requests`, the review functions and
   the settings columns are not dropped: deleting the pictures cannot be undone, so it needs the
   owner's separate yes. `image_budget_*` stays for good; it is the shared Claude budget.

## Consequences

- An older app version keeps showing the pictures it can still read until it updates.
- Mnemonics of type "image" ("Göz önünde canlandır") are text and stay. Text from a photo (OCR)
  is unrelated and stays.
