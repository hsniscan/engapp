# Engapp design system: "Gece"

Engapp is a calm study tool for Turkish speakers learning English: a good notebook, not a game.
The look and the flow come from ADR 0092; what moved on each screen is in ADR 0094.

Source of truth is the code: `src/ui/` (components), `src/ui/tokens/tokens.css` (colours),
`src/ui/tokens/fonts.css` (fonts), `src/index.css` (type, radii, elevation, motion). Every
component is on `/dev/ui` in dev builds.

## 1. Principles

1. **One thing to do per screen.** One headline, one main button, then quiet lines. Numbers and
   tools wait one step behind.
2. **The English is the star.** English words and sentences are set in Newsreader; the app speaks
   in Instrument Sans.
3. **Fields, not frames.** Things are grouped by a pale field or by space. No outlines, no icon
   tiles, no pictures, no decoration.
4. **One night-blue block at most** per screen: Bugün's card, the end of a session, or a filled
   button.
5. **No green, no traffic lights.** Success is blue. Red is for errors and deleting, ochre for
   warnings. Colour never carries a meaning alone.
6. **Few words**, in sentence case. What is zero is left out.

## 2. Identity

### Palette

Each colour is written once as `light-dark(light, dark)`. Use the tokens, never a hex value.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ffffff` | `#0f1424` | page |
| `surface` | `#f1f4fa` | `#181f35` | pale field, card |
| `surface-raised` | `#ffffff` | `#1f2742` | sheet, dialog, menu |
| `field` | `#eaeff8` | `#263050` | input, chip, quiet button |
| `ink` | `#1b2547` | `#dde4fb` | headlines, English words, meanings on a card |
| `fg` · `fg-muted` · `fg-subtle` | `#141a2e` · `#4e566f` · `#59617b` | `#e8ebf5` · `#abb3cc` · `#969fbc` | text and running sentences · secondary · hints |
| `accent` | `#1b2547` | `#4a60b0` | main button, chosen pill |
| `accent-soft` · `accent-text` | `#dbe2f4` · `#26366e` | `#26315a` · `#b4c1f2` | tonal button, marked word · links |
| `hero` | `#1b2547` | `#202b55` | the night block (`hero-fg`, `hero-muted`, `hero-action` on it) |
| `border` | `#dbe2f0` | `#2a3452` | hairline between rows, nothing else |
| `success` · `warn` · `danger` | blue · ochre · red | same | status, each with `-text` and `-soft` |

### Stage scale

One blue ramp, light to deep: Yeni · Öğreniyor · Pekişiyor · Öğrenildi · Kalıcı (`stage-*`,
`src/ui/stage-scale.ts`, drawn by `StageBar`). In lists the stage is a word, not a badge.
A studied day is `heat-completed` everywhere. Chart bars are `chart-bar`.

### Typography

Newsreader (400, opsz) for titles and English; Instrument Sans (400, 500, 600) for the rest.

| Class | Size | Use |
| --- | --- | --- |
| `text-page` / `text-page-lg` | 40 / 48 | h1 on phones / from 768 px, serif |
| `text-sheet` | 32 | title of a sheet, or of a screen that has no other title, serif |
| `text-heading` | 26 | title of a dialog, serif |
| `text-word` | 23 | English word in a list, serif |
| `text-reading` | 21 | reader text, serif |
| `text-title` · `text-lead` · `text-body` | 20 · 17 · 16 | meaning in a list · large button, intro · text and section titles |
| `text-ui` · `text-meta` · `text-caption` | 15 · 13 · 12 | rows and buttons · small notes · badges |
| `text-display` · `text-numeral` | 56 · 48 | key number of İlerleme |

- The serif is for the title of a page, a sheet or a dialog, and for English. The title of a
  section inside them is `text-body` semibold (16 px, Instrument Sans).
- Running English sentences are serif italic with the word marked (`Sentence` in
  `features/review/CardFaces.tsx`), the user's own ones too. The reader's text stands upright.
- No tracked capitals. Sizes are in rem and hold at 160 % text size.

### Radii, elevation, spacing, motion

