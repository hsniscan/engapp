import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, db, ensureSettings } from '@/data';
import { Rating } from '@/domain/types';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReviewScreen } from './ReviewScreen';
import { StudyModesPage } from './StudyModesPage';

const DAY = 86_400_000;

beforeEach(async () => {
  await resetDb();
  const t = Date.now() - 2 * DAY;
  await ensureSettings(t);
  await addNoteWithSenses(
    {
      term: 'reluctant',
      ipa: '/rɪˈlʌktənt/',
      senses: [
        {
          meaning_tr: 'isteksiz',
          pos: 'adjective',
          source_sentence: 'She was reluctant to leave.',
          span: [8, 17],
        },
      ],
    },
    t,
  );
  for (const [i, term] of ['eager', 'willing', 'curious', 'happy'].entries())
    await addNoteWithSenses(
      { term, senses: [{ meaning_tr: `anlam ${i}`, pos: 'adjective' }] },
      t + 1000 + i,
    );
  // Only the word under test has open production and cloze cards; recognition cards wait.
  const notes = await db.notes.toArray();
  const reluctant = notes.find((n) => n.term === 'reluctant')!;
  await db.cards.toCollection().modify((c) => {
    if (c.note_id === reluctant.id && c.card_type !== 'recognition') c.unlocked = true;
    else if (c.card_type === 'recognition') c.suspended = true;
  });
});

describe('Üretim session', () => {
  it('checks a typed answer, shows the letter diff and goes on with one button', async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });

    expect(await screen.findByText('isteksiz')).toBeInTheDocument();
    // The term is not on the front.
    expect(screen.queryByText('reluctant', { selector: 'p[lang="en"]' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /İlk harfi göster/ }));
    expect(screen.getByTestId('first-letter')).toHaveTextContent('r________');

    await user.type(screen.getByTestId('answer-input'), 'reluctent{Enter}');
    expect(await screen.findByText('Neredeyse: bir harf farklı')).toBeInTheDocument();
    expect(screen.getByTestId('right-answer')).toHaveAttribute('data-answer', 'reluctant');
    expect(document.querySelector('[data-diff="wrong"]')).toHaveTextContent('e');
    expect(document.querySelector('[data-diff="right"]')).toHaveTextContent('a');
    // One letter off, with a hint: Zor. No rating to weigh, one "Devam" (ADR 0092).
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'hard');
    expect(screen.queryByRole('button', { name: 'Bildim' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Devam' }));
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    expect((await db.review_logs.toArray())[0]!.rating).toBe(Rating.Hard);
  });

  it('from Öğrenildi shows only the meaning; the sentence is a hint (B2 format ladder)', async () => {
    const user = userEvent.setup();
    const prod = (await db.cards.toArray()).find((c) => c.card_type === 'production')!;
    await db.cards.update(prod.id, {
      state: 2,
      ramp_step: 3,
      stability: 30,
      difficulty: 5,
      reps: 5,
      last_review: Date.now() - 20 * DAY,
      due: Date.now() - DAY,
      scheduled_days: 20,
    });
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    expect(await screen.findByText('isteksiz')).toBeInTheDocument();
    expect(screen.queryByText(/She was/)).toBeNull();
    await user.click(screen.getByTestId('sentence-hint'));
    expect(screen.getByText(/She was/)).toBeInTheDocument();
    await user.type(screen.getByTestId('answer-input'), 'reluctant{Enter}');
    expect(await screen.findByText('Doğru')).toBeInTheDocument();
    // Seeing the sentence counts as a hint: Zor.
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'hard');
  });

  it('"Bilmiyorum, göster" reveals the answer and counts as Tekrar', async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    await user.click(await screen.findByRole('button', { name: 'Bilmiyorum, göster' }));
    expect(await screen.findByText('Doğrusu bu')).toBeInTheDocument();
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');
  });

  it('"aklımdan" has no check: the learner says "Bildim" or "Bilemedim" (ADR 0092)', async () => {
    const user = userEvent.setup();
    try {
      renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
      await screen.findByText('isteksiz');
      await user.click(screen.getByRole('button', { name: /Yazmadan, aklımdan/ }));
      fireEvent.keyDown(document.body, { key: ' ' });
      const group = await screen.findByRole('group', { name: 'Hatırladın mı?' });
      expect(within(group).getAllByRole('button')).toHaveLength(2);
      expect(screen.queryByTestId('rating-continue')).toBeNull();
      await user.click(within(group).getByRole('button', { name: 'Bildim' }));
      await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
      expect((await db.review_logs.toArray())[0]!.rating).toBe(Rating.Good);
    } finally {
      localStorage.clear();
    }
  });
});

