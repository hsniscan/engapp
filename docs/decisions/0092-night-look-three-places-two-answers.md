# 0092 — "Gece": new look, three places, two answers

Replaces the look of ADR 0065 ("Çam"), the five places of ADR 0057 and the four answer buttons of
the study session (ADR 0066, 0071 A3, 0055). FSRS, the study modes and the data do not change.

## Context

On 2026-12-21 the owner said they never came to like the design: it should be simpler and more
elegant, green was out, and the interface itself was not good either. From sample screens they
picked night blue as the colour and soft edges, called the four-button answer area unusable, and
approved the flow below ("tamam tasarımı yenileyebilirsin"). Samples: the owner's private canvas
"Engapp sade tasarım yönleri", page "Yeni akış".

## Decision

1. **Look.** White page, pale blue fields without lines, one night-blue block at most per screen,
   one accent (night blue, `#1b2547`). No green anywhere, also not for success (blue). Buttons are
   pills; cards 28 px, sheets 36 px. Headlines and English words in Newsreader (OFL, replaces
   Literata), everything else in Instrument Sans. Labels in sentence case, no tracked capitals.
   Headlines means the title of a page, sheet or dialog; the title of a section inside one is 16 px
   semibold sans. No pictures and no decoration. Tokens: `src/ui/tokens/tokens.css`, `src/index.css`.
2. **Three places** and the (+): Bugün `/` · Kelimeler `/decks` (views Benim, Hazır desteler,
   Banka) · Oku `/oku`. Profil is the round button at the top of these three (side rail on wide
   screens). Keşfet is gone: ready decks moved to Kelimeler, texts to Oku. Left out on purpose:
   the word of the day, the false friend of the day and the mixed feed. Old addresses redirect.
3. **Bugün is one thing to do:** the block with "Bugün 24 kelime" and one button, then quiet
   lines (at most one note, the text to read, last week's report, "Başka türlü çalış"), the
   streak and the day's goal. Word counts, the word bank and goals are in İlerleme / Kelimeler.
4. **Study:** no framed card, and nothing above the word. The question (word and sentence, meaning,
   sentence with a blank) keeps its place when the answer shows; the answer comes under it in one
   pale field, the same in all four modes, with one round speaker. Stage, level and the
   "zorlanıyor" marker are in the card menu, "Kelime bilgisi". On a small screen or at large text
   sizes the card scrolls just far enough to show the meaning. While only learning steps wait,
   Çalış and the session say when they come ("9 kelime 10 dk sonra") and never "bitti".
5. **Two answers.** The learner says "Bilemedim" or "Bildim"; no intervals, no colours to weigh.
   Bilemedim = Tekrar. Bildim becomes Zor, İyi or Kolay from the answer's own pace, on the device,
   without AI (`domain/pace.ts` `knewItRating`), measured against the user's median for that card
   type and way of answering (at least 20 answers): slower than twice it (8–45 s; 8 s before there
   is a median) = Zor; at most 0.4 of it (0.4–2.5 s, only words already in review) = Kolay; else
   İyi. Typed answers are never Kolay: typing time says nothing about recall. An answer has no
   pace (İyi) after 60 s, after an undo, and when the page was hidden or a sheet or menu was open.
   A tap within 400 ms of a new face is ignored, so a double tap on "Cevabı göster" cannot answer
   (`domain/tapGuard.ts`; keys are not held back). After a
   typed or chosen answer there is one "Devam", and "Aslında bildim / bilemedim" corrects it.
   The keys 1–4 still give the exact rating.

## Consequences

- A stray tap on "Aslında bildim" is not confirmed a second time any more (ADR 0055); "Son cevabı
  geri al" takes it back.
- The intervals of the next review are no longer shown while answering.
