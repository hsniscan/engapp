import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, answerCard, db, ensureSettings, getStudyQueue } from '@/data';
import { createDeck } from '@/data/decks';
import { reconcileDictationCards } from '@/data/dictation';
import { Rating } from '@/domain/types';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReviewScreen } from './ReviewScreen';
import { StudyModesPage } from './StudyModesPage';
import { StudyRoute } from './StudyRoute';

const DAY = 86_400_000;
const clock = manualClock();

/** A person: each step comes a moment after the screen changed (a stray tap is ignored). */
function setupUser() {
  const user = userEvent.setup();
  return {
    click: (el: Element) => (clock.settle(), user.click(el)),
    type: (el: Element, text: string) => (clock.settle(), user.type(el, text)),
  };
}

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
    const user = setupUser();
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

  it('keeps the question where it was; stage and level are in the card menu', async () => {
    const user = setupUser();
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    await user.type(await screen.findByTestId('answer-input'), 'reluctant{Enter}');
    expect(await screen.findByText('Doğru')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Sonuç' })).toHaveFocus();
    // Question first, the result under it.
    const back = screen.getByTestId('study-back');
    expect(back.textContent!.indexOf('isteksiz')).toBeLessThan(back.textContent!.indexOf('Doğru'));
    expect(within(screen.getByTestId('answer-field')).queryByText('isteksiz')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Kart seçenekleri' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Kelime bilgisi' }));
    expect(await screen.findByTestId('card-stage')).toHaveTextContent('Yeni kart');
    expect(screen.getByRole('dialog', { name: 'reluctant' })).toHaveTextContent('üç ayrı günde');
  });

  it('from Öğrenildi shows only the meaning; the sentence is a hint (B2 format ladder)', async () => {
    const user = setupUser();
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
    const user = setupUser();
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    await user.click(await screen.findByRole('button', { name: 'Bilmiyorum, göster' }));
    expect(await screen.findByText('Doğrusu bu')).toBeInTheDocument();
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');
  });

  it('"aklımdan" has no check: the learner says "Bildim" or "Bilemedim" (ADR 0092)', async () => {
    const user = setupUser();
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
    const user = setupUser();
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
    const field = screen.getByTestId('answer-field');
    expect(within(field).getByTestId('right-answer')).toHaveTextContent('reluctant');
    expect(field).toHaveTextContent('isteksiz');
    expect(document.querySelector('[data-choice="picked"]')).toHaveTextContent(wrongText);
    // The picked word is named with its meaning.
    expect(within(field).getByText(/Seçtiğin kelime/)).toHaveTextContent(/= anlam \d/);
    // The choice is gone from the screen: the result takes the focus, by name.
    expect(screen.getByRole('group', { name: 'Sonuç' })).toHaveFocus();
    // "Devam" applies the result of the check.
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');

    await user.click(screen.getByTestId('rating-continue'));
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    const [log] = await db.review_logs.toArray();
    expect(log).toMatchObject({ rating: Rating.Again, answer_mode: 'choice' });
  });

  it('a right pick counts as Zor (a choice is not recall, B2) and Enter goes on', async () => {
    const user = setupUser();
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
    clock.settle();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
    expect((await db.review_logs.toArray())[0]).toMatchObject({ rating: Rating.Hard, answer_mode: 'choice' });
  });

  it('can be answered by typing', async () => {
    const user = setupUser();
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
    // Without choices there is a way out too: "Bilmiyorum, göster" counts as Tekrar.
    await setupUser().click(screen.getByRole('button', { name: 'Bilmiyorum, göster' }));
    expect(await screen.findByText('Doğrusu bu')).toBeInTheDocument();
    expect(screen.getByTestId('right-answer')).toHaveTextContent('reluctant');
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');
  });
});

