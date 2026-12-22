// The Turkish and parts of the learner's sentences on the device (decision 0095): asked for
// chunk by chunk, stored in the user's own rows, resumable, private.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRequest, AnalysisResponse } from '../ai/sentences';
import { analysisRequest } from '../../supabase/functions/_shared/analysis-contract';
import type { GradedRemote } from '../ai/graded';
import { backupChecksum } from '../domain/backup';
import { resetDb } from '../test/db';
import type { LexiconExample } from '../domain/types';
import { addNoteWithSenses, editSense } from './actions';
import { copyCardsFromOtherAccount } from './account';
import { db } from './db';
import { applyRemoteRows, exportBackup, restoreBackup } from './maintenance';
import { saveExampleEdit, setExampleVerdict } from './examples';
import { setGradedRemoteForTests } from './library';
import { getCardView } from './queries';
import { META, setMeta } from './meta';
import {
  analysedForSense,
  analysedSentences,
  analysedTitle,
  fillCardTurkish,
  missingCardTurkish,
  requestAnalysis,
  setAnalyseForTests,
  setPullForTests,
  studySentences,
} from './sentenceParts';
import { createPickedStory } from './pickedStory';
import { deleteText, restoreText, saveText } from './texts';

const T = Date.UTC(2026, 11, 22, 9);
const err = (code: string) => Object.assign(new Error(code), { code });

/** "The boat 3 came." → a full analysis of that shape. */
function answer(req: AnalysisRequest): AnalysisResponse {
  return {
    prompt_version: 'sentences-v1',
    model: 'fake',
    usage: null,
    sentences: req.sentences.map((s) => {
      const verb = s.en.indexOf('came');
      const tr = s.tr ?? `Tekne geldi (${s.en.length}).`;
      return {
        i: s.i,
        tr,
        parts: verb > 0 ? [{ r: 's', en: [[0, verb - 1]], tr: [[0, 5]] }, { r: 'v', en: [[verb, verb + 4]], tr: [[6, 11]] }] : null,
      };
    }),
  };
}
const ask = vi.fn(async (req: AnalysisRequest) => answer(analysisRequest.parse(req)));
const line = (n: number) => `The boat ${n} came.`;
const text = (n: number) => Array.from({ length: n }, (_, i) => line(i + 1)).join(' ');
const save = (n: number) => saveText({ kind: 'paste', title: 'Boats', body: text(n) }, T);

beforeEach(async () => {
  await resetDb();
  ask.mockReset();
  ask.mockImplementation(async (req) => answer(analysisRequest.parse(req)));
  setAnalyseForTests(ask);
  setPullForTests(async () => {});
});
afterEach(() => {
  setAnalyseForTests(null);
  setPullForTests(null);
  setGradedRemoteForTests(undefined);
});

