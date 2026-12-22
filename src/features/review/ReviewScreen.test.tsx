import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, db, ensureSettings, setMeta, updateSettings } from '@/data';
import { META } from '@/data/meta';
import type { PaceKey } from '@/domain/pace';
import { CardState, Rating } from '@/domain/types';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReviewScreen } from './ReviewScreen';

const DAY = 86_400_000;

beforeEach(async () => {
  await resetDb();
  const t = Date.now() - 2 * DAY;
  await ensureSettings(t);
  await addNoteWithSenses(
    {
      term: 'bank',
      ipa: '/bæŋk/',
      senses: [
        {
          meaning_tr: 'banka',
          gloss_en: 'a place for money',
          source_sentence: 'I went to the bank.',
          span: [14, 18],
        },
        {
          meaning_tr: 'kıyı',
          gloss_en: 'the land beside a river',
          source_sentence: 'We sat on the bank of the river.',
          span: [10, 14],
        },
      ],
    },
    t,
  );
  await addNoteWithSenses({ term: 'light', senses: [{ meaning_tr: 'hafif' }] }, t + 1000);
});

const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));
const term = (text: string) => screen.findByText(text, { selector: 'p[lang="en"]' });

describe('review session', () => {
  it('flips with Space, answers with 1–4 only after flipping, undoes with Z and ends with a summary', async () => {
    renderRoute(<ReviewScreen />, { path: '/review' });

    // Recognition front: term + the first sense's sentence with the term marked.
    await term('bank');
    expect(screen.getByText('bank', { selector: 'mark' })).toBeInTheDocument();
    expect(screen.queryByText('kıyı')).not.toBeInTheDocument();

    // Number keys do nothing before the flip.
    await press('4');
    expect(await db.review_logs.count()).toBe(0);

    await press(' ');
    // Back: both senses numbered, the shown one (sense 1) flagged.
    expect(await screen.findByText('kıyı')).toBeInTheDocument();
    expect(screen.getByText('banka')).toBeInTheDocument();
    expect(screen.getByText(/cümledeki anlam/)).toBeInTheDocument();
    // Two answers, no ratings to weigh (ADR 0092); the keys 1–4 stay exact.
    const group = screen.getByRole('group', { name: 'Hatırladın mı?' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Bilemedim', 'Bildim']);
    expect(screen.queryByRole('button', { name: /Kolay/ })).toBeNull();

    await press('4');
    await term('light');
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    const log = (await db.review_logs.toArray())[0]!;
    expect(log.rating).toBe(4);
    expect(log.duration_ms).toBeLessThanOrEqual(60_000);
    expect(log.shown_sense_id).not.toBeNull();

    // Undo brings the card back face up and adds an undo row (logs are never changed).
    await screen.findByRole('button', { name: 'Son cevabı geri al (Z)' });
    await press('z');
    await term('bank');
    await waitFor(async () =>
      expect(await db.review_logs.filter((l) => l.undo_of === log.id).count()).toBe(1),
    );
    expect(screen.getByText('0 / 2')).toBeInTheDocument();

    await press(' ');
    await screen.findByText('kıyı');
    await press('4');
    await term('light');
    await press(' ');
    await screen.findByText('hafif');
    await press('4');

    // Today's words are really finished: the day's headline, and focus starts there (ADR 0092).
    const title = await screen.findByRole('heading', { level: 1, name: /^Bugünlük\s+bu kadar$/ });
    await waitFor(() => expect(title).toHaveFocus());
    // Words, not answers. The result is announced.
    const words = screen.getByTestId('summary-words');
    expect(words).toHaveTextContent('2 kelimenin hepsini hatırladın.');
    expect(words.closest('[role="status"]')).not.toBeNull();
    // Nothing was missed: no list of hard words; no bars or percentages either.
    expect(screen.queryByText('Bugün zorlayanlar')).toBeNull();
    expect(screen.queryByText('Kolay')).toBeNull();
    expect(screen.getByTestId('summary-quiet')).toHaveTextContent('1 günlük seri');
    expect(screen.getByRole('link', { name: 'Bitir' })).toHaveAttribute('href', '/');
    // No new word is waiting, so none is offered.
    await waitFor(() => expect(screen.queryByTestId('summary-more-new')).toBeNull());
  }, 20_000);

  it('counts cards, not answers: a learning step shows as "+1 tekrar" (ADR 0055)', async () => {
    renderRoute(<ReviewScreen studyMode="word" />, { path: '/study' });
    await term('bank');
    expect(screen.getByTestId('study-progress')).toHaveTextContent('0 / 2');
    await press(' ');
    await screen.findByText('kıyı');
    await press('1'); // Again: back in a minute
    await term('light');
    await waitFor(() =>
      expect(screen.getByTestId('study-progress')).toHaveTextContent('1 / 2+1 tekrar'),
    );
    await press(' ');
    await screen.findByText('hafif');
    await press('4');
    // The 1-minute step comes back early (learn-ahead), the total stays 2 cards.
    await term('bank');
    await waitFor(() =>
      expect(screen.getByTestId('study-progress')).toHaveTextContent('2 / 2+1 tekrar'),
    );
  }, 20_000);

  it('"Oturum uzunluğu" caps the session at that many cards (v0.5.2)', async () => {
    for (const w of ['apple', 'river', 'stone', 'cloud', 'grass']) await addNoteWithSenses({ term: w, senses: [{ meaning_tr: w }] });
    await updateSettings({ study_options: { session_cards: 5 } });
    renderRoute(<ReviewScreen studyMode="word" />, { path: '/study' });
    await term('bank');
    expect(screen.getByTestId('study-progress')).toHaveTextContent('0 / 5');
  });

  it('shows a calm empty state when nothing is due', async () => {
    await db.cards.toCollection().modify({ suspended: true });
    renderRoute(<ReviewScreen />, { path: '/review' });
    expect(await screen.findByRole('heading', { name: 'Bugünlük bitti' })).toBeInTheDocument();
    // One button; the × is the way back to Bugün.
    expect(screen.getByRole('link', { name: 'Biraz daha çalış' })).toHaveAttribute('href', '/study/more');
    expect(screen.getByRole('link', { name: 'Oturumu bitir' })).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('skips a card that is deleted while it is on screen', async () => {
    renderRoute(<ReviewScreen />, { path: '/review' });
    await term('bank');
    const bank = (await db.cards.filter((c) => c.card_type === 'recognition').first())!;
    await db.cards.update(bank.id, { deleted_at: Date.now() });
    await term('light');
  });
});

// ADR 0092: "Bildim" is stored as Zor, İyi or Kolay from the time to the flip, against the
// user's own recent times to the flip (a median of 5 s here: slow above 10 s, fast up to 2 s).
describe('"Bildim" by the pace of the answer', () => {
  const clock = manualClock();

  async function reviewCardWithHistory(key: PaceKey = 'recognition:flip') {
    const card = (await db.cards.filter((c) => c.card_type === 'recognition').first())!;
    const other = (await db.cards.filter((c) => c.card_type === 'recognition' && c.id !== card.id).first())!;
    await db.cards.update(other.id, { suspended: true });
    await setMeta(META.paceSamples, { [key]: Array.from({ length: 20 }, (_, i) => ({ id: `h${i}`, ms: 5_000 })) });
    await db.cards.update(card.id, {
      state: CardState.Review,
      ramp_step: 2,
      stability: 10,
      difficulty: 5,
      reps: 4,
      last_review: Date.now() - 11 * DAY,
      due: Date.now() - DAY,
      scheduled_days: 10,
    });
    return card.id;
  }

  /** Show the card, look at it for `ms`, flip, say "Bildim"; the stored rating. */
  async function knewAfter(ms: number, cardId: string): Promise<number> {
    renderRoute(<ReviewScreen studyMode="word" />, { path: '/study' });
    await term('bank');
    // The limits are read once at the start of the session.
    await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
    clock.skip(ms);
    await press(' ');
    clock.settle();
    fireEvent.click(await screen.findByRole('button', { name: 'Bildim' }));
    const mine = () => db.review_logs.where('card_id').equals(cardId).toArray();
    await waitFor(async () => expect(await mine()).toHaveLength(1));
    return (await mine())[0]!.rating;
  }

  it('slow: Zor', async () => {
    expect(await knewAfter(14_000, await reviewCardWithHistory())).toBe(Rating.Hard);
  });
  it('at the usual pace: İyi', async () => {
    expect(await knewAfter(5_000, await reviewCardWithHistory())).toBe(Rating.Good);
  });
  it('very fast: Kolay', async () => {
    expect(await knewAfter(700, await reviewCardWithHistory())).toBe(Rating.Easy);
  });
  it('after a minute away: İyi', async () => {
    expect(await knewAfter(61_000, await reviewCardWithHistory())).toBe(Rating.Good);
  });
  it('typed answers do not count towards the pace of a flip: İyi, not Kolay', async () => {
    expect(await knewAfter(700, await reviewCardWithHistory('recognition:typed'))).toBe(Rating.Good);
  });
});
