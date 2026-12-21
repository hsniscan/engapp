import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addNoteWithSenses,
  answerCard,
  db,
  ensureSettings,
  getMeta,
  getStudyQueue,
  setMeta,
  updateGoals,
} from '@/data';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { useAddSheetOpen } from '@/features/add/addSheetStore';
import { finishOnboarding } from '@/features/onboarding/state';
import { HomeScreen } from './HomeScreen';
import { STAGE_RULE_NOTE_KEY } from './todayQueries';

beforeEach(async () => {
  await resetDb();
  await ensureSettings(Date.now() - 3 * 86_400_000);
});

function SheetProbe() {
  return <span data-testid="sheet-state">{useAddSheetOpen() ? 'open' : 'closed'}</span>;
}

/** The note slot has decided: its last note (the goal prompt) is in, and the others had time. */
async function notesSettled() {
  await screen.findByTestId('home-goals');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
}

describe('Bugün', () => {
  it('welcomes a brand-new user and opens the Add sheet', async () => {
    // Past the first-run onboarding (features/onboarding has its own tests).
    finishOnboarding();
    renderRoute(
      <>
        <HomeScreen />
        <SheetProbe />
      </>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hoş geldin' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('today-hero')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'İlk kelimeni ekle' }));
    expect(screen.getByTestId('sheet-state')).toHaveTextContent('open');
    // A first-time user never needs the "rule changed" note.
    await act(async () => {});
    expect(await getMeta(STAGE_RULE_NOTE_KEY)).toBe(true);
  });

  it('is one thing to do: how many words, one button; it updates live after answers', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    await addNoteWithSenses({ term: 'light', senses: [{ meaning_tr: 'hafif' }] });
    renderRoute(<HomeScreen />);

    const hero = await screen.findByTestId('today-hero');
    expect(within(hero).getByRole('heading', { level: 1 })).toHaveTextContent('Bugün 2 kelime');
    // Only what there is (no "0 tekrar"), then the time.
    expect(within(hero).getByTestId('today-split')).toHaveTextContent(/^2 yeniYaklaşık \d+ dakika$/);
    // The progress line comes with the first finished card.
    expect(within(hero).queryByRole('progressbar')).toBeNull();
    const links = within(hero).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Çalışmaya başla');
    expect(links[0]).toHaveAttribute('href', '/study?mode=word');
    // Profil is the round button at the top (ADR 0092).
    expect(screen.getByRole('link', { name: 'Profil' })).toHaveAttribute('href', '/profile');

    // Answer every word card (Easy graduates them): first the progress, then the calm "done".
    const [first, second] = (await getStudyQueue()).items;
    await answerCard({ card_id: first!.card_id, rating: 4, duration_ms: 5000 });
    expect(await screen.findByRole('progressbar', { name: 'Bugünün kelime çalışması' })).toHaveAttribute(
      'aria-valuetext',
      'Bugün 1 / 2 kart',
    );
    await waitFor(() => expect(screen.getByTestId('start-study')).toHaveTextContent('Devam et'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bugün 1 kelime');

    await answerCard({ card_id: second!.card_id, rating: 4, duration_ms: 5000 });
    const done = await screen.findByTestId('today-hero-done');
    expect(within(done).getByRole('heading', { name: 'Bugünlük tamam' })).toBeInTheDocument();
    expect(within(done).getByText('0 tekrar · 2 yeni kart')).toBeInTheDocument();
    expect(within(done).getByRole('status')).toHaveTextContent(/Sıradaki çalışma|Yarın/);
    expect(screen.queryByRole('link', { name: /Devam et|başla/ })).toBeNull();
    expect(await db.daily_activity.count()).toBe(1);
  });

  it('the other ways to study are one quiet line, not part of the day (ADR 0079, 0092)', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    renderRoute(<HomeScreen />);
    const other = await screen.findByTestId('extra-study');
    expect(other).toHaveAttribute('href', '/study');
    expect(other).toHaveTextContent('Başka türlü çalış');
    expect(within(await screen.findByTestId('today-hero')).queryByText(/Üretim|Boşluk|Dikte/)).toBeNull();
  });

  it('is done when the word study is, even while an extra mode still has cards (ADR 0079)', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    // Kelime has nothing today; Üretim has one card open.
    await db.cards.where('card_type').equals('recognition').modify({ suspended: true });
    await db.cards.where('card_type').equals('production').modify({ unlocked: true });
    renderRoute(<HomeScreen />);
    await screen.findByTestId('today-hero-done');
    expect(screen.queryByTestId('today-hero')).toBeNull();
    expect(await screen.findByTestId('extra-study')).toHaveAttribute('href', '/study');
  });

  it('word counts, the word bank and shortcuts are not on Bugün any more (ADR 0092)', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    renderRoute(<HomeScreen />);
    await screen.findByTestId('extra-study');
    await screen.findByTestId('home-goals');
    expect(document.querySelector('a[href="/decks?tab=bank"]')).toBeNull();
    expect(screen.queryByText('Kısayollar')).toBeNull();
    expect(screen.queryByText(/öğrendiğin kelime/i)).toBeNull();
  });

  it('offers daily-goal presets when no goal is set, then shows the goal under the streak', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    renderRoute(<HomeScreen />);
    const goals = await screen.findByTestId('home-goals');
    expect(screen.queryByTestId('goal-day')).toBeNull();
    fireEvent.click(within(goals).getByRole('button', { name: '15 dk' }));
    expect(await screen.findByTestId('goal-day')).toHaveTextContent('Bugünkü hedefin: 0/15 dk');
    expect(screen.queryByTestId('home-goals')).toBeNull();
  });

  it('opens the streak sheet from the streak line', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    renderRoute(<HomeScreen />);
    fireEvent.click(await screen.findByTestId('today-streak'));
    const sheet = await screen.findByTestId('streak-sheet');
    expect(sheet).toHaveTextContent('en az bir kart');
    expect(await within(sheet).findByTestId('streak-protection')).toHaveTextContent(
      'Bu ay 2 / 2 koruma kaldı.',
    );
    expect(sheet).toHaveTextContent('seriye sayılmaz');
  });

  it('links the goal line to the goal editor, and says when the goal is reached', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    await addNoteWithSenses({ term: 'light', senses: [{ meaning_tr: 'hafif' }] });
    await updateGoals({ day_minutes: 5, week_minutes: 60, target_level: 'C1' });
    renderRoute(<HomeScreen />);
    const goal = await screen.findByTestId('goal-day');
    expect(goal).toHaveTextContent('Bugünkü hedefin: 0/5 dk');
    expect(goal).toHaveAttribute('href', '/progress?edit=goals');
    await answerCard({
      card_id: (await getStudyQueue()).items[0]!.card_id,
      rating: 3,
      duration_ms: 60_000,
    });
    await waitFor(() => expect(goal).toHaveTextContent('Bugünkü hedefin: 1/5 dk'));
    await db.daily_activity.toCollection().modify({ time_ms: 5 * 60_000 });
    await waitFor(() => expect(goal).toHaveTextContent('Bugünkü hedefin tamam'));
  });

  it('shows the stricter-rule note once to an existing user, until it is closed', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    // The Dexie v26 upgrade arms the note on devices that already had data.
    await setMeta(STAGE_RULE_NOTE_KEY, false);
    renderRoute(<HomeScreen />);
    const note = await screen.findByTestId('stage-rule-note');
    expect(note).toHaveTextContent('Öğrenilmiş sayma kuralı değişti');
    expect(note).toHaveTextContent('üç ayrı günde doğru bilinince öğrenildi sayılıyor');
    fireEvent.click(within(note).getByRole('button', { name: 'Kapat' }));
    await notesSettled();
    expect(screen.queryByTestId('stage-rule-note')).toBeNull();
    expect(await getMeta(STAGE_RULE_NOTE_KEY)).toBe(true);
  });

  it('never shows the note on a fresh install', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    renderRoute(<HomeScreen />);
    await notesSettled();
    expect(screen.queryByTestId('stage-rule-note')).toBeNull();
  });

  it('keeps the note hidden once seen', async () => {
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    await setMeta(STAGE_RULE_NOTE_KEY, true);
    renderRoute(<HomeScreen />);
    await notesSettled();
    expect(screen.queryByTestId('stage-rule-note')).toBeNull();
  });
});
