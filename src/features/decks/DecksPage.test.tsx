// Kelimeler (ADR 0092): the three views (Benim, Hazır desteler, Banka), a suggested deck and a
// deck's own page.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addNoteWithSenses,
  applyWordBankPage,
  createDeck,
  db,
  listDecks,
  markKnown,
  updateSettings,
} from '@/data';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import type { WordBankRow } from '../../../supabase/functions/_shared/wordbank-contract';
import { DeckDetailPage } from './DeckDetailPage';
import { DecksPage } from './DecksPage';
import { SuggestedDeckPage } from './SuggestedDeckPage';

configure({ asyncUtilTimeout: 5000 });

let seq = 0;
const row = (
  lemma: string,
  cefr: WordBankRow['cefr'],
  pos: WordBankRow['pos'],
  zipf: number,
  meaning = `${lemma} anlamı`,
): WordBankRow => ({
  lemma_norm: lemma,
  pos,
  lemma,
  cefr,
  list_source: 'cefrj',
  zipf,
  lexicon_term_id: null,
  senses: [
    {
      meaning_tr: meaning,
      example_en: `They ${lemma} it.`,
      example_tr: 'Onu yaptılar.',
      sense_id: null,
    },
  ],
  retired: false,
  server_seq: ++seq,
});

const BANK = () => [
  row('suggest', 'A2', 'verb', 4.9, 'önermek'),
  row('avoid', 'A2', 'verb', 4.6, 'kaçınmak'),
  row('admit', 'A2', 'verb', 4.3, 'kabul etmek'),
  row('afford', 'A2', 'verb', 4.1, 'gücü yetmek'),
  row('garden', 'A2', 'noun', 5, 'bahçe'),
  row('vivid', 'B1', 'adjective', 3.9, 'canlı'),
  row('in', 'A1', 'preposition', 7.5, 'içinde'),
  row('in', 'A2', 'adverb', 7.5, 'içeri'),
];

const word = (term: string) => addNoteWithSenses({ term, senses: [{ meaning_tr: `${term} anlamı` }] });

beforeEach(async () => {
  seq = 0;
  await resetDb();
  await updateSettings({ level: 'A2' });
});