describe('requestAnalysis', () => {
  it('asks only for what is missing, twelve at a time, and stores it as the user’s own synced rows', async () => {
    const id = await save(30);
    expect((await analysedSentences(id)).size).toBe(0);
    expect(await requestAnalysis(id)).toBe('done');
    expect(ask.mock.calls.map(([r]) => r.sentences.length).sort((a, b) => b - a)).toEqual([12, 12, 7]);
    expect(await analysedTitle(id)).toBe('Tekne geldi (5).');
    const m = await analysedSentences(id);
    expect([...m.keys()]).toEqual(Array.from({ length: 30 }, (_, i) => i));
    expect(m.get(4)).toMatchObject({ en: line(5), parts: [{ r: 's' }, { r: 'v' }] });
    expect((await db.outbox.toArray()).filter((o) => o.table === 'user_sentences')).toHaveLength(3);
    ask.mockClear();
    expect(await requestAnalysis(id)).toBe('done');
    expect(ask).not.toHaveBeenCalled();
  });

  it('sends the title and the sentences, nothing else; for one sentence not even the title', async () => {
    const id = await save(1);
    await requestAnalysis(id, { max: 1 });
    expect(ask.mock.calls[0]![0]).toEqual({ kind: 'text', sentences: [{ i: 0, en: line(1) }] });
    expect(await analysedTitle(id)).toBeNull();
    await requestAnalysis(id);
    expect(ask.mock.calls[1]![0]).toEqual({ kind: 'text', sentences: [{ i: 0, en: 'Boats' }] });
  });

  it('a sentence over a thousand characters is asked for in pieces and stored whole', async () => {
    const long = `The boat came, ${'and the wind blew, '.repeat(80)}and it left.`;
    const id = await saveText({ kind: 'paste', title: long.slice(0, 50), body: long }, T);
    expect(await requestAnalysis(id)).toBe('done');
    const s = (await analysedSentences(id)).get(0)!;
    expect(s.en).toBe(long);
    expect(ask.mock.calls[0]![0].sentences.length).toBeGreaterThan(2);
    expect(s.parts!.map((p) => long.slice(...p.en[0]!)).slice(0, 2)).toEqual(['The boat', 'came']);
    // It travels to the other devices and back.
    expect((await applyRemoteRows({ user_sentences: await db.user_sentences.toArray() })).invalid).toBe(0);
  });

  it('a long text goes on from where the reader is, `max` at a time', async () => {
    const id = await save(40);
    expect(await requestAnalysis(id, { from: 20, max: 13 })).toBe('partial');
    expect([...(await analysedSentences(id)).keys()]).toEqual(Array.from({ length: 12 }, (_, i) => i + 20));
  });

  it('keeps what arrived when the limit is reached, and the next request finishes', async () => {
    const id = await save(30);
    ask.mockImplementation(async (req) => {
      if (ask.mock.calls.length > 2) throw err('daily_limit');
      return answer(req);
    });
    expect(await requestAnalysis(id)).toBe('limit');
    expect((await analysedSentences(id)).size).toBe(23);
    ask.mockImplementation(async (req) => answer(req));
    ask.mockClear();
    expect(await requestAnalysis(id)).toBe('done');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['offline', 'offline'],
    ['not_signed_in', 'signin'],
    ['not_configured', 'signin'],
    ['budget_exhausted', 'limit'],
    ['ai_failed', 'error'],
  ])('%s → %s, never a throw', async (code, outcome) => {
    const id = await save(2);
    ask.mockRejectedValue(err(code));
    expect(await requestAnalysis(id)).toBe(outcome);
    expect(await db.user_sentences.count()).toBe(0);
  });

  it('two requests at once ask once; an aborted one keeps what it has', async () => {
    const id = await save(5);
    expect(await Promise.all([requestAnalysis(id), requestAnalysis(id)])).toEqual(['done', 'done']);
    expect(ask).toHaveBeenCalledTimes(1);

    const long = await save(60);
    const stop = new AbortController();
    ask.mockImplementation(async (req) => {
      stop.abort();
      return answer(req);
    });
    expect(await requestAnalysis(long, { signal: stop.signal })).toBe('partial');
    expect((await analysedSentences(long)).size).toBe(11);
  });

  it('stores nothing for a text deleted, or an account changed, meanwhile', async () => {
    const id = await save(2);
    ask.mockImplementationOnce(async (req) => {
      await deleteText(id, T + 1);
      return answer(req);
    });
    await requestAnalysis(id);
    const other = await save(2);
    ask.mockImplementationOnce(async (req) => {
      await db.transaction('rw', db.meta, () => setMeta(META.userId, 'someone-else'));
      return answer(req);
    });
    expect(await requestAnalysis(other)).toBe('partial');
    expect(await db.user_sentences.count()).toBe(0);
  });
});

describe('library texts', () => {
  const GID = '00000000-0000-4000-8000-000000000001';
  const row = (parts?: unknown) => ({
    id: GID, title: 'Boats', title_tr: 'Tekneler', status: 'approved', glosses: [],
    sentences: [{ en: line(1), tr: 'Tekne geldi.', audio_key: null, p: 0, ...(parts ? { parts } : {}) }],
  });
  const parts = [{ r: 's', en: [[0, 10]], tr: [[0, 5]] }, { r: 'v', en: [[11, 15]], tr: [[6, 11]] }];
  const open = async (remoteRow: unknown) => {
    const body = vi.fn(async () => remoteRow);
    setGradedRemoteForTests({ catalogPage: async () => [], body } as GradedRemote);
    await db.graded_bodies.put({ id: GID, title: 'Boats', glosses: [], fetched_at: T, sentences: [{ en: line(1), tr: 'Tekne geldi.', audio_key: null, p: 0 }] });
    return { id: await saveText({ kind: 'graded', graded_id: GID, title: 'Boats', body: line(1) }, T), body };
  };
  it('come with their Turkish; parts are fetched from the library, never asked from AI', async () => {
    const { id, body } = await open(row(parts));
    expect((await analysedSentences(id)).get(0)).toEqual({ en: line(1), tr: 'Tekne geldi.', parts: null });
    expect(await requestAnalysis(id)).toBe('done');
    expect((await analysedSentences(id)).get(0)?.parts).toEqual(parts);
    expect(await analysedTitle(id)).toBe('Tekneler');
    expect(await requestAnalysis(id)).toBe('done');
    expect(body).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });
  it('without parts yet: partial; broken parts do not lose the text', async () => {
    const { id } = await open(row([{ r: 'q', en: [], tr: [] }]));
    expect(await requestAnalysis(id)).toBe('partial');
    expect((await analysedSentences(id)).get(0)?.tr).toBe('Tekne geldi.');
  });
});