/** A word with a shared sentence and its open dictation card. */
async function addDictation() {
  await addNoteWithSenses(
    { term: 'stubborn', senses: [{ meaning_tr: 'inatçı', pos: 'adjective', lexicon_sense_id: 'lx-1' }] },
    Date.now() - DAY,
  );
  await db.lexicon_examples.put({
    id: 'e1',
    sense_id: 'lx-1',
    context: 'daily',
    level_band: 'B1',
    text_en: 'He is as stubborn as a mule.',
    span: [9, 17],
    translations: { tr: 'Katır gibi inatçı.' },
    status: 'active',
    updated_at: 1,
  });
  await reconcileDictationCards({ force: true });
  await db.cards.where('card_type').equals('dictation').modify({ unlocked: true });
}

describe('Dikte session', () => {
  beforeEach(addDictation);

  it('a tap meant for the card before neither checks nor shows the answer (400 ms, tapGuard)', async () => {
    renderRoute(<ReviewScreen studyMode="dictation" />, { path: '/study' });
    const input = await screen.findByTestId('answer-input');
    // The second tap of a double tap on the last card's "Devam".
    clock.skip(250);
    fireEvent.click(screen.getByRole('button', { name: 'Bilmiyorum, göster' }));
    expect(screen.queryByTestId('answer-field')).toBeNull();
    fireEvent.change(input, { target: { value: 'stubborn' } });
    const check = screen.getByRole('button', { name: 'Kontrol et' });
    fireEvent.click(check, { detail: 1 });
    expect(screen.queryByTestId('answer-field')).toBeNull();
    // The dropped tap left no result behind: the typed word is what gets checked.
    clock.skip(150);
    fireEvent.click(check, { detail: 1 });
    expect(await screen.findByText('Doğru')).toBeInTheDocument();
    expect(screen.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'good');
    // The same double tap does not answer the card either.
    fireEvent.click(screen.getByTestId('rating-continue'));
    expect(await db.review_logs.count()).toBe(0);
    clock.settle();
    fireEvent.click(screen.getByTestId('rating-continue'));
    await waitFor(async () => expect(await db.review_logs.count()).toBe(1));
  });

  it('the menu does not name the word before the answer shows (Kartı düzenle, Başka yoldan bak)', async () => {
    const user = setupUser();
    renderRoute(<ReviewScreen studyMode="dictation" />, { path: '/study' });
    await screen.findByTestId('answer-input');
    const open = async (item: string) => {
      await user.click(screen.getByRole('button', { name: 'Kart seçenekleri' }));
      await user.click(await screen.findByRole('menuitem', { name: item }));
      return screen.findByRole('dialog');
    };
    const edit = await open('Kartı düzenle');
    expect(edit).not.toHaveTextContent(/stubborn/i);
    expect(within(edit).getByRole('textbox', { name: 'Türkçe anlam' })).toHaveValue('inatçı');
    // Its sentence holds the word too: only the meaning can be edited now.
    expect(within(edit).getAllByRole('textbox')).toHaveLength(1);
    await user.click(within(edit).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const paths = await open('Başka yoldan bak');
    await within(paths).findByText('Başka bir cümlede gör');
    expect(paths).not.toHaveTextContent(/stubborn/i);
    await user.click(within(paths).getByRole('button', { name: 'Kapat' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // After the answer both are complete again.
    await user.click(screen.getByRole('button', { name: 'Bilmiyorum, göster' }));
    await screen.findByTestId('answer-field');
    const after = await open('Kartı düzenle');
    expect(after).toHaveTextContent('“stubborn” için anlam ve örnek cümle');
    expect(within(after).getAllByRole('textbox')).toHaveLength(3);
  });
});

describe('Enter in the answer field is a key, not a tap: it counts at once', () => {
  const typeAndEnter = async (answer: string) => {
    // The clock stands still: this is 0 ms after the card came.
    await userEvent.setup().type(await screen.findByTestId('answer-input'), `${answer}{Enter}`);
    expect(await screen.findByText('Doğru')).toBeInTheDocument();
  };

  it('Üretim', async () => {
    renderRoute(<ReviewScreen studyMode="production" />, { path: '/study' });
    await typeAndEnter('reluctant');
  });

  it('Boşluk doldurma', async () => {
    // An earlier test may have left "Yazarak cevapla" on.
    localStorage.clear();
    renderRoute(<ReviewScreen studyMode="cloze" />, { path: '/study' });
    await userEvent.setup().click(await screen.findByRole('button', { name: /Seçenek yerine yazarak cevapla/ }));
    await typeAndEnter('reluctant');
  });

  it('Dikte', async () => {
    await addDictation();
    renderRoute(<ReviewScreen studyMode="dictation" />, { path: '/study' });
    await typeAndEnter('stubborn');
  });
});

describe('study modes picker', () => {
  it('shows Kelime çalışma as the daily study and the others as extra practice (ADR 0079)', async () => {
    renderRoute(<StudyModesPage />, { path: '/study' });
    const production = await screen.findByTestId('study-mode-production');
    expect(production).toHaveAttribute('href', '/study?mode=production');
    await waitFor(() => expect(production).toHaveTextContent('1'));
    // The word study is the page's card; Üretim is a row of the extra practice under it.
    const daily = screen.getByRole('region', { name: 'Kelime çalışma' });
    expect(daily).toBe(screen.getByTestId('study-mode-word'));
    expect(within(daily).getByTestId('study-more')).toBeInTheDocument();
    const extra = screen.getByRole('region', { name: 'Ekstra çalışma' });
    expect(extra).toContainElement(production);
    expect(extra).toHaveTextContent('günlük çalışmana sayılmaz');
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

describe('only learning steps wait (audit 2026-12-22)', () => {
  /** One word answered "İyi": its next step comes in ten minutes, nothing else is left. */
  async function oneWaits() {
    await db.cards.filter((c) => c.card_type !== 'recognition').modify({ suspended: true });
    await addNoteWithSenses({ term: 'patient', senses: [{ meaning_tr: 'sabırlı' }] });
    const [item] = (await getStudyQueue({ studyMode: 'word' })).items;
    await answerCard({ card_id: item!.card_id, rating: Rating.Good, duration_ms: 3000 });
  }

  it('Çalış says when they come and has no start button', async () => {
    await oneWaits();
    renderRoute(<StudyModesPage />, { path: '/study' });
    expect(await screen.findByText(/^1 kelime\s+10\sdk sonra$/)).toBeInTheDocument();
    expect(screen.getByTestId('study-waiting')).toHaveTextContent(/Saat \d\d[.:]\d\d olunca hazır/);
    expect(screen.queryByTestId('study-start')).toBeNull();
    expect(screen.queryByText('Bugünlük kelime çalışman bitti')).toBeNull();
  });

  it('Çalış counts what can be studied now; the waiting word is a line of its own', async () => {
    await oneWaits();
    await addNoteWithSenses({ term: 'brave', senses: [{ meaning_tr: 'cesur' }] });
    renderRoute(<StudyModesPage />, { path: '/study' });
    expect(await screen.findByTestId('study-start')).toHaveAttribute('href', '/study?mode=word');
    expect(screen.getByText(/^Bugün 1 kelime kaldı/)).toBeInTheDocument();
    const daily = screen.getByTestId('study-mode-word');
    expect(daily).toHaveTextContent('1 yeni');
    expect(daily).not.toHaveTextContent('öğrenme adımı');
    expect(daily).toHaveTextContent('1 kelime daha sonra tekrar gelecek');
  });

  it.each([
    ['word', <ReviewScreen key="w" studyMode="word" />],
    ['mixed', <ReviewScreen key="m" />],
  ])('the session (%s) does not say "bitti" either', async (_mode, screenEl) => {
    await oneWaits();
    renderRoute(screenEl, { path: '/study' });
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 kelime 10 dk sonra'),
    );
    expect(screen.queryByText(/bitti/i)).toBeNull();
    expect(screen.getByTestId('study-waiting')).toBeInTheDocument();
    expect(screen.queryByTestId('study-resume')).toBeNull();
  });

  /** The waiting step falls due while the screen is open. */
  const fallsDue = () =>
    db.cards.filter((c) => !c.suspended && c.reps > 0).modify({ due: Date.now() - 1000 });
  const heading = () => screen.getByRole('heading', { level: 1 });

  it.each(['word', 'mixed'])('when they fall due (%s) the title says so, not "bitti"', async (mode) => {
    await oneWaits();
    renderRoute(<StudyRoute />, { path: '/study', url: `/study?mode=${mode}` });
    await screen.findByTestId('study-waiting');
    await fallsDue();
    const resume = await screen.findByTestId('study-resume');
    expect(heading()).toHaveTextContent(/^1 kelime hazır$/);
    expect(resume).toHaveTextContent(/^Devam et$/);
    expect(resume).toHaveAttribute('href', `/study?mode=${mode}`);
    expect(screen.queryByText(/bitti/i)).toBeNull();
  });

  it('a deck session counts its own words and goes back to the same session', async () => {
    await oneWaits();
    // Ready too, but not in the deck.
    await addNoteWithSenses({ term: 'brave', senses: [{ meaning_tr: 'cesur' }] });
    const note = (await db.notes.toArray()).find((n) => n.term === 'patient')!;
    await db.notes.update(note.id, { tags: ['iş'] });
    const deck = await createDeck({ name: 'İş', filter: { v: 1, tags: ['iş'] } });
    const url = `/study?mode=word&deck=${deck.id}&new=5&seed=7`;
    renderRoute(<StudyRoute />, { path: '/study', url });
    await screen.findByTestId('study-waiting');
    expect(screen.queryByTestId('study-resume')).toBeNull();
    await fallsDue();
    const resume = await screen.findByTestId('study-resume');
    expect(heading()).toHaveTextContent(/^1 kelime hazır$/);
    expect(resume).toHaveAttribute('href', url);
    expect(screen.queryByText(/kelime kalmadı/)).toBeNull();
  });
});

describe('focus after a key answer', () => {
  it.each(['1', '2', '3', '4'])('%s: on the next card\'s "Cevabı göster", and Space goes on at once', async (key) => {
    await db.cards.toCollection().modify({ suspended: true });
    for (const term of ['patient', 'brave', 'gentle'])
      await addNoteWithSenses({ term, senses: [{ meaning_tr: `${term} anlamı` }] });
    renderRoute(<ReviewScreen studyMode="word" />, { path: '/study' });
    const show = () => screen.getByRole('button', { name: 'Cevabı göster' });
    await waitFor(() => expect(document.querySelector('[data-flipped="false"]')).not.toBeNull());
    fireEvent.keyDown(document.body, { key: ' ' });
    await waitFor(() => expect(document.querySelector('[data-flipped="true"]')).not.toBeNull());
    fireEvent.keyDown(document.body, { key });
    await waitFor(() => expect(document.querySelector('[data-flipped="false"]')).not.toBeNull());
    await waitFor(() => expect(show()).toHaveFocus());
    fireEvent.keyDown(show(), { key: ' ' });
    await waitFor(() => expect(document.querySelector('[data-flipped="true"]')).not.toBeNull());
  });
});

describe('nothing to study in an extra mode', () => {
  it('one button (the word study while it has words), the rest as rows', async () => {
    await addNoteWithSenses({ term: 'patient', senses: [{ meaning_tr: 'sabırlı' }] });
    renderRoute(<ReviewScreen studyMode="dictation" />, { path: '/study' });
    expect(
      await screen.findByRole('heading', { level: 1, name: "Dikte'de bugün kelime yok" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kelime çalışmaya başla' })).toHaveAttribute(
      'href',
      '/study?mode=word',
    );
    const rows = within(screen.getByRole('list', { name: 'Başka türlü çalış' }));
    expect(rows.getByRole('link', { name: /^Üretim/ })).toHaveAttribute('href', '/study?mode=production');
    expect(rows.getByRole('link', { name: 'Biraz daha çalış' })).toHaveAttribute('href', '/study/more');
    expect(rows.queryByRole('link', { name: /^Kelime çalışma/ })).toBeNull();
  });
});

describe('a wrong typed answer', () => {
  const wrong = async () => {
    const user = setupUser();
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
    await screen.findByRole('heading', { name: /^Bu tur\s+bitti$/ });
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
