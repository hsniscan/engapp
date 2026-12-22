// The reader's synced tables (texts → user_texts, encounters → user_encounters; decision 0043)
// through the sync engine and the data layer. FakeServer mirrors 20261101000100_reader.sql.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addNoteWithSenses,
  analysedSentences,
  answerCard,
  db,
  deleteText,
  editSense,
  fillCardTurkish,
  setAnalyseForTests,
  setPullForTests,
  getEncounterSummary,
  getSettings,
  getText,
  lastUnfinishedText,
  listTexts,
  META,
  recordReaderEncounters,
  saveReadingProgress,
  saveText,
  setMeta,
  setTextFeedback,
  setTextFinished,
  updateSettings,
} from '@/data';
import { applyRemoteRows } from '@/data/maintenance';
import { writeTx } from '@/data/writer';
import { encodeHlc } from '@/domain/hlc';
import { CardState, Rating, type Card } from '@/domain/types';
import { resetDb } from '@/test/db';
import { localTableName, serverTableName } from './api';
import { runSync } from './engine';
import { FakeServer, onDevice, saveDevice, type DeviceImage } from './testing/fakeServer';

const T = Date.UTC(2026, 10, 2, 9);
const MIN = 60_000;
const USER = 'user-1';

async function newDevice(deviceId: string, userId: string | null = USER): Promise<DeviceImage> {
  await resetDb();
  await db.transaction('rw', db.meta, async () => {
    await setMeta(META.deviceId, deviceId);
    if (userId) await setMeta(META.userId, userId);
  });
  await updateSettings({ timezone: 'Europe/Istanbul' }, T);
  return saveDevice();
}

const recognition = async (noteId: string): Promise<Card> =>
  (await db.cards.where('note_id').equals(noteId).toArray()).find(
    (c) => c.card_type === 'recognition',
  )!;

const sync = (server: FakeServer, now: number) => runSync(server, { now: () => now });

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer(USER);
});

describe('the fill of card sentences and real edits (decision 0095)', () => {
  const answer = (tr: string) =>
    setAnalyseForTests(async (req) => ({
      prompt_version: 'v', model: 'm', usage: null,
      sentences: req.sentences.map((s) => ({ i: s.i, tr: s.tr ?? tr, parts: null })),
    }));
  // The fill runs on the real clock: after B's edit (T + 3 min), before the syncs that follow.
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T + 3.5 * MIN }));
  afterEach(() => {
    vi.useRealTimers();
    setAnalyseForTests(null);
    setPullForTests(null);
  });
  const card = () =>
    addNoteWithSenses({ term: 'walk', senses: [{ meaning_tr: 'yürümek', source_sentence: 'I went for a walk.' }] }, T);
  const sense = async () => (await db.senses.toArray())[0]!;

  it('an edit made on another device before the fill, but not synced yet, wins', async () => {
    let a = await newDevice('dev-a');
    a = await onDevice(a, async () => {
      await card();
      await sync(server, T + MIN);
    });
    let b = await newDevice('dev-b');
    b = await onDevice(b, async () => {
      await sync(server, T + 2 * MIN);
      // Offline: a corrected meaning and an own translation.
      await editSense((await sense()).id, { meaning_tr: 'yürüyüş', source_sentence_tr: 'Kendi çevirim.' }, T + 3 * MIN);
    });
    a = await onDevice(a, async () => {
      answer('Yürüyüşe çıktım.');
      setPullForTests(async () => {});
      expect(await fillCardTurkish()).toBe('done');
      expect((await sense()).source_sentence_tr).toBe('Yürüyüşe çıktım.');
      await sync(server, T + 4 * MIN);
      expect(await db.outbox.count()).toBe(0);
    });
    b = await onDevice(b, async () => {
      await sync(server, T + 5 * MIN);
      expect(await sense()).toMatchObject({ meaning_tr: 'yürüyüş', source_sentence_tr: 'Kendi çevirim.' });
    });
    await onDevice(a, async () => {
      await sync(server, T + 6 * MIN);
      expect(await sense()).toMatchObject({ meaning_tr: 'yürüyüş', source_sentence_tr: 'Kendi çevirim.' });
    });
    void b;
  });

  it('without another edit the fill reaches the other device', async () => {
    let a = await newDevice('dev-a');
    a = await onDevice(a, async () => {
      await card();
      await sync(server, T + MIN);
    });
    let b = await newDevice('dev-b');
    b = await onDevice(b, () => sync(server, T + 2 * MIN).then(() => {}));
    await onDevice(a, async () => {
      answer('Yürüyüşe çıktım.');
      setPullForTests(async () => {});
      await fillCardTurkish();
      await sync(server, T + 4 * MIN);
    });
    await onDevice(b, async () => {
      await sync(server, T + 5 * MIN);
      expect((await sense()).source_sentence_tr).toBe('Yürüyüşe çıktım.');
    });
  });

  it('pulls before it asks: what another device filled in is not paid for again', async () => {
    let a = await newDevice('dev-a');
    a = await onDevice(a, async () => {
      await card();
      await sync(server, T + MIN);
    });
    const b = await newDevice('dev-b');
    await onDevice(b, async () => {
      await sync(server, T + 2 * MIN);
      await editSense((await sense()).id, { source_sentence_tr: 'Kendi çevirim.' }, T + 3 * MIN);
      await sync(server, T + 3 * MIN);
    });
    await onDevice(a, async () => {
      setAnalyseForTests(async () => Promise.reject(new Error('must not ask')));
      setPullForTests(async () => void (await sync(server, T + 4 * MIN)));
      expect(await fillCardTurkish()).toBe('done');
      expect((await sense()).source_sentence_tr).toBe('Kendi çevirim.');
    });
  });
});

