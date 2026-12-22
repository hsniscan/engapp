// When an answer counts, and what its time says (ADR 0092; audit of 2026-12-21): stray second
// taps, the time to the answer against the learner's own, and cards without a pace (interrupted,
// or shown again by undo). In the whole session screen, for every format.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addNoteWithSenses, db, ensureSettings, getMeta, setMeta } from '@/data';
import { discardLocalData } from '@/data/account';
import { META } from '@/data/meta';
import type { PaceKey, PaceSamples } from '@/domain/pace';
import { CardState, type CardType, Rating } from '@/domain/types';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReviewScreen } from './ReviewScreen';

const DAY = 86_400_000;
const clock = manualClock();

beforeEach(async () => {
  await resetDb();
  localStorage.clear();
  const t = Date.now() - 2 * DAY;
  await ensureSettings(t);
  for (const [i, [term, tr]] of [['bank', 'banka'], ['light', 'hafif'], ['happy', 'mutlu'], ['eager', 'hevesli'], ['calm', 'sakin']].entries())
    await addNoteWithSenses({ term: term!, senses: [{ meaning_tr: tr!, pos: 'noun', source_sentence: `It is ${term} now.`, span: [6, 6 + term!.length] }] }, t + i);
});

/** Only `bank` (and `also`) of this card type is studied, long in review. */
async function only(type: CardType, also: string[] = []) {
  const terms = new Map((await db.notes.toArray()).map((n) => [n.id, n.term]));
  await db.cards.toCollection().modify((c) => {
    const term = terms.get(c.note_id)!;
    if (c.card_type !== type || !(term === 'bank' || also.includes(term))) {
      c.suspended = true;
      return;
    }
    Object.assign(c, {
      unlocked: true, state: CardState.Review, ramp_step: 2, stability: 10, difficulty: 5, reps: 4,
      last_review: Date.now() - 11 * DAY, due: Date.now() - (term === 'bank' ? 3 : 1) * DAY, scheduled_days: 10,
    });
  });
}
const history = (key: PaceKey, ms: number): PaceSamples => ({ [key]: Array.from({ length: 30 }, (_, i) => ({ id: `h${i}`, ms })) });
const logs = async () => (await db.review_logs.toArray()).filter((l) => !l.undo_of);
const stored = async () => (await getMeta<PaceSamples>(META.paceSamples)) ?? {};
const wait = (ms = 60) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const key = (k: string, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: k }));
const tap = (el: HTMLElement) => fireEvent.click(el, { detail: 1 });
const button = (name: string) => screen.getByRole('button', { name });
const word = (text: string) => screen.findByText(text, { selector: 'p[lang="en"]' });

async function open(mode: 'word' | 'production' = 'word') {
  const utils = renderRoute(<ReviewScreen studyMode={mode} />, { path: '/study' });
  if (mode === 'word') await word('bank');
  await wait();
  return utils;
}

/** "Son cevabı geri al" on the end screen, a moment after it came (its own guard drops a stray tap). */
async function undoOnSummary() {
  await screen.findByRole('heading', { level: 1, name: /bu kadar$|bitti$/ });
  clock.settle();
  fireEvent.click(await screen.findByRole('button', { name: /Son cevabı geri al/ }));
}

describe('a second tap on the same place', () => {
  it('after "Cevabı göster" gives no answer; a tap after a moment does', async () => {
    await only('recognition', ['light']);
    await open();
    clock.settle();
    tap(button('Cevabı göster'));
    // No disabled look while the guard is on.
    expect(button('Bilemedim')).toBeEnabled();
    clock.skip(90);
    tap(button('Bilemedim'));
    clock.skip(150);
    tap(button('Bildim'));
    await wait();
    expect(await logs()).toHaveLength(0);
    expect(button('Bildim')).toBeInTheDocument();
    clock.settle();
    tap(button('Bildim'));
    await waitFor(async () => expect(await logs()).toHaveLength(1));
  });

  it('after "Bildim" does not open the next card, by the button or by the card', async () => {
    await only('recognition', ['light']);
    await open();
    clock.settle();
    tap(button('Cevabı göster'));
    clock.settle();
    tap(button('Bildim'));
    await word('light');
    clock.skip(90);
    tap(button('Cevabı göster'));
    tap(screen.getByTestId('study-front'));
    expect(screen.queryByText('hafif')).toBeNull();
    clock.settle();
    tap(button('Cevabı göster'));
    expect(await screen.findByText('hafif')).toBeInTheDocument();
  });

  it('keys are deliberate: Space and 1–4 count at once, a held key does not', async () => {
    await only('recognition', ['light']);
    await open();
    await key(' ');
    await act(() => void fireEvent.keyDown(window, { key: '3', repeat: true }));
    expect(await logs()).toHaveLength(0);
    await key('3');
    await waitFor(async () => expect((await logs()).map((l) => l.rating)).toEqual([Rating.Good]));
  });

  it('typed formats: "Bilmiyorum", then "Devam" and Enter', async () => {
    await only('production');
    await open('production');
    const dontKnow = await screen.findByRole('button', { name: 'Bilmiyorum, göster' });
    // A tap meant for the card before does nothing, and leaves the question usable.
    tap(dontKnow);
    await wait();
    expect(screen.queryByText('Doğrusu bu')).toBeNull();
    clock.settle();
    tap(dontKnow);
    const go = await screen.findByRole('button', { name: 'Devam' });
    clock.skip(90);
    tap(go);
    await key('Enter', document.body);
    await wait();
    expect(await logs()).toHaveLength(0);
    clock.settle();
    tap(go);
    await waitFor(async () => expect((await logs()).map((l) => l.rating)).toEqual([Rating.Again]));
  });

  it('cloze: a stray tap on a choice picks nothing, and "Devam" waits as well', async () => {
    await only('cloze');
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    const choices = await screen.findAllByTestId('cloze-choice');
    const right = choices.find((c) => c.textContent === 'bank')!;
    tap(right);
    expect(screen.queryByTestId('rating-continue')).toBeNull();
    expect(screen.getByTestId('study-front')).toBeInTheDocument();
    clock.settle();
    tap(right);
    const go = screen.getByTestId('rating-continue');
    tap(go);
    await wait();
    expect(await logs()).toHaveLength(0);
    clock.settle();
    tap(go);
    await waitFor(async () => expect(await logs()).toHaveLength(1));
  });
});

