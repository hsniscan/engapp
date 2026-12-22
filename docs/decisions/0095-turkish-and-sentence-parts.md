# 0095 — Turkish for every text, and sentence parts in one colour in both languages

## Context

The owner (2026-12-22): every text and word in the app should have its Turkish, a generated text
too, but not under the English. The parts of a sentence (özne, yüklem, nesne, yer ve yön, zaman ve
durum) should carry the same background colour in English and Turkish. In the reader a sentence or
the whole text can be turned to Turkish; "Cümle yapısı" is a study feature of its own over the
sentences in the app.

Before: library texts had Turkish for all 5,598 sentences, but no parts; stories and pasted,
article and photo texts had none; 1,009 of 2,572 card sentences had none.

## Decision

1. **One function, `ai-sentences`** (prompt `sentences-v1`): up to twelve sentences in, Turkish and
   parts out. The model only names the words of a part; `soundParts` finds them in both sentences,
   so a bad copy can never colour a wrong place. Two failures: Turkish without parts. The parts follow
   Turkish school grammar, so that both languages pair: "be" and its complement are the yüklem; a
   that-clause is one nesne, a when/because/if-clause one zaman ve durum, only clauses joined with
   and/but/or/so have parts of their own; "It's raining" is cut at the apostrophe. The table is in
   `docs/ai-sentences.md`.
2. **What is sent, and when.** A text the user added: only after "Türkçe", "Renkler" or "Cümle" is
   tapped in it. A text the app wrote: right after it is saved, in the background, and again at opening when
   that was interrupted; reading never waits.
   Card sentences: only after "Türkçe ve renkleri hazırla". Library texts: never. The request is
   closed: sentences (the title as one of them) and nothing about the user, the source or the card.
3. **Storage of the user's sentences: a synced table `user_sentences`**, one row per answered
   request. Not a column on `user_texts`: that row is pushed at every reading pause and is last
   writer wins as a whole, so a long text's analysis would travel each time and be lost to a
   progress update from another device. Rows that are only ever added have no conflicts. They are
   found by the English sentence, so a later change in cutting sentences cannot shift them. Same
   privacy as the text: RLS, never copied to another account, in the backup (schema 12), deleted
   with the text and the account, own quota (20 MB) and the database guard.
4. **Card sentences keep theirs on the sense**: `source_sentence_tr` as before and
   `source_sentence_parts` `{k, parts}`. `k` ties the parts to the exact pair, because v0.6.0 can
   edit the sentence without knowing the column (the server keeps what a push leaves out).
   **A fill is not an edit.** The app writes the Turkish into the sense with a stamp just after the
   row's own HLC (`putManyDerived`), after a pull, so an edit made on another device, synced or
   not, always wins; the filled row of the loser is simply missing again. The same for the
   clean-up of sentences whose text is deleted. One tab at a time asks (Web Locks, else a lease).
5. **Library: `parts` in `graded_texts.sentences`**, written by a job (`sentence-parts.yml`) with
   Message Batches; older apps drop the key. Absent means "not analysed yet", null "none", so the
   job needs no table of its own. The same job writes the title's Turkish (`title_tr`). New texts get theirs in the nightly run.
6. **Models: quality first** (owner, 2026-12-22). ai-sentences runs on the model of the other text
   tasks (Sonnet), and so does the job. Haiku would cost about 1/15; nothing was measured, because
   there was no key while building. The job's trial scores both on a hand-written golden set of
   forty-nine sentences and keeps the scores in `sentence_parts_trials`, so the cheaper one can be
   chosen on evidence (`CLAUDE_SENTENCES_MODEL`).
7. **Limits.** 100 requests a day for ai-sentences; preparing the card sentences has a count of
   its own (300, outside the shared one), so all 2,572 fit in a day and the reader keeps its own; the shared daily limit goes from 120 back to
   200 so they do not take the day from the other features. Money stays bounded by the budget.
8. **The job starts by itself and has a gate.** Nobody has to press a button after the deploy:
   pg_cron ticks every hour while there is work and once a night after that. Before anything is
   written the default model must pass the trial (85 % of the parts right, 95 % of the sentences
   sound, 95 % of the translations left alone); otherwise the job stops and the health check says
   so. A wrong colour teaches a wrong rule to everybody, so no parts are better than bad ones.
9. **Shared example sentences are the second stage**: only those of meanings on somebody's cards,
   not all 46,000. The parts are stored in the shared row (`lexicon_examples.parts`), which is
   public content, and come with the sentence to study cards and "Cümle yapısı".
10. **"Cümle yapısı" stores nothing** and uses only sentences whose every word
   has a part (joining words aside): no FSRS, no `review_logs`, no `practice_logs`. Own card
   sentences and the example sentences of the user's words come first, then own texts, then library sentences with mostly known words.

## Consequences

- Estimated cost on Sonnet, not measured: about 0.025 US$ a request. A 20-sentence story 0.05, a
  60-sentence article 0.13; the owner's 1,009 card sentences without Turkish about 2, all 2,572
  with parts about 5 US$ once. The library about 7 US$ once; example sentences about 1 US$ per
  1,000 sentences.
- Against the caps: the owner's share is 22.5 US$ a month (75 % of 30). All cards (5) and ten texts a
  month (1) fit easily; ten texts every day (10–25 US$ a month, by length) together with the cards
  would reach it. A user's share is 2 US$: about 80 requests, 25–40 texts a month. Past a share the
  request goes to Gemini (free tier), so the feature keeps working at that model's quality; the
  other text features share the same money. The caps were left as they are.
- Safe for the installed v0.6.0: it skips rows of the unknown table and keeps reading library
  texts; v0.7 pulls both again once (Dexie v47).
- A "sentence" over 1,000 characters is asked for in pieces and joined again; over 12,000 (a
  transcript without any full stop) it stays English.
- A text longer than 120 sentences is done in steps, from where the reader is.
- A sentence with a second meaning-bearing clause inside a noun ("the man who lives next door") is
  one part; the colours show the main structure, not a full grammar tree.
