# 0094 — The screens in "Gece": what moved, what went

Follows ADR 0092 (look, three places, two answers). That record decides the direction; this one
lists what changed on each screen while it was drawn again. No schema change.

## Context

The owner's rule is one thing per screen, few words, no decoration. Several v0.5 screens were
walls of cards: every number and action was always visible. Nothing a learner can do was to be
lost silently, so whatever left the first view is listed here with its new place.

## Decision

- **Kelimeler** (`/decks`): the word list is the page. "Tüm kelimelerim" (`/library`) is no longer
  a page of its own; its addresses redirect with their parameters. A row is the word, its meaning
  and its stage in a word. Moved: decks to the sheet "Destelerim"; stage, level, tag and card type
  filters and the sorting to "Süz ve sırala"; choosing words, tags, themes and import to "⋯"; the
  actions of a row to the word's sheet. A long word or deck name takes a second line.
- **Word sheet:** word, meaning, sentences, memory aids, level. Two buttons, "Düzenle" and
  "Biliyorum"; the rest is behind "⋯". The memory numbers and the cards are folded under "Hafıza".
- **Ekle:** one field that takes a word, a text, a list or a link, then the sources of a text as
  pills. The full form, ready decks, "Metin oluştur", Anki, CSV and the backup are behind "Diğer
  yollar". Several lines in the field are never taken for one term: lines of "word - meaning" are a
  list (`domain/addInput.ts`, kind `list`) and open `/import/csv` with the lines filled in; other
  lines are a text.
- **Study card:** the Turkish of an example sentence shows with the answer. The setting
  "Türkçesini hemen göster" is now **on until the user turns it off** (absent or null = on; a
  stored choice is kept both ways, `domain/examples.ts` `showsExampleTr`). It also covers
  "Örnek cümleler". Before the answer shows, no sheet over the card names the word: "Kartı
  düzenle" then offers only the meaning.
- **Session end:** a sentence instead of tiles. Gone: study time, the share remembered in
  reviews, the bars of the four ratings and the list of words that changed stage (now a count).
  The first 400 ms after the buttons appear ignore taps, so a double tap on the last "Bildim"
  does not leave the screen. Enter in an answer field is a key and always counts at once.
- **Profil:** name, where the words are kept, the streak in one line, then rows. The progress
  cards went to İlerleme.
- **İlerleme:** the same three tabs, each section one number and one drawing. The answer mix
  speaks of Bildim / Bilemedim.
- **Ayarlar:** the same sub-pages, grouped rows without icons, the current value at the right.
- **Reader:** the bar holds ✕, "Dinle" and "⋯"; the title stands on the page, and translation and
  reading settings are in "⋯". The word sheet shows word, meaning and two buttons; the sentence,
  other meanings and growing the selection are behind "Daha fazla".
- **Titles:** the serif is for page, sheet and dialog titles only; the title of a section is 16 px
  semibold Instrument Sans.
- **Everywhere:** no icon tiles, no lines around cards, a part of a count that is zero is left out
  ("10 yeni", not "0 tekrar · 10 yeni").
- **Code removed** with its last user: the old card faces (`CardFront`, `CardBack`), `FlipCard`,
  `ProgressRing`, `RatingButton`, `StatRow`, `StagePill`, `IconTile`, `Page`, the `rating-*` colours
  and the mock-up page `/dev/preview`.

## Why

The first view answers "what do I do now?"; numbers and tools are for the moment one looks for
them. The translation came to the front because the approved sample shows it, and because hiding
it cost a tap on every card; learners who want to try the sentence first keep the switch.

## Consequences

- Some actions are one tap further away (row actions, filters, imports).
- Someone who never touched the translation setting sees translations at once from now on.
- Component tests of the card go through the session's own card (`src/test/studyCard.tsx`).
