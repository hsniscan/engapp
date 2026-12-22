// The end of a session (decision 0092): what it says in each state of the day.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addNoteWithSenses, db, ensureSettings, getCardView, updateSettings } from '@/data';
import { CardState, Rating, type RatingValue } from '@/domain/types';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { SessionSummary, type SessionSummaryProps } from './SessionSummary';
import type { SessionAnswer } from './useReviewSession';

const DAY = 86_400_000;
const clock = manualClock();
const MEANINGS: Record<string, string> = {
  reluctant: 'isteksiz',
  barely: 'zar zor',
  afford: 'gücü yetmek',
  cope: 'başa çıkmak',
};

beforeEach(async () => {
  await resetDb();
  await ensureSettings(Date.now() - 9 * DAY);
});

/** The word is on a card, studied, and due in `days` days. */
async function word(term: string, days = 5): Promise<string> {
  await addNoteWithSenses({ term, senses: [{ meaning_tr: MEANINGS[term] ?? term }] });
  const note = (await db.notes.toArray()).find((n) => n.term === term)!;
  await db.cards.where('note_id').equals(note.id).modify((c) => {
    if (c.card_type === 'recognition')
      Object.assign(c, {
        state: CardState.Review,
        reps: 3,
        stability: 10,
        difficulty: 5,
        last_review: Date.now() - DAY,
        due: Date.now() + days * DAY,
      });
  });
  return note.id;
}

async function answer(term: string, rating: RatingValue): Promise<SessionAnswer> {
  const note = (await db.notes.toArray()).find((n) => n.term === term)!;
  const card = (await db.cards.where('note_id').equals(note.id).toArray()).find(
    (c) => c.card_type === 'recognition',
  )!;
  return {
    cardId: card.id,
    kind: 'review',
    rating,
    durationMs: 3000,
    logId: null,
    view: (await getCardView(card.id))!,
  };
}

function show(answers: SessionAnswer[], props: Partial<SessionSummaryProps> = {}) {
  return renderRoute(
    <SessionSummary
      answers={answers}
      start={{ todayActive: true, streak: 3 }}
      settled={() => Promise.resolve()}
      canUndo={false}
      onUndo={() => {}}
      studyMode="word"
      {...props}
    />,
    { path: '/study' },
  );
}

const headline = (name: string) => screen.findByRole('heading', { level: 1, name: (n) => n.replace(/\s+/g, ' ') === name });