describe('deleting, backup, another account', () => {
  it('goes and comes back with its text', async () => {
    const id = await save(2);
    await requestAnalysis(id);
    await deleteText(id, T + 10);
    expect((await db.user_sentences.toArray()).map((r) => r.deleted_at)).toEqual([T + 10]);
    await restoreText(id, T + 10, T + 20);
    expect((await analysedSentences(id)).size).toBe(2);
  });

  it('a text deleted by an older app version takes its sentences along when the deletion is pulled', async () => {
    const id = await save(2);
    await requestAnalysis(id);
    const t = (await db.texts.get(id))!;
    await applyRemoteRows({ texts: [{ ...t, deleted_at: T + 5, hlc: '009999999999999:00000:old' }] }, T + 6);
    expect((await db.user_sentences.toArray())[0]!.deleted_at).toBe(T + 5);
    expect((await db.outbox.toArray()).at(-1)).toMatchObject({ table: 'user_sentences', op: 'delete' });
  });

  it('is in the backup and restored from it', async () => {
    const id = await save(2);
    await requestAnalysis(id);
    const file = JSON.stringify(await exportBackup(T));
    await resetDb();
    await restoreBackup(file, 'merge', T);
    expect((await analysedSentences(id)).size).toBe(2);
  });

  it('restoring a backup from before v0.7 over it leaves no sentences of a deleted text', async () => {
    const { user_sentences: _none, ...tables } = (await exportBackup(T)).tables;
    const old = { ...(await exportBackup(T)), schema_version: 11, tables, checksum: await backupChecksum(tables) };
    const id = await save(2);
    await requestAnalysis(id);
    await restoreBackup(JSON.stringify(old), 'overwrite', T + 50);
    expect((await db.texts.get(id))!.deleted_at).not.toBeNull();
    expect((await db.user_sentences.toArray()).every((r) => r.deleted_at !== null)).toBe(true);
  });

  it('is never copied to another account; a copied card keeps its own sentence', async () => {
    await requestAnalysis(await save(2));
    await addNoteWithSenses({ term: 'boat', senses: [{ meaning_tr: 'tekne', source_sentence: line(1) }] }, T);
    await fillCardTurkish();
    await copyCardsFromOtherAccount('user-2', { rows: [], nextSeq: 0 }, T);
    expect(await db.user_sentences.count()).toBe(0);
    const [sense] = await db.senses.toArray();
    expect((await analysedForSense(sense!.id))?.parts).toHaveLength(2);
  });
});