describe('DecksPage', () => {
  const more = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Diğer işlemler' }));
    return screen.findByRole('menu', { name: 'Diğer işlemler' });
  };

  it('"Türkçe ve renkleri hazırla" is in the menu and opens its sheet', async () => {
    const user = userEvent.setup();
    await word('deadline');
    renderRoute(<DecksPage />, { path: '/decks' });
    const menu = await more(user);
    await user.click(within(menu).getByRole('menuitem', { name: 'Türkçe ve renkleri hazırla' }));
    expect(await screen.findByTestId('missing-tr-sheet')).toBeInTheDocument();
  });

  it('Benim: the words themselves, the decks one tap away, and the three views', async () => {
    const user = userEvent.setup();
    const a = await word('deadline');
    await word('colleague');
    await db.notes.update(a.note.id, { tags: ['iş'] });
    await createDeck({ name: 'İş', filter: { v: 1, tags: ['iş'] } });
    renderRoute(<DecksPage />, { path: '/decks' });

    expect(screen.getByRole('heading', { level: 1, name: 'Kelimeler' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profil' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('searchbox', { name: 'Kelime ara' })).toBeInTheDocument();
    // Three views of one place: pills, kept in the URL.
    const views = screen.getByRole('group', { name: 'Deste görünümü' });
    await waitFor(() =>
      expect(within(views).getAllByRole('button').map((x) => x.textContent)).toEqual([
        'Benim, 2',
        'Hazır desteler',
        'Banka',
      ]),
    );
    expect(within(views).getByRole('button', { name: 'Benim, 2' })).toHaveAttribute('aria-pressed', 'true');
    const list = await screen.findByRole('list', { name: 'Kelimeler' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);

    // The decks are a sheet over the words; a row opens the deck.
    await user.click(await screen.findByRole('button', { name: '1 deste' }));
    const sheet = await screen.findByRole('dialog', { name: 'Destelerim' });
    const deck = await within(sheet).findByRole('link', { name: /^İş/ });
    expect(deck.getAttribute('href')).toMatch(/^\/decks\/.+/);
    expect(deck).toHaveTextContent('1 kelime');
    expect(within(sheet).getByRole('button', { name: 'Yeni deste' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // The organising tools are in the menu. Two words are too few to group into themes.
    const menu = await more(user);
    expect(within(menu).getAllByRole('menuitem').map((x) => x.textContent)).toEqual([
      'Kelime seç',
      'Etiketler',
      'Türkçe ve renkleri hazırla',
      'İçe aktar',
    ]);
  });

  it('offers theme grouping once there are enough words', async () => {
    const user = userEvent.setup();
    for (const w of ['deadline', 'colleague', 'thrive', 'scarce', 'budget', 'invoice']) await word(w);
    const { router } = renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(within(await more(user)).getByRole('menuitem', { name: 'Temalara ayır' }));
    expect(router.state.location.pathname).toBe('/decks/themes');
  });

  it('without words: one line and one button', async () => {
    renderRoute(<DecksPage />, { path: '/decks' });
    expect(await screen.findByRole('heading', { name: 'Henüz kelimen yok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kelime ekle' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Benim' })).toBeInTheDocument();
  });

  it('keeps the search text from view to view and in the address', async () => {
    const user = userEvent.setup();
    await word('deadline');
    await applyWordBankPage(BANK());
    const { router } = renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.type(screen.getByRole('searchbox'), 'A2 fiil');
    await waitFor(() => expect(router.state.location.search).toBe('?q=A2+fiil'));
    await user.click(screen.getByRole('button', { name: 'Hazır desteler' }));
    expect(screen.getByRole('searchbox', { name: 'Deste ara' })).toHaveValue('A2 fiil');
    const found = await screen.findByRole('list', { name: 'Hazır desteler' });
    expect(within(found).getByRole('link', { name: /^A2 fiiller/ })).toHaveAttribute(
      'href',
      '/decks/suggested/a2-verb',
    );
    expect(within(found).getAllByRole('listitem')).toHaveLength(1);
    // A new address from outside (the tab bar) clears the field.
    await router.navigate('/decks');
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''));
  });
});

describe('Hazır desteler (was Keşfet → Desteler)', () => {
  const open = () => renderRoute(<DecksPage />, { path: '/decks', url: '/decks?tab=ready' });

  it('is a view of Kelimeler with its own address; the back button leaves the page', async () => {
    await applyWordBankPage(BANK());
    const user = userEvent.setup();
    const { router } = renderRoute(<DecksPage />, { path: '/decks' });
    await user.click(screen.getByRole('button', { name: 'Hazır desteler' }));
    expect(router.state.location.search).toBe('?tab=ready');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.getByRole('button', { name: 'Hazır desteler', pressed: true })).toHaveFocus();
    expect(await screen.findByRole('region', { name: 'A2 fiiller' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Benim' }));
    expect(router.state.location.search).toBe('');
  });

  it('every suggested deck, ambiguous words left out of the examples', async () => {
    await applyWordBankPage([
      ...BANK(),
      // "go" is in the lists as a verb and as a noun: never an example of nouns.
      row('go', 'A1', 'verb', 6.5, 'gitmek'),
      row('go', 'A2', 'noun', 6.5, 'deneme'),
    ]);
    open();
    expect(await screen.findByRole('region', { name: 'A2 fiiller' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /En çok kullanılan 100 kelime/ })).toHaveAttribute(
      'href',
      '/decks/suggested/top-100',
    );
    expect(screen.getByRole('link', { name: /^A2 kelimeleri/ })).toHaveAttribute('href', '/decks/suggested/level-a2');
    const nouns = screen.getByRole('link', { name: /^İsimler/ });
    expect(nouns).toHaveAttribute('href', '/decks/suggested/pos-noun');
    expect(nouns.textContent).not.toMatch(/\bgo\b/);
    expect(screen.queryByText(/Yakında/)).toBeNull();
    expect(screen.queryByText('Phrasal verbs')).toBeNull();
  });

  it('Kalıplar appears once phrasal verbs and collocations are in the bank (ADR 0074)', async () => {
    await applyWordBankPage([
      ...BANK(),
      row('give up', 'A1', 'phrasal verb', 4.6, 'vazgeçmek'),
      row('find out', 'A2', 'phrasal verb', 4.5, 'öğrenmek'),
      row('make a decision', 'B1', 'phrase', 3.9, 'karar vermek'),
    ]);
    open();
    const section = await screen.findByRole('region', { name: 'Kalıplar' });
    const phrasal = within(section).getByRole('link', { name: /^Deyimsel fiiller/ });
    expect(phrasal).toHaveAttribute('href', '/decks/suggested/phrasal-verbs');
    expect(phrasal.textContent).toMatch(/give up, find out/);
    // One level chip per level that has phrases, when there is more than one.
    expect(within(section).getByRole('link', { name: /^A2 deyimsel fiiller/ })).toHaveAttribute(
      'href',
      '/decks/suggested/phrasal-verbs-a2',
    );
    expect(within(section).getByRole('link', { name: /^Kalıp ifadeler/ })).toHaveAttribute(
      'href',
      '/decks/suggested/collocations',
    );
    // The word decks stay words.
    expect(screen.getByRole('link', { name: /^A2 kelimeleri/ }).textContent).not.toMatch(/find out/);
  });

  it('without the word bank on the device: says so, in the user\'s words', async () => {
    open();
    expect(await screen.findByText('Banka henüz indirilmedi')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Kalıplar' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/kurulum|undefined|deckHub\./i);
  });
});

describe('SuggestedDeckPage', () => {
  it('shows the status, adds only what is new and makes one deck', async () => {
    await applyWordBankPage(BANK());
    await word('avoid');
    await markKnown('admit', 'manual');
    const user = userEvent.setup();
    renderRoute(<SuggestedDeckPage />, { path: '/decks/suggested/:key', url: '/decks/suggested/a2-verb' });

    expect(await screen.findByRole('heading', { level: 1, name: 'A2 fiiller' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hazır desteler' })).toHaveAttribute('href', '/decks?tab=ready');
    const list = await screen.findByRole('list', { name: 'Destedeki kelimeler' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(4));
    expect(screen.getByRole('button', { name: 'Yeni 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Çalışıyorsun 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Biliyorsun 1' })).toBeInTheDocument();
    expect(screen.getByText('Bildiğin 1 ve kartlarında olan 1 kelime tekrar eklenmez.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Kelimelerime ekle' }));
    await waitFor(async () =>
      expect((await db.notes.toArray()).map((n) => n.term).sort()).toEqual(['afford', 'avoid', 'suggest']),
    );
    await waitFor(async () => expect(await listDecks()).toHaveLength(1));
    expect((await listDecks())[0]).toMatchObject({ name: 'A2 fiiller', filter: { v: 1, tags: ['A2 fiiller'] } });
    expect(await screen.findByRole('link', { name: 'Destelerimde aç' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kelimelerime ekle' })).toBeNull();
  });

  it('quick scan marks a word known', async () => {
    await applyWordBankPage(BANK());
    const user = userEvent.setup();
    renderRoute(<SuggestedDeckPage />, { path: '/decks/suggested/:key', url: '/decks/suggested/a2-verb' });
    await user.click(await screen.findByRole('button', { name: /Bildiklerimi işaretle/ }));
    await user.click(screen.getByRole('button', { name: 'suggest: biliyorum' }));
    await waitFor(async () =>
      expect((await db.known_terms.toArray()).map((k) => k.term_norm)).toEqual(['suggest']),
    );
  });

  it('an unknown key says so', async () => {
    renderRoute(<SuggestedDeckPage />, { path: '/decks/suggested/:key', url: '/decks/suggested/x-y-z' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Böyle bir deste yok' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hazır destelere dön' })).toHaveAttribute('href', '/decks?tab=ready');
  });
});

describe('DeckDetailPage', () => {
  it('a hand-picked deck: words by stage and "Kelime ekle" tags picked words', async () => {
    await word('deadline');
    await word('colleague');
    const deck = await createDeck({ name: 'Toplantı', filter: { v: 1, tags: ['Toplantı'] } });
    const user = userEvent.setup();
    renderRoute(<DeckDetailPage />, { path: '/decks/:id', url: `/decks/${deck.id}?pick=1` });

    // ?pick=1 (from "Elle seç") opens the picker at once.
    const picker = await screen.findByRole('dialog', { name: '“Toplantı” destesine kelime ekle' });
    await user.click(await within(picker).findByRole('checkbox', { name: 'deadline' }));
    await user.click(within(picker).getByRole('button', { name: '1 kelimeyi ekle' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Toplantı' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Destedeki kelimeler' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(within(list).getByText('deadline')).toBeInTheDocument();
    expect(within(list).getByText('Yeni')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yeni 1' })).toBeInTheDocument();
  });

  it('a missing deck', async () => {
    renderRoute(<DeckDetailPage />, { path: '/decks/:id', url: '/decks/nope' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Deste bulunamadı' })).toBeInTheDocument();
  });
});