describe('Boşluk doldurma session', () => {
  it('offers four choices from the collection and marks the pick', async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    const group = await screen.findByRole('group', { name: 'Seçenekler' });
    const choices = await waitFor(() => {
      const b = group.querySelectorAll('button');
      expect(b).toHaveLength(4);
      return [...b];
    });
    const wrong = choices.find((b) => b.textContent !== 'reluctant')!;
    const wrongText = wrong.textContent!;
    // v0.5.3 A3: no "Kontrol et"; a tap on a choice checks it at once.
    expect(screen.queryByRole('button', { name: 'Kontrol et' })).toBeNull();
    await user.click(wrong);

    expect(await screen.findByText('Bu sefer olmadı')).toBeInTheDocument();
    expect(document.querySelector('[data-choice="right"]')).toHaveTextContent('reluctant');
    expect(document.querySelector('[data-choice="picked"]')).toHaveTextContent(wrongText);
    expect(screen.getByText('Seçtiğin kelime')).toBeInTheDocument();
    // "Devam" applies the result of the check.
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');

    await user.click(screen.getByTestId('rating-continue'));
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    const [log] = await db.review_logs.toArray();
    expect(log).toMatchObject({ rating: Rating.Again, answer_mode: 'choice' });
  });

  it('a right pick counts as Zor (a choice is not recall, B2) and Enter goes on', async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    const group = await screen.findByRole('group', { name: 'Seçenekler' });
    const right = await waitFor(() => {
      const b = [...group.querySelectorAll('button')].find((x) => x.textContent === 'reluctant');
      expect(b).toBeTruthy();
      return b!;
    });
    await user.click(right);
    expect(await screen.findByTestId('rating-continue')).toHaveAttribute('data-rating', 'hard');
    // 2026-11-26 #3: the reason is said; the learner does not wonder why the word is back early.
    expect(screen.getByTestId('rating-reason')).toHaveTextContent('Seçenekten bildin, bu kelime biraz daha erken gelecek.');
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    expect((await db.review_logs.toArray())[0]).toMatchObject({ rating: Rating.Hard, answer_mode: 'choice' });
  });

  it('can be answered by typing', async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    await user.click(await screen.findByRole('button', { name: /Seçenek yerine yazarak cevapla/ }));
    await user.type(screen.getByTestId('answer-input'), 'Reluctant{Enter}');
    expect(await screen.findByText('Doğru')).toBeInTheDocument();
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'good');
    expect(screen.queryByTestId('rating-reason')).toBeNull();
    await user.click(screen.getByTestId('rating-continue'));
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    expect((await db.review_logs.toArray())[0]).toMatchObject({ rating: Rating.Good, answer_mode: 'typed' });
  });

  it('is typed only once the card is Öğrenildi (format ladder, B2)', async () => {
    const cloze = (await db.cards.toArray()).find((c) => c.card_type === 'cloze')!;
    await db.cards.update(cloze.id, {
      state: 2,
      ramp_step: 3,
      stability: 30,
      difficulty: 5,
      reps: 5,
      last_review: Date.now() - 20 * DAY,
      due: Date.now() - DAY,
      scheduled_days: 20,
    });
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    expect(await screen.findByTestId('answer-input')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Seçenekler' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Seçenek yerine yazarak cevapla/ })).toBeNull();
  });
});

describe('study modes picker', () => {
  it('shows Kelime çalışma as the daily study and the others as extra practice (ADR 0079)', async () => {
    renderRoute(<StudyModesPage />, { path: '/study' });
    const production = await screen.findByTestId('study-mode-production');
    expect(production).toHaveAttribute('href', '/study?mode=production');
    await waitFor(() => expect(production).toHaveTextContent('1'));
    expect(screen.getByTestId('study-mode-word')).toHaveTextContent('0');
    expect(screen.getByTestId('study-mode-word')).toHaveTextContent('Günlük');
    expect(screen.getByRole('heading', { name: 'Ekstra çalışma' })).toBeInTheDocument();
    // The daily word study is done: Üretim's card does not keep the day open.
    expect(screen.getByText('Bugünlük kelime çalışman bitti')).toBeInTheDocument();
    expect(screen.getByTestId('study-more')).toHaveAttribute('href', '/study/more');
    expect(screen.queryByTestId('study-start')).toBeNull();
    // Dikte cannot give cards on this device (no dictation cards): not listed (ADR 0055).
    expect(screen.queryByTestId('study-mode-dictation')).toBeNull();
  });

  it('a new user gets first steps, not a start button with no cards', async () => {
    await resetDb();
    await ensureSettings(Date.now());
    renderRoute(<StudyModesPage />, { path: '/study' });
    expect(await screen.findByTestId('study-welcome')).toBeInTheDocument();
    expect(screen.queryByTestId('study-start')).toBeNull();
    expect(screen.queryByText('Bugünlük kelime çalışman bitti')).toBeNull();
    expect(screen.getByRole('button', { name: /İlk kelimeni ekle/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hazır desteye göz at' })).toHaveAttribute(
      'href',
      '/decks?tab=ready',
    );
  });
});

describe('a wrong typed answer', () => {
  const wrong = async () => {
    const user = userEvent.setup();
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    await screen.findByText('isteksiz');
    await user.type(screen.getByTestId('answer-input'), 'zzz{Enter}');
    expect(await screen.findByText('Bu sefer olmadı')).toBeInTheDocument();
    return user;
  };
  const ratings = async () => (await db.review_logs.toArray()).map((l) => l.rating);

  it('"Devam" stores Tekrar', async () => {
    const user = await wrong();
    await user.click(screen.getByRole('button', { name: 'Devam' }));
    await waitFor(async () => expect(await ratings()).toEqual([Rating.Again]));
  });

  it('"Aslında bildim" corrects it to İyi on one tap, and "geri al" takes that back (ADR 0092)', async () => {
    const user = await wrong();
    await user.click(screen.getByRole('button', { name: 'Aslında bildim' }));
    await waitFor(async () => expect(await ratings()).toEqual([Rating.Good]));
    const [log] = await db.review_logs.toArray();
    // The last card: undo waits on the summary once the answer is stored.
    await screen.findByRole('heading', { name: 'Oturum tamamlandı' });
    await user.click(screen.getByRole('button', { name: /Son cevabı geri al/ }));
    // The log itself is never changed: the undo is a row of its own.
    await waitFor(async () =>
      expect(await db.review_logs.filter((l) => l.undo_of === log!.id).count()).toBe(1),
    );
    expect(await db.review_logs.get(log!.id)).toEqual(log);
    expect(await screen.findByText('isteksiz')).toBeInTheDocument();
  });

  it('the keys 1–4 still give the exact rating', async () => {
    await wrong();
    fireEvent.keyDown(document.body, { key: '2' });
    await waitFor(async () => expect(await ratings()).toEqual([Rating.Hard]));
  });
});
