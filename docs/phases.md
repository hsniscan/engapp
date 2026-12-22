# Phases

Where the product stands, release by release. The plan for v0.1 is `docs/plan-v0.1.md`; later
releases are described by their decision records in `docs/decisions/` (the "Decisions" column
gives the approximate range; each record names its release).
Current version: **0.7.0** (`package.json`).

## Releases

| Version | Name | Merged | Content | Decisions |
|---------|------|--------|---------|-----------|
| v0.1 | — | 2026-10-21 (#2) | Local data, review loop, home, stats, PWA and backup, Google sign-in and sync, text / PDF extraction with the shared lexicon | 0001–0009 |
| v0.2 | — | 2026-10-21 → 22 (#3 and the merges after it) | Extra study, word levels, level test, smart extraction, example sentences, word family, interests, decks and tags | 0010–0018 |
| v0.3 | — | 2026-10-22 (#8) | Anki import, mnemonics, load management, FSRS optimizer, retention stats, web push, leeches and confusables, weekly report | 0019–0028 |
| v0.4 | — | 2026-10-22 → 26 | Pictures (style, pipeline, review), Android app (Capacitor), share target, account deletion, Kelime Bankası | 0029–0042 |
| v0.5 | Yakala, Oku, Pekiştir | 2026-10-26 (#24) | Reader, article / photo / subtitle import, quick capture, graded library, daily story, study modes and dictation | 0043–0053 |
| v0.5.1 | Toparlama | 2026-10-27 (#27) | Five-place navigation, Add sheet, Keşfet feed, Bugün for the whole day, onboarding | 0054–0059 |
| v0.5.2 | Çam | 2026-11-02 (#28) | Review fixes and the redesign of every screen on the "Çam" design system; on-demand AI pictures and sentences removed; server hardening | 0060–0070 |
| v0.5.3 | Öğren ve doldur | 2026-11-06 (#31) | Study ladder and rescue path, first run, library audio and levels, example sentences and phrases | 0071–0077 |
| v0.6.0 | Gece | 2026-12-22 | Turkish-learner level corrections, daily study is word study only, deck session size, browser-review fixes; pictures removed; every screen in the "Gece" look, three places, two answers | 0078–0094 |
| v0.7.0 | Cümle | 2026-12-22 | Turkish of every text in its place, sentence parts coloured alike in both languages, "Cümle yapısı" practice, missing Turkish of card sentences | 0093, 0095 |

## Open

- v0.1 acceptance criterion 1 (14 consecutive days of real use) can only be confirmed by the
  owner; the other seven criteria are covered in `docs/qa-report.md`.
- Checks on a real phone: `docs/gercek-cihaz-kontrolu.md` (Turkish) /
  `docs/real-device-checklist.md`.
- Play Store listing material is in `docs/play-store/`; the contact e-mail in
  `.env.production` (`VITE_CONTACT_EMAIL`) is still empty.

## Work-package history (v0.1, v0.2)

The first two releases were planned as work packages. All of them shipped; the tables are kept
for reference.

| WP (v0.1) | Content |
|-----------|---------|
| İP0 | Repo, tooling, CI, docs, i18n, theme tokens |
| İP1 | Local data, ids, HLC, repositories, integrity |
| İP2 | Review loop, card types, manual add, home |
| İP3 | Streak panel, stats |
| İP4 | PWA, offline, backup/restore, CSV |
| İP5 | Google auth, sync |
| İP6 | AI extraction, lexicon, PDF |
| İP7 | Performance, a11y, polish, 14-day use |

| WP (v0.2) | Content | Decision |
|-----------|---------|----------|
| İP1 | Ekstra çalışma: extra new cards, practice rounds, tomorrow's reviews now | 0010 |
| İP2 | Word level data | 0012 |
| İP3 | Level test and continuous update | 0017 |
| İP4 | Smart extraction | 0018 |
| İP5 | Example sentences | 0013 |
| İP6 | Word family, roots, false friends, mnemonics | 0014, 0020 |
| İP7 | Interests and profile | 0015 |
| İP8 | Decks, tags, AI themes, Anki import | 0016, 0019 |