- Radii: `control` 22 (inputs, menu rows) · `inner` 20 · `card` 28 · `sheet` and `3xl` 36 · `4xl` 40
  (Bugün's block, Ekle) · `full` for buttons and chips. One-off values are not used.
- Shadows only on what floats: menus (`e3`), sheets (`shadow-sheet`), toasts.
- Page gutter 16 / 24 / 40 px (phone, 640, 1024). Text sits 8 px further in than the fields
  below it, so titles and the text inside rows line up. `--page-wide` 64rem, `--page-reading` 40rem.
- Motion: 120 ms for a press, 280 ms for a page or face, 520 ms at most; only short fades with
  `prefers-reduced-motion`.
- Icons: line icons, only where a word would not do (close, speaker, menu, search, chevron).

## 3. Components (`@/ui`)

| Component | What it is |
| --- | --- |
| `PageFrame`, `TabHeader` | the one page header: back link, serif h1, one line, actions |
| `SectionHeader`, `Eyebrow` | section title with an optional action; the small label |
| `Button` | pill. `primary` (one per region), `tonal`, `secondary`, `ghost`, `danger`; 36 / 48 / 60 px, hit area at least 44 |
| `IconButton`, `Chip`, `ChipRow` | round button; filter or quick choice, the chosen one night blue |
| `Tabs`, `SegmentedControl` | sections of one page as pills; one choice of 2–3 in a form |
| `Card` | pale field, 28 px corners, no line |
| `ListGroup`, `ListRow` | rows on a field or (`plain`) on the page: title, description, value, chevron. Text wraps; no icons |
| `TextField`, `TextArea`, `Select`, `Switch`, `Checkbox`, `Slider` | pale fields without a line; a 2 px border shows focus and errors |
| `Dialog`, `Sheet` | bottom sheet on phones, centred dialog from 640 px; round ✕ |
| `DropdownMenu`, `Tooltip` | floating, `surface-raised` |
| `toast`, `toast.undo` | dark strip above the tab bar, or above a screen's own bottom bar (`--toast-bottom`). The action goes under the text when there is no room |
| `EmptyState` | headline, one line, one button: empty, offline and error alike |
| `StageBar`, `BarChart`, `HeatStrip`, `StatTile`, `ProgressBar` | the drawings of İlerleme and the study bar |
| `Skeleton`, `Spinner`, `SyncStatus`, `Badge`, `Kbd`, `Term`, `Logo` | small parts |

**Shell.** Phones: a floating pill with Bugün, Kelimeler, Oku and the round (+) beside it. From
768 px: a side rail with the same places, Ekle and Profil. Study, practice, the reader and the
level test have no navigation, only a round ✕.

## 4. Screens

Every page inside the shell has the same left edge and outer frame (`PageFrame`; Bugün and /auth
draw the same one). `width="reading"` (40rem) is the content column; only lists and grids
(Kelimeler, a deck, İlerleme) use `width="wide"` and run to the end of the frame. The study
session, the level test and the reader are outside the shell and centred.

### 4.1 Bugün (`/`)

The date and the profile button, then the night block: "Bugün 24 kelime", "16 tekrar, 8 yeni",
the time, one white pill. Below it quiet lines: at most one note, the text to read, last week's
report until it is opened, "Başka türlü çalış", the week's streak and the day's goal. When the day
is done: "Biraz daha çalış". When only learning steps wait: "Beklerken". No words yet: three steps.

### 4.2 Çalış (`/study`, `/study/more`)

The daily word study on one field with the button; Üretim, Boşluk doldurma and Dikte as rows under
"Ekstra çalışma". `/study/more`: extra new cards, a practice round, listening, tomorrow's cards.

### 4.3 Study card

A round ✕, the progress bar, "7 / 24", undo and the menu. No frame and nothing above the word.

- **Question.** Starts about 105 px under the bar, less on short screens and at large text. The
  word up to 66 px (`review/termFit.ts`), one round speaker, IPA and part of speech, the sentence
  in italic 23 px. Üretim shows the meaning in the word's place; Boşluk and Dikte the sentence
  with a line for the missing word.
- **Answer.** The question keeps its place. Under it one pale field, 36 px corners: the meaning and
  the Turkish of the sentence (behind a tap only if the user chose that), or the result of a check
  with the right word, its meaning and what the learner wrote. "Senin örneğin", the mnemonic and
  "Örnek cümleler" follow.
- **Foot.** One 64 px pill "Cevabı göster", then "Bilemedim" / "Bildim", or one "Devam" after a
  check. Typed answers: a pill field with "Kontrol et". Helps are quiet text buttons.
- A tap within 400 ms of a new face is ignored (`domain/tapGuard.ts`); keys are not.
- Before the answer shows, neither the menu's sheets nor their titles name the word.

### 4.4 Session end

The whole screen is the night block. "Bugünlük bu kadar" only when nothing is left today,
"Şimdilik bu kadar" when words are left or waiting, "Bu tur bitti" for a deck, another study mode
or tomorrow's cards (`domain/sessionResult.ts`). Then how many words were remembered, what comes
next, one quiet line, "Bugün zorlayanlar" (at most 5) and one white pill. Practice ends on the
same screen (`review/EndScreen.tsx`).

### 4.5 Kelimeler (`/decks`)

Title, search, and three views as pills: Benim, Hazır desteler, Banka. Benim is a plain list:
word, meaning, stage in a word. One quiet row above it holds the decks (a sheet), "Süz ve sırala"
(a sheet) and "⋯" (choose words, tags, themes, import). `/library` redirects here.

### 4.7 Word sheet

Word, IPA, meaning, speaker; sentences, mnemonic, family, level; "Hafıza" folded. At the foot
"Düzenle", "Biliyorum" and "⋯". "Düzenle" turns the same sheet into the form.

### 4.8 Banka (`/decks?tab=bank`)

Words by level under quiet headings ("A2, 2 kelime"), a round (+) on each row. Type, sorting and
"Bildiklerimi gizle" are in "Süz ve sırala".

### 4.9 Deck (`/decks/:id`, `/decks/suggested/:key`)

Name, three serif numbers, one button, the words. A ready deck: what it is, how much of it the
user knows, "Kelimelerime ekle".

### 4.10 Ekle

One field, "Kelime yaz ya da metin yapıştır". `domain/addInput.ts` decides: a word shows its card
with "Kartlarıma ekle", a text gets "Metni aç", lines of "word - meaning" get "Listeyi aç"
(`/import/csv`, prefilled), a link "Bağlantıyı aç". Several lines are never one word. Typing
looks only on this device; "Anlamını bul" goes bank → cache → lexicon → AI. Below, pills for photo,
PDF, link and file; the rest behind "Diğer yollar".

### 4.11 Capture and import

`AddFlowPage`: "‹ Ekle", the source as title, one line, one field, one main button in a bar above
the tab bar. Preview: words in groups with a checkbox, the count and one button at the foot.

### 4.13 Oku (`/oku`), reader (`/oku/:textId`), word sheet

- **Oku:** the unfinished text as one large pale field, "Seviyene uygun" and "Metinlerim" as rows,
  the story of the day, the whole library closed until asked for.
- **Reader:** the bar holds ✕, "Dinle" and "⋯" (translation, reading settings). Title on the page,
  one meta line, text 21 / 35 px in at most 40rem. A new word has a pale field, a word being
  learned an underline, the tapped one is night blue; screen readers hear the same.
- **Word sheet:** not modal, the text stays tappable. Word, meaning, speaker, "Biliyorum" and
  "Kartlarıma ekle"; everything else behind "Daha fazla".
- **End of a text:** a short summary and one main button.

### 4.14 Profil, 4.15 İlerleme

Profil: the name, where the words are kept, the streak in one line, then rows. İlerleme: three
tabs (Genel, Gelişim, Haftalık rapor); each section is a title, one serif number and one drawing in
the blue ramp, with a table for screen readers. Two columns from 1024 px.

### 4.16 Ayarlar

Search, then grouped rows with the current value at the right. A sub-page has section titles
and its controls on pale fields. Deleting asks in a dialog; what can be undone is done at once.

### 4.17 First run, level test, sign-in

One question per screen: serif headline, a sentence, one main button, "Şimdi değil" as text.

### 4.19 Empty, loading, error

`EmptyState` says what is missing, why, and offers one button (`pageTitle` when it is the only
title of the screen). What arrives later never pushes what is already there: a row keeps its place
(`PlaceRowSkeleton`) or the group appears in one go. Placeholders use `--skeleton`. An error says what is safe
("Kelimelerin cihazında güvende"). Loading shows skeletons in the shape of the page. Reversible
actions happen at once with `toast.undo`; only the irreversible ones ask first.

## 5. Tone

- Turkish, "sen", plain and short: "Bilemedim", "Bugünlük bu kadar". English words keep `lang="en"`.
- Say what is there and what happens next. No praise, no exclamation marks, no guilt about a gap.
- Numbers come with their noun; a part that is zero is left out ("10 yeni").
- Strings live only in `src/i18n/tr.json` and `en.json`.

## 6. Accessibility

- WCAG 2.2 AA: text 4.5:1, other parts 3:1 (table below). Text on a filled pill is solid, never
  see-through.
- Targets at least 44 × 44 (`hit-44` widens small ones). One h1 per page, sections h2.
- The 2 px focus ring is never removed, and `scroll-padding` keeps it clear of the bars.
- Holds at 360 px, at 160 % text size and with reduced motion.
- Charts have a text or table twin; reader marks have descriptions.

## 7. Contrast

`pnpm contrast` (`node scripts/check-contrast.ts --md` prints this table).

| Foreground | Background | Use | Need | Light | Dark |
| --- | --- | --- | --- | --- | --- |
| `fg` | `canvas` | body text | 4.5:1 | 17.26 | 15.39 |
| `fg` | `surface` | text on cards | 4.5:1 | 15.66 | 13.71 |
| `fg` | `surface-raised` | text in dialogs/menus | 4.5:1 | 17.26 | 12.36 |
| `fg-muted` | `canvas` | secondary text | 4.5:1 | 7.28 | 8.77 |
| `fg-muted` | `surface` | secondary text on cards | 4.5:1 | 6.61 | 7.81 |
| `fg-muted` | `surface-sunken` | badge / segmented control | 4.5:1 | 5.99 | 9.21 |
| `fg-subtle` | `canvas` | placeholders, quiet sync status | 4.5:1 | 6.14 | 6.97 |
| `fg-subtle` | `surface` | quiet text on cards | 4.5:1 | 5.57 | 6.21 |
| `fg-subtle` | `field` | input placeholder | 4.5:1 | 5.32 | 4.92 |
| `fg-muted` | `field` | icon and count in a field / chip | 4.5:1 | 6.31 | 6.20 |
| `fg` | `field` | text in inputs, chips, quiet buttons | 4.5:1 | 14.96 | 10.88 |
| `accent-text` | `field` | accent icon in a field | 4.5:1 | 9.92 | 7.31 |
| `fg` | `tab-current` | the current tab, a chosen segment | 4.5:1 | 17.26 | 5.84 |
| `focus` | `field` | focus border of an input | 3:1 | 6.15 | 7.31 |
| `danger-text` | `field` | border of an invalid input | 3:1 | 6.06 | 6.41 |
| `fg-inverse` | `fg` | toast, tooltip | 4.5:1 | 17.26 | 15.39 |
| `accent-fg` | `accent` | primary button | 4.5:1 | 14.98 | 5.85 |
| `accent-fg` | `accent-hover` | primary button hover | 4.5:1 | 11.38 | 6.91 |
| `ink` | `canvas` | headlines and English words | 4.5:1 | 14.98 | 14.46 |
| `ink` | `surface` | words and meanings on cards | 4.5:1 | 13.59 | 12.88 |
| `ink` | `surface-raised` | headline of a dialog | 4.5:1 | 14.98 | 11.61 |
| `ink` | `field` | close button | 4.5:1 | 12.98 | 10.22 |
| `ink` | `accent-soft` | headline on the tinted card | 4.5:1 | 11.55 | 9.92 |
| `accent-text` | `canvas` | links | 4.5:1 | 11.44 | 10.34 |
| `accent-text` | `surface` | links on cards | 4.5:1 | 10.39 | 9.21 |
| `accent-text` | `accent-soft` | accent badge | 4.5:1 | 8.83 | 7.10 |
| `danger-fg` | `danger` | danger button | 4.5:1 | 5.90 | 4.80 |
| `danger-fg` | `danger-hover` | danger button hover | 4.5:1 | 7.70 | 6.03 |
| `danger-text` | `surface` | field error | 4.5:1 | 6.35 | 8.08 |
| `danger-text` | `surface-raised` | danger menu item | 4.5:1 | 7.00 | 7.28 |
| `danger-text` | `danger-soft` | danger badge / highlighted item | 4.5:1 | 5.82 | 7.26 |
| `success-text` | `success-soft` | success badge | 4.5:1 | 6.32 | 8.34 |
| `warn-text` | `warn-soft` | warning badge | 4.5:1 | 6.36 | 8.35 |
| `focus` | `canvas` | focus ring | 3:1 | 7.10 | 10.34 |
| `focus` | `surface` | focus ring on cards | 3:1 | 6.44 | 9.21 |
| `border-strong` | `surface` | input / checkbox border | 3:1 | 3.71 | 3.98 |
| `accent` | `surface-sunken` | progress fill, switch on | 3:1 | 12.32 | 3.29 |
| `heat-completed` | `canvas` | heatmap: completed day | 3:1 | 6.80 | 7.46 |
| `heat-completed` | `heat-active` | heatmap: completed vs active | 3:1 | 4.00 | 3.78 |
| `hero-fg` | `hero` | night block: title | 4.5:1 | 14.98 | 13.65 |
| `hero-muted` | `hero` | night block: secondary text | 4.5:1 | 9.34 | 8.52 |
| `hero-fg` | `hero-raised` | night block: inner panel | 4.5:1 | 12.40 | 11.22 |
| `hero-muted` | `hero-raised` | night block: inner panel, secondary | 4.5:1 | 7.74 | 7.00 |
| `hero-action-fg` | `hero-action` | night block: main button | 4.5:1 | 14.98 | 14.98 |
| `hero-line` | `hero` | night block: progress | 3:1 | 3.92 | 3.57 |
| `stage-learned` | `surface` | stage bar: Öğrenildi | 3:1 | 6.17 | 6.65 |
| `stage-mastered` | `surface` | stage bar: Kalıcı | 3:1 | 13.59 | 12.19 |
| `stage-consolidating` | `stage-mastered` | stage bar: Pekişiyor vs Kalıcı | 3:1 | 5.05 | 3.21 |
| `accent-text` | `surface-raised` | links in dialogs | 4.5:1 | 11.44 | 8.30 |
| `accent-text` | `surface-sunken` | selected segment / chip text | 4.5:1 | 9.41 | 10.86 |
| `fg-muted` | `surface-raised` | secondary text in sheets | 4.5:1 | 7.28 | 7.04 |
| `fg-muted` | `accent-soft` | meta on tonal chip | 4.5:1 | 5.61 | 6.02 |
| `accent-fg` | `accent` | İyi: filled answer button (bg-accent) | 4.5:1 | 14.98 | 5.85 |
| `chart-bar` | `surface` | chart bars | 3:1 | 6.17 | 6.65 |
| `heat-completed` | `surface` | studied day on cards | 3:1 | 6.17 | 6.65 |
| `border-strong` | `surface-raised` | input border in sheets | 3:1 | 4.09 | 3.59 |
| `success-text` | `surface` | success text | 4.5:1 | 6.86 | 9.65 |
| `warn-text` | `surface` | warning text | 4.5:1 | 6.60 | 9.56 |
| `accent-on-inverse` | `fg` | toast action (Geri al) | 4.5:1 | 9.74 | 9.61 |

## 8. Checks

`pnpm typecheck`, `pnpm lint`, `pnpm test` (with a guard against Tailwind classes that compile to
nothing), `pnpm contrast`, and `pnpm ui-qa [baseUrl]` (screenshots and axe on `/dev/ui` and the
main screens, 360 and 1280 px, both themes).