describe('SessionSummary', () => {
  it('the day is done: recall with the right suffix, tomorrow, the hard words with their meanings', async () => {
    for (const w of ['reluctant', 'barely', 'afford']) await word(w, 1);
    await word('cope', 9);
    show([
      await answer('reluctant', Rating.Again),
      await answer('barely', Rating.Good),
      await answer('afford', Rating.Easy),
      await answer('reluctant', Rating.Good),
      await answer('cope', Rating.Hard),
    ]);
    await headline('Bugünlük bu kadar');
    expect(screen.getByTestId('summary-words')).toHaveTextContent("4 kelimenin 3'ünü hatırladın.");
    expect(screen.getByTestId('summary-next-due')).toHaveTextContent('Yarın seni 3 kelime bekliyor.');
    const rows = within(screen.getByTestId('summary-hard-words')).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(['reluctantisteksiz']);
    expect(within(rows[0]!).getByText('reluctant')).toHaveAttribute('lang', 'en');
  });

  it('at most five hard words', async () => {
    const terms = ['ant', 'bee', 'cat', 'dog', 'eel', 'fox', 'gnu'];
    for (const w of terms) await word(w);
    show(await Promise.all(terms.map((w) => answer(w, Rating.Again))));
    await headline('Bugünlük bu kadar');
    // Nothing remembered is said as work done, not as "0'ını hatırladın".
    expect(screen.getByTestId('summary-words')).toHaveTextContent('7 kelime çalıştın.');
    expect(within(screen.getByTestId('summary-hard-words')).getAllByRole('listitem')).toHaveLength(5);
  });

  it('words left today: another headline, and "Devam et" comes first', async () => {
    await word('cope');
    await word('barely', -1);
    show([await answer('cope', Rating.Good)]);
    await headline('Şimdilik bu kadar');
    expect(screen.getByTestId('summary-next-due')).toHaveTextContent('Bugün 1 kelime daha var.');
    expect(screen.getByTestId('summary-next')).toHaveAttribute('href', '/study?mode=word');
    expect(screen.getByRole('link', { name: 'Bitir' })).toHaveAttribute('href', '/');
    expect(screen.queryByTestId('summary-more-new')).toBeNull();
  });

  it('learning steps that wait: the day is not called finished', async () => {
    const id = await word('cope');
    await db.cards.where('note_id').equals(id).modify((c) => {
      if (c.card_type === 'recognition')
        Object.assign(c, { state: CardState.Learning, due: Date.now() + 40 * 60_000 });
    });
    // The study day ends at 04:00; keep the step inside it whenever the test runs.
    await updateSettings({ day_start_hour: (new Date().getUTCHours() + 12) % 24, timezone: 'UTC' });
    show([await answer('cope', Rating.Again)]);
    await headline('Şimdilik bu kadar');
    expect(screen.getByTestId('summary-next-due')).toHaveTextContent(
      /^1 kelime \d+ dk sonra yeniden gelecek\.$/,
    );
    expect(screen.queryByTestId('summary-next')).toBeNull();
  });

  it.each<[string, Partial<SessionSummaryProps>]>([
    ['another study mode', { studyMode: 'production' }],
    ['a deck', { extra: true }],
  ])('%s does not claim the day', async (_name, props) => {
    await word('cope');
    show([await answer('cope', Rating.Good)], props);
    await headline('Bu tur bitti');
    expect(screen.queryByText(/Bugünlük/)).toBeNull();
  });

  it('"N yeni kelime daha" opens that many new words today and starts them', async () => {
    await word('cope');
    await updateSettings({ daily_new_limit: 0 });
    for (const w of ['ant', 'bee', 'cat', 'dog', 'eel', 'fox', 'gnu'])
      await addNoteWithSenses({ term: w, senses: [{ meaning_tr: w }] });
    const { router } = show([await answer('cope', Rating.Good)]);
    await headline('Bugünlük bu kadar');
    const more = await screen.findByTestId('summary-more-new');
    expect(more).toHaveTextContent('5 yeni kelime daha');
    const extra = async () =>
      (await db.meta.toArray()).filter((m) => m.key.startsWith('extra_new:')).map((m) => m.value);
    expect(await extra()).toEqual([]);
    clock.settle();
    fireEvent.click(more);
    await waitFor(() => expect(router.state.location.search).toBe('?mode=word'));
    expect(await extra()).toEqual([expect.objectContaining({ word: 5 })]);
  });

  it('the second tap of a double tap on the last "Bildim" presses no button (400 ms, tapGuard)', async () => {
    await word('cope');
    let store = () => {};
    const settled = new Promise<void>((r) => (store = r));
    const onUndo = vi.fn();
    const { router } = show([await answer('cope', Rating.Good)], { settled: () => settled, canUndo: true, onUndo });
    clock.skip(5_000);
    store();
    await headline('Bugünlük bu kadar');
    // Counted from when the buttons came, not from when the screen opened.
    clock.skip(250);
    fireEvent.click(screen.getByRole('link', { name: 'Bitir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Son cevabı geri al' }));
    expect(router.state.location.pathname).toBe('/study');
    expect(onUndo).not.toHaveBeenCalled();
    // A tap that was meant works.
    clock.skip(150);
    fireEvent.click(screen.getByRole('link', { name: 'Bitir' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('waits for the stored answers; undo stays; the streak shows only when this session extended it', async () => {
    await word('cope');
    let store = () => {};
    const settled = new Promise<void>((r) => (store = r));
    const onUndo = vi.fn();
    show([await answer('cope', Rating.Good)], {
      settled: () => settled,
      canUndo: true,
      onUndo,
      learnedToday: 1,
    });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    store();
    await headline('Bugünlük bu kadar');
    expect(screen.getByTestId('summary-quiet')).toHaveTextContent(/^1 kelime öğrendin$/);
    clock.settle();
    fireEvent.click(screen.getByRole('button', { name: 'Son cevabı geri al' }));
    expect(onUndo).toHaveBeenCalledOnce();
  });
});