describe('fillCardTurkish', () => {
  const add = (n: number, tr: string | null = null) =>
    addNoteWithSenses({ term: `boat${n}`, senses: [{ meaning_tr: `tekne ${n}`, source_sentence: line(n), source_sentence_tr: tr }] }, T + n);

  it('fills the missing ones in batches, reports progress and leaves the others alone', async () => {
    for (let n = 1; n <= 14; n++) await add(n);
    await add(15, 'Benim çevirim.');
    expect(await missingCardTurkish()).toEqual({ missing: 14, total: 15, withoutParts: 1 });
    const seen: number[] = [];
    expect(await fillCardTurkish({ onProgress: (p) => seen.push(p.done) })).toBe('done');
    expect(seen).toEqual([0, 12, 14]);
    expect(ask.mock.calls.every(([r]) => r.kind === 'card')).toBe(true);
    expect(JSON.stringify(ask.mock.calls)).not.toContain('Benim');
    expect(await missingCardTurkish()).toEqual({ missing: 0, total: 15, withoutParts: 1 });
    expect(await db.review_logs.count()).toBe(0);

    expect(await fillCardTurkish({ scope: 'all' })).toBe('done');
    const own = (await db.senses.toArray()).find((s) => s.source_sentence === line(15))!;
    expect(own.source_sentence_tr).toBe('Benim çevirim.');
    expect(await missingCardTurkish()).toMatchObject({ withoutParts: 0 });
  });

  it('stops at the limit and goes on later', async () => {
    for (let n = 1; n <= 14; n++) await add(n);
    ask.mockImplementationOnce(async (r) => answer(r)).mockImplementationOnce(async () => Promise.reject(err('daily_limit')));
    expect(await fillCardTurkish()).toBe('limit');
    expect((await missingCardTurkish()).missing).toBe(2);
    expect(await fillCardTurkish()).toBe('done');
  });

  it('a sentence that comes back without parts is neither offered nor asked for again', async () => {
    const unsplit = async (r: Parameters<typeof answer>[0]) => {
      const res = await answer(r);
      return { ...res, sentences: res.sentences.map((s) => ({ ...s, parts: null })) };
    };
    // One had its Turkish, the other gets it in the same run.
    await add(1, 'Birinci.');
    await add(2);
    ask.mockImplementation(unsplit);
    expect(await fillCardTurkish({ scope: 'all' })).toBe('done');
    expect(await missingCardTurkish()).toEqual({ missing: 0, total: 2, withoutParts: 0 });
    // One new card: only its sentence goes out.
    await add(3, 'Üçüncü.');
    expect((await missingCardTurkish()).withoutParts).toBe(1);
    ask.mockClear();
    ask.mockImplementation(async (r) => answer(r));
    expect(await fillCardTurkish({ scope: 'all' })).toBe('done');
    expect(ask.mock.calls.flatMap(([r]) => r.sentences.map((s) => s.en))).toEqual([line(3)]);
    // An edited sentence is another sentence.
    const first = (await db.senses.toArray()).find((s) => s.source_sentence === line(1))!;
    await editSense(first.id, { source_sentence_tr: 'Yeni.' }, T + 300);
    expect((await missingCardTurkish()).withoutParts).toBe(1);
  });

  it('never overwrites what the learner typed meanwhile, and an edit drops the parts', async () => {
    const { note } = await add(1);
    const [sense] = await db.senses.where('note_id').equals(note.id).toArray();
    ask.mockImplementationOnce(async (r) => {
      await editSense(sense!.id, { source_sentence_tr: 'Kendi çevirim.' }, T + 100);
      return answer(r);
    });
    await fillCardTurkish();
    expect((await db.senses.get(sense!.id))!.source_sentence_tr).toBe('Kendi çevirim.');
    await fillCardTurkish({ scope: 'all' });
    expect((await analysedForSense(sense!.id))!.parts).not.toBeNull();
    await editSense(sense!.id, { source_sentence_tr: 'Başka.' }, T + 200);
    expect((await db.senses.get(sense!.id))!.source_sentence_parts).toBeNull();
  });
});