describe('user_sentences (decision 0095)', () => {
  const analysed = (textId: string) => ({ text_id: textId, sentences: [{ en: 'I went for a walk.', tr: 'Yürüyüşe çıktım.', parts: null }] });
  const add = (textId: string, now: number) =>
    writeTx([db.user_sentences], now, (w) => w.put('user_sentences', { ...w.base(), ...analysed(textId) }));

  it('reach the user’s other device, and go everywhere when the text is deleted', async () => {
    let a = await newDevice('dev-a');
    let id = '';
    a = await onDevice(a, async () => {
      id = await saveText({ kind: 'paste', title: 'Walk', body: 'I went for a walk.' }, T);
      await add(id, T + 1);
      await sync(server, T + MIN);
      expect(await db.outbox.count()).toBe(0);
    });
    let b = await newDevice('dev-b');
    b = await onDevice(b, async () => {
      await sync(server, T + 2 * MIN);
      expect((await analysedSentences(id)).get(0)?.tr).toBe('Yürüyüşe çıktım.');
      await deleteText(id, T + 3 * MIN);
      await sync(server, T + 4 * MIN);
    });
    await onDevice(a, async () => {
      await sync(server, T + 5 * MIN);
      expect((await db.user_sentences.toArray()).map((r) => r.deleted_at !== null)).toEqual([true]);
    });
    void b;
  });

  it('a row that arrives after its text was deleted here is deleted too, and an undo still wins', async () => {
    await newDevice('dev-a');
    const id = await saveText({ kind: 'paste', title: 'Walk', body: 'I went for a walk.' }, T);
    await add(id, T + 1);
    const row = (await db.user_sentences.toArray())[0]!;
    await deleteText(id, T + 2);
    await db.user_sentences.clear();
    await applyRemoteRows({ user_sentences: [row] }, T + 60 * MIN);
    const gone = (await db.user_sentences.toArray())[0]!;
    expect(gone.deleted_at).toBe(T + 2);
    // Stamped just after the row itself, so a restore made elsewhere since then is later.
    expect(gone.hlc > row.hlc).toBe(true);
    expect(gone.hlc < encodeHlc({ ms: T + 3, counter: 0, node: '' })).toBe(true);
  });

  it('wait in the outbox, without failed attempts, until the server knows the table', async () => {
    await newDevice('dev-a');
    server.registry.delete('user_sentences');
    const id = await saveText({ kind: 'paste', title: 'Walk', body: 'I went for a walk.' }, T);
    await add(id, T + 1);
    await sync(server, T + MIN);
    expect((await db.outbox.toArray()).map((o) => [o.table, o.attempts])).toEqual([['user_sentences', 0]]);
    server.registry.add('user_sentences');
    await sync(server, T + 60 * MIN);
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('texts', () => {
  it('saveText queues the row; progress, finishing and deleting are synced edits', async () => {
    await newDevice('dev-a');
    const id = await saveText(
      { kind: 'paste', title: 'Walk', body: 'I went for a walk. It was nice.' },
      T,
    );
    expect(
      (await db.outbox.toArray()).filter((o) => o.table === 'texts').map((o) => o.row_id),
    ).toEqual([id]);
    expect((await getText(id))!.user_id).toBe(USER);

    await saveReadingProgress(id, 19, 30_000, T + MIN);
    await saveReadingProgress(id, 19, 0, T + 2 * MIN); // nothing changed: no write
    expect(await getText(id)).toMatchObject({
      progress_offset: 19,
      read_ms: 30_000,
      updated_at: T + MIN,
    });
    await saveReadingProgress(id, 9999, 1, T + 3 * MIN);
    expect((await getText(id))!.progress_offset).toBe('I went for a walk. It was nice.'.length);

    expect((await lastUnfinishedText())?.id).toBe(id);
    await setTextFinished(id, true, T + 4 * MIN);
    expect(await lastUnfinishedText()).toBeNull();
    await setTextFinished(id, false, T + 5 * MIN);
    expect(await getText(id)).toMatchObject({ finished_at: null, progress_offset: 0 });

    await deleteText(id, T + 6 * MIN);
    expect(await getText(id)).toBeUndefined();
    expect(await listTexts()).toEqual([]);
    expect((await db.texts.get(id))!.deleted_at).toBe(T + 6 * MIN);
  });

  it('feedback nudges the reading offset once per text and can be changed', async () => {
    await newDevice('dev-a');
    const a = await saveText({ kind: 'paste', title: 'A', body: 'a' }, T);
    const b = await saveText({ kind: 'paste', title: 'B', body: 'b' }, T);
    expect(await setTextFeedback(a, 'hard', T + 1)).toBe(0.1);
    expect(await setTextFeedback(a, 'hard', T + 2)).toBe(0.1);
    expect(await setTextFeedback(b, 'hard', T + 3)).toBe(0.2);
    expect(await setTextFeedback(a, 'easy', T + 4)).toBe(0);
    expect(await setTextFeedback(a, null, T + 5)).toBe(0.1);
    expect((await getSettings(T + 6)).reading_offset).toBe(0.1);
    expect((await getText(a))!.feedback).toBeNull();
    for (let i = 0; i < 20; i++) {
      const id = await saveText({ kind: 'paste', title: `x${i}`, body: 'x' }, T + 10 + i);
      await setTextFeedback(id, 'easy', T + 10 + i);
    }
    expect((await getSettings(T + 100)).reading_offset).toBe(-0.5);
  });

  it('a text read on one device continues on the other; the server names are user_texts / user_encounters', async () => {
    expect(serverTableName('texts')).toBe('user_texts');
    expect(serverTableName('encounters')).toBe('user_encounters');
    expect(localTableName('user_texts')).toBe('texts');
    expect(serverTableName('notes')).toBe('notes');
    const a = await newDevice('dev-a');
    const b = await newDevice('dev-b');
    let id = '';
    await onDevice(a, async () => {
      id = await saveText(
        { kind: 'pdf', title: 'Book', body: 'One. Two. Three.', source_url: 'book.pdf' },
        T,
      );
      await saveReadingProgress(id, 5, 60_000, T + MIN);
      await sync(server, T + 2 * MIN);
      expect(await db.outbox.count()).toBe(0);
    });
    expect(server.rowsOf('texts')).toHaveLength(1);
    await onDevice(b, async () => {
      await sync(server, T + 3 * MIN);
      expect(await getText(id)).toMatchObject({
        title: 'Book',
        progress_offset: 5,
        read_ms: 60_000,
        user_id: USER,
      });
    });
  });

  it('progress, finishing and deleting are pushed without the body; the server keeps it (decision 0060)', async () => {
    let a = await newDevice('dev-a');
    const b = await newDevice('dev-b');
    const body = 'A long text. '.repeat(500);
    let id = '';
    a = await onDevice(a, async () => {
      // Saved and read offline before the first push: the slim push is refused (23502) and
      // the row is sent again with its body in the same run.
      id = await saveText({ kind: 'paste', title: 'Long', body }, T);
      await saveReadingProgress(id, 40, 1000, T + MIN);
      await sync(server, T + 2 * MIN);
      expect(await db.outbox.count()).toBe(0);
      expect(server.rowsOf('texts')[0]).toMatchObject({ body, progress_offset: 40 });
      const firstRun = server.pushed.filter((p) => p.table === 'texts');
      expect(firstRun.map((p) => 'body' in (p.payload as object))).toEqual([false, true]);

      server.pushed.length = 0;
      await saveReadingProgress(id, 120, 5000, T + 3 * MIN);
      await setTextFinished(id, true, T + 4 * MIN);
      await sync(server, T + 5 * MIN);
      expect(await db.outbox.count()).toBe(0);
      const texts = server.pushed.filter((p) => p.table === 'texts');
      expect(texts).toHaveLength(1);
      expect('body' in (texts[0]!.payload as object)).toBe(false);
      expect(server.rowsOf('texts')[0]).toMatchObject({ body, progress_offset: 120, finished_at: T + 4 * MIN });
    });
    await onDevice(b, async () => {
      await sync(server, T + 6 * MIN);
      expect(await getText(id)).toMatchObject({ body, progress_offset: 120 });
    });
    await onDevice(a, async () => {
      server.pushed.length = 0;
      await deleteText(id, T + 7 * MIN);
      await sync(server, T + 8 * MIN);
      expect('body' in (server.pushed[0]!.payload as object)).toBe(false);
      expect(server.rowsOf('texts')[0]).toMatchObject({ body, deleted_at: T + 7 * MIN });
    });
  });

  it('wait in the outbox until the server lists the table', async () => {
    server.registry.delete('texts');
    const a = await newDevice('dev-a');
    await onDevice(a, async () => {
      await saveText({ kind: 'paste', title: 'A', body: 'a' }, T);
      await sync(server, T + MIN);
      expect((await db.outbox.toArray()).map((o) => [o.table, o.attempts])).toEqual([['texts', 0]]);
      server.registry.add('texts');
      await sync(server, T + 12 * MIN);
      expect(await db.outbox.count()).toBe(0);
    });
    expect(server.rowsOf('texts')).toHaveLength(1);
  });
});

describe('encounters', () => {
  it('count a reader opening once per note, however often the screen renders', async () => {
    await newDevice('dev-a');
    const n1 = (
      await addNoteWithSenses({ term: 'cope', senses: [{ meaning_tr: 'başa çıkmak' }] }, T)
    ).note.id;
    const n2 = (
      await addNoteWithSenses({ term: 'thrive', senses: [{ meaning_tr: 'gelişmek' }] }, T)
    ).note.id;
    const text = await saveText(
      { kind: 'paste', title: 'A', body: 'I cope and thrive. I cope.' },
      T,
    );
    expect(await recordReaderEncounters(text, 'open-1', [n1, n2, n1], T + MIN)).toBe(2);
    expect(await recordReaderEncounters(text, 'open-1', [n1, n2], T + 2 * MIN)).toBe(0);
    // Opening the same text again counts nothing: "metinde" counts texts, not openings.
    expect(await recordReaderEncounters(text, 'open-2', [n1], T + 3 * MIN)).toBe(0);
    const other = await saveText({ kind: 'paste', title: 'B', body: 'I cope.' }, T);
    expect(await recordReaderEncounters(other, 'open-3', [n1], T + 4 * MIN)).toBe(1);
    expect(await getEncounterSummary(n1)).toEqual({ cards: 0, texts: 2, total: 2 });
    expect(await getEncounterSummary(n2)).toEqual({ cards: 0, texts: 1, total: 1 });
    expect(await db.encounters.count()).toBe(2); // one row per note, day, source and device
  });

  it('answering a card counts a review encounter without changing FSRS or the log', async () => {
    await newDevice('dev-a');
    const note = (
      await addNoteWithSenses({ term: 'cope', senses: [{ meaning_tr: 'başa çıkmak' }] }, T)
    ).note.id;
    const card = await recognition(note);
    const r = await answerCard(
      { card_id: card.id, rating: Rating.Good, duration_ms: 1000 },
      T + MIN,
    );
    expect(r.card.state).toBe(CardState.Learning);
    const log = (await db.review_logs.toArray())[0]!;
    expect(Object.keys(log).sort()).not.toContain('encounters');
    expect(await getEncounterSummary(note)).toEqual({ cards: 1, texts: 0, total: 1 });
    await answerCard({ card_id: card.id, rating: Rating.Good, duration_ms: 1000 }, T + 20 * MIN);
    expect(await getEncounterSummary(note)).toEqual({ cards: 2, texts: 0, total: 2 });
  });

  it('two devices counting the same word the same day never overwrite each other', async () => {
    const a = await newDevice('dev-a');
    let note = '';
    let text = '';
    const a2 = await onDevice(a, async () => {
      note = (await addNoteWithSenses({ term: 'cope', senses: [{ meaning_tr: 'başa çıkmak' }] }, T))
        .note.id;
      text = await saveText({ kind: 'paste', title: 'A', body: 'I cope.' }, T);
      await sync(server, T + MIN);
    });
    const b = await newDevice('dev-b');
    const b2 = await onDevice(b, async () => {
      await sync(server, T + 2 * MIN);
      await recordReaderEncounters(text, 'open-b', [note], T + 3 * MIN);
      await sync(server, T + 4 * MIN);
    });
    await onDevice(a2, async () => {
      await recordReaderEncounters(text, 'open-a1', [note], T + 3 * MIN);
      await recordReaderEncounters(text, 'open-a2', [note], T + 5 * MIN); // same text: not again
      await sync(server, T + 20 * MIN);
      expect(await getEncounterSummary(note)).toEqual({ cards: 0, texts: 2, total: 2 });
    });
    await onDevice(b2, async () => {
      await sync(server, T + 21 * MIN);
      expect(await getEncounterSummary(note)).toEqual({ cards: 0, texts: 2, total: 2 });
    });
    expect(
      server
        .rowsOf('encounters')
        .map((r) => r.device_id)
        .sort(),
    ).toEqual(['dev-a', 'dev-b']);
  });
});