describe('"Bildim" by the time to the answer', () => {
  /** Look for `ms`, flip, read the back for `read` ms, say "Bildim". */
  async function knew(ms: number, read = 6_000) {
    clock.skip(ms);
    await key(' ');
    clock.skip(read);
    tap(button('Bildim'));
    await waitFor(async () => expect((await logs()).length).toBeGreaterThan(0));
    return (await logs()).at(-1)!.rating;
  }

  it('reading the back does not make an ordinary answer "Kolay"', async () => {
    await only('recognition');
    // The history of a learner who flips after 2 s and reads for 6 s.
    await setMeta(META.paceSamples, history('recognition:flip', 2_000));
    await open();
    expect(await knew(1_400)).toBe(Rating.Good);
  });

  it('keeps the time to the answer on this device, and undo takes it back', async () => {
    await only('recognition');
    await open();
    await knew(3_000);
    await waitFor(async () => expect((await stored())['recognition:flip']).toHaveLength(1));
    const ms = (await stored())['recognition:flip']![0]!.ms;
    expect(ms).toBeGreaterThanOrEqual(3_000);
    expect(ms).toBeLessThan(6_000);
    // Local only: nothing about it waits for the server.
    expect((await db.outbox.toArray()).some((o) => JSON.stringify(o).includes('pace'))).toBe(false);
    await undoOnSummary();
    await word('bank');
    await waitFor(async () => expect((await stored())['recognition:flip']).toHaveLength(0));
  });

  it('is forgotten with the local data of another person', async () => {
    await setMeta(META.paceSamples, history('recognition:flip', 2_000));
    await discardLocalData('user-1');
    expect(await stored()).toEqual({});
  });

  it('a card shown again by undo has no pace: İyi, and its time is not kept', async () => {
    await only('recognition');
    await setMeta(META.paceSamples, history('recognition:flip', 6_000));
    await open();
    expect(await knew(5_000)).toBe(Rating.Good);
    await undoOnSummary();
    await word('bank');
    // The answer is known now, so it comes at once.
    clock.skip(700);
    await key(' ');
    clock.settle();
    tap(button('Bildim'));
    await waitFor(async () => expect(await logs()).toHaveLength(2));
    expect((await logs()).map((l) => l.rating)).toEqual([Rating.Good, Rating.Good]);
    await wait();
    expect((await stored())['recognition:flip']!.filter((s) => !s.id.startsWith('h'))).toEqual([]);
  });

  describe('an interruption before the answer: no pace', () => {
    let visibility: DocumentVisibilityState = 'visible';
    beforeEach(() => {
      visibility = 'visible';
      vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    });
    afterEach(() => vi.restoreAllMocks());
    const setVisibility = (v: DocumentVisibilityState) =>
      act(() => {
        visibility = v;
        document.dispatchEvent(new Event('visibilitychange'));
      });

    it('the page was hidden', async () => {
      await only('recognition');
      await open();
      setVisibility('hidden');
      clock.skip(20_000);
      setVisibility('visible');
      expect(await knew(1_000)).toBe(Rating.Good);
      await wait();
      expect(await stored()).toEqual({});
    });

    it('a sheet was open over the question', async () => {
      await only('recognition');
      await open();
      fireEvent.keyDown(button('Kart seçenekleri'), { key: 'Enter' });
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Kartı düzenle' }));
      const dialog = await screen.findByRole('dialog');
      clock.skip(20_000);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(await knew(1_000)).toBe(Rating.Good);
      await wait();
      expect(await stored()).toEqual({});
    });

    it('after the answer it changes nothing: 20 s of thinking stay Zor', async () => {
      await only('recognition');
      await open();
      clock.skip(20_000);
      await key(' ');
      setVisibility('hidden');
      setVisibility('visible');
      clock.settle();
      tap(button('Bildim'));
      await waitFor(async () => expect((await logs()).map((l) => l.rating)).toEqual([Rating.Hard]));
    });
  });
});

describe('"Neredeyse" (a typing slip)', () => {
  it('is Zor on "Devam", and "Aslında bildim" raises it by touch', async () => {
    await only('production');
    await open('production');
    fireEvent.change(await screen.findByTestId('answer-input'), { target: { value: 'bnak' } });
    clock.settle();
    tap(button('Kontrol et'));
    expect(await screen.findByTestId('rating-continue')).toHaveAttribute('data-rating', 'hard');
    expect(screen.getAllByTestId('rating-correct').map((b) => b.textContent)).toEqual(['Aslında bildim', 'Aslında bilemedim']);
    clock.settle();
    tap(button('Aslında bildim'));
    await waitFor(async () => expect((await logs()).map((l) => l.rating)).toEqual([Rating.Good]));
  });
});