describe('two tabs', () => {
  /** The module as another tab of the same browser has it: own memory, the same database. */
  async function otherTab() {
    vi.resetModules();
    const m = await import('./sentenceParts');
    m.setAnalyseForTests(ask);
    m.setPullForTests(async () => {});
    return m;
  }
  /** navigator.locks as browsers have it, enough for one name at a time. */
  function fakeLocks() {
    const tail = new Map<string, Promise<unknown>>();
    return {
      request: (name: string, _o: unknown, fn: () => Promise<unknown>) => {
        const run = (tail.get(name) ?? Promise.resolve()).then(fn);
        tail.set(name, run.catch(() => {}));
        return run;
      },
    };
  }
  afterEach(() => vi.unstubAllGlobals());

  it.each(['locks', 'no locks'])('send a text and the card sentences once (%s)', async (how) => {
    if (how === 'locks') vi.stubGlobal('navigator', { onLine: true, locks: fakeLocks() });
    ask.mockImplementation(async (req) => {
      await new Promise((r) => setTimeout(r, 20));
      return answer(req);
    });
    const id = await save(3);
    await addNoteWithSenses({ term: 'boat', senses: [{ meaning_tr: 'tekne', source_sentence: line(9) }] }, T);
    const other = await otherTab();
    await Promise.all([requestAnalysis(id), other.requestAnalysis(id)]);
    expect(ask).toHaveBeenCalledTimes(1);
    await Promise.all([fillCardTurkish(), other.fillCardTurkish()]);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('a tab closed in the middle does not block the next one for long', async () => {
    const id = await save(1);
    await db.transaction('rw', db.meta, () => setMeta(`sentences_lease:text:${id}`, { by: 'gone', until: Date.now() + 60_000 }));
    expect(await requestAnalysis(id)).toBe('partial');
    expect(ask).not.toHaveBeenCalled();
    await db.transaction('rw', db.meta, () => setMeta(`sentences_lease:text:${id}`, { by: 'gone', until: Date.now() - 1 }));
    expect(await requestAnalysis(id)).toBe('done');
  });
});

describe('a Turkish the device cannot keep', () => {
  it('is not reported as done and is not asked for again and again', async () => {
    await addNoteWithSenses({ term: 'boat', senses: [{ meaning_tr: 'tekne', source_sentence: line(1) }] }, T);
    ask.mockImplementation(async (req) => {
      const r = answer(req);
      return { ...r, sentences: r.sentences.map((s) => ({ ...s, tr: 'a'.repeat(2001), parts: null })) };
    });
    const seen: number[] = [];
    expect(await fillCardTurkish({ onProgress: (p) => seen.push(p.done) })).toBe('partial');
    expect(seen.at(-1)).toBe(0);
    expect((await db.senses.toArray())[0]!.source_sentence_tr).toBeNull();
    expect((await missingCardTurkish()).missing).toBe(0);
    await fillCardTurkish();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('studySentences', () => {
  it('gives the learner’s own sentences first and stores nothing', async () => {
    await addNoteWithSenses({ term: 'boat', senses: [{ meaning_tr: 'tekne', source_sentence: line(99) }] }, T);
    await fillCardTurkish();
    await requestAnalysis(await save(3));
    const before = await db.outbox.count();
    const list = await studySentences({ limit: 3, seed: 1 });
    expect(list.map((s) => s.source)).toEqual(['card', 'text', 'text']);
    expect(list[0]).toMatchObject({ en: line(99), label: 'boat', noteId: expect.any(String) });
    expect(await db.outbox.count()).toBe(before);
    expect(await db.practice_logs.count()).toBe(0);
  });
});

describe('shared example sentences', () => {
  const PARTS = [{ r: 's' as const, en: [[0, 8] as [number, number]], tr: [[0, 5] as [number, number]] }, { r: 'v' as const, en: [[9, 13] as [number, number]], tr: [[6, 11] as [number, number]] }];
  const example = (id: string, patch: Partial<LexiconExample> = {}): LexiconExample => ({
    id, sense_id: 'lx1', context: 'daily', level_band: 'B1', text_en: `The boat came ${id}.`, span: [4, 8],
    translations: { tr: 'Tekne geldi.' }, status: 'active', updated_at: 1,
    parts: [PARTS[0]!, { ...PARTS[1]!, en: [[9, 14 + id.length]] }], ...patch,
  });
  it('bring their parts to the practice, for the learner’s words only, and to the card', async () => {
    await addNoteWithSenses({ term: 'boat', senses: [{ meaning_tr: 'tekne', lexicon_sense_id: 'lx1', source_sentence: 'My boat.', source_sentence_tr: 'Teknem.' }] }, T);
    await db.lexicon_examples.bulkPut([
      example('ok'),
      example('none', { parts: null }),
      example('retired', { status: 'retired' }),
      example('other', { sense_id: 'lx2' }),
      example('hard', { level_band: 'C1', sense_id: 'lx1' }),
      example('skipped'),
    ]);
    await setExampleVerdict('skipped', 'skip', T);
    const list = await studySentences({ limit: 10, seed: 1 });
    expect(list.map((s) => [s.en, s.source, s.label])).toEqual([['The boat came ok.', 'card', 'boat']]);
    expect(ask).not.toHaveBeenCalled();
    await db.lexicon_examples.where('id').notEqual('ok').delete();
    const card = (await db.cards.toArray()).find((c) => c.card_type === 'recognition')!;
    await db.cards.update(card.id, { reps: 1 }); // after the card's own sentence
    expect((await getCardView(card.id, T))!.sentence).toMatchObject({
      exampleId: 'ok', tr: 'Tekne geldi.', parts: [{ r: 's' }, { r: 'v', en: [[9, 16]] }],
    });
    // An edited sentence is no longer the one that was analysed.
    await saveExampleEdit('ok', 'The boat came home ok.', {}, T + 1);
    const edited = (await getCardView(card.id, T + 2))!.sentence!;
    expect(edited).toMatchObject({ exampleId: 'ok', text: 'The boat came home ok.' });
    expect(edited.parts).toBeUndefined();
  });
});

describe('a text the app wrote', () => {
  const pick = (n: number) => ({ note_id: `n${n}`, term: `w${n}`, lemma: `w${n}`, meaning: 'x' });
  const story = {
    prompt_version: 'picked-v1', model: 'm', usage: { used: 1, limit: 5 },
    story: { title: 'Boats', paragraphs: [text(3)], used_lemmas: [], questions: [], glosses: [] },
  };
  const create = () =>
    createPickedStory(
      { picks: [pick(1), pick(2), pick(3)], genre: 'story', length: 'short', difficulty: 'dengeli' } as never,
      { now: T, fetchStory: async () => story as never },
    );
  it('is asked for at once; a failure does not touch the text', async () => {
    const id = await create();
    await vi.waitFor(async () => expect((await analysedSentences(id)).size).toBe(3));
    ask.mockRejectedValue(err('ai_failed'));
    const second = await create();
    expect((await db.texts.get(second))?.body).toBe(text(3));
  });
});
