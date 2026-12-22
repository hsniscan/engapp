import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WordBankRow } from '../../../supabase/functions/_shared/wordbank-contract';
import { addNoteWithSenses, db, findNoteByTerm } from '@/data';
import { entryFromRow } from '@/domain/wordBank';
import { setAuthStateForTesting } from '@/features/auth/session';
import { READY_DECKS_HREF } from '@/features/decks/deckUi';
import { resetDb } from '@/test/db';
import { installDomPolyfills } from '@/test/ui';
import { AppShell, TooltipProvider } from '@/ui';
import { AddSheet } from './AddSheet';
import {
  closeAddSheet,
  openAddSheet,
  quickAddHref,
  readPastedText,
  readQuickAddSenses,
  useAddSheetOpen,
} from './addSheetStore';

beforeEach(async () => {
  await resetDb();
  setAuthStateForTesting({ status: 'guest', user: null });
});
afterEach(() => closeAddSheet());

const SID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const bankRow: WordBankRow = {
  lemma_norm: 'postpone',
  pos: 'verb',
  lemma: 'postpone',
  cefr: 'B2',
  list_source: 'cefrj',
  zipf: 3.4,
  lexicon_term_id: SID(1),
  senses: [
    {
      meaning_tr: 'ertelemek',
      example_en: 'They postponed the meeting.',
      example_tr: 'Toplantıyı ertelediler.',
      sense_id: SID(11),
    },
  ],
  retired: false,
  server_seq: 1,
};

const manySenses = [1, 2, 3, 4].map((n) => ({
  ...bankRow.senses[0]!,
  meaning_tr: `anlam ${n}`,
  sense_id: SID(10 + n),
}));
const SIGN_IN_LINE = 'Bu kelime bu cihazda yok. Giriş yaparsan yapay zekâ anlamını bulur.';
const LINK_SIGN_IN_LINE = 'Sayfadaki metni almak için giriş yapman gerekecek.';
const LINK_OFFLINE_LINE = 'Sayfadaki metni almak için internet gerekiyor.';

function Shell() {
  const open = useAddSheetOpen();
  return (
    <>
      <AppShell onAdd={openAddSheet} addOpen={open}>
        <p>home</p>
      </AppShell>
      <AddSheet />
    </>
  );
}

function renderShell(url = '/') {
  installDomPolyfills();
  const router = createMemoryRouter(
    [
      { path: '/', element: <Shell /> },
      { path: '*', element: <Shell /> },
    ],
    { initialEntries: [url] },
  );
  render(
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>,
  );
  return router;
}

const sheet = () => screen.getByRole('dialog', { name: 'Ekle' });

const openSheet = () => fireEvent.click(screen.getByTestId('nav-add'));
const type = (value: string) =>
  fireEvent.change(screen.getByTestId('add-word-input'), { target: { value } });
const find = () => fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));

describe('Add sheet (decision 0092): one field', () => {
  it('opens from the (+): the field, four sources of a text, the rest behind "Diğer yollar"', () => {
    renderShell();
    const plus = screen.getByTestId('nav-add');
    expect(plus).toHaveAccessibleName('Ekle');
    fireEvent.click(plus);
    const s = sheet();
    expect(within(s).getByLabelText('Kelime yaz ya da metin yapıştır')).toHaveValue('');
    expect(
      within(s)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['Fotoğraf', '/fotograf'],
      ['PDF', '/add?tab=pdf'],
      ['Bağlantı', '/makale'],
      ['Dosya', '/altyazi'],
    ]);
    const other = within(s).getByRole('button', { name: 'Diğer yollar' });
    expect(other).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(other);
    expect(other).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(s)
        .getAllByRole('link')
        .slice(4)
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      '/add',
      READY_DECKS_HREF,
      '/metin-olustur',
      '/import/anki',
      '/import/csv',
      '/settings/veri',
    ]);
  });

  it('a word this device knows shows by itself and becomes a card there', async () => {
    await db.word_bank.put(entryFromRow(bankRow));
    renderShell();
    openSheet();
    type(' postponed ');
    // No button pressed: Kelime Bankası is on this device.
    expect(await within(sheet()).findByText('ertelemek')).toBeInTheDocument();
    expect(within(sheet()).getByText('They postponed the meeting.')).toBeInTheDocument();
    // The long form stays one tap away, with the dictionary form and the found meaning
    // (part of speech, example) filled in (review 2026-11-26 #7).
    const href = within(sheet()).getByTestId('add-word-manual').getAttribute('href')!;
    const q = new URLSearchParams(href.split('?')[1]);
    expect(q.get('term')).toBe('postpone');
    expect(readQuickAddSenses(q)).toEqual([
      {
        meaning_tr: 'ertelemek',
        pos: 'verb',
        gloss_en: null,
        example_en: 'They postponed the meeting.',
        lexicon_sense_id: SID(11),
      },
    ]);
    const save = within(sheet()).getByRole('button', { name: 'Kartlarıma ekle' });
    fireEvent.click(save);
    expect(await within(sheet()).findByTestId('add-word-saved')).toHaveTextContent(
      '“postpone” kartlarına eklendi',
    );
    const found = await findNoteByTerm('postpone');
    expect(found?.senses.map((x) => x.meaning_tr)).toEqual(['ertelemek']);
    // The next word: an empty field with the cursor in it.
    const again = within(sheet()).getByRole('button', { name: 'Başka kelime ekle' });
    await waitFor(() => expect(again).toHaveFocus());
    fireEvent.click(again);
    expect(screen.getByTestId('add-word-input')).toHaveValue('');
    expect(screen.getByTestId('add-word-input')).toHaveFocus();
  });

  it('several meanings: the first is picked, the tapped ones become the card', async () => {
    await db.word_bank.put(entryFromRow({ ...bankRow, senses: manySenses }));
    renderShell();
    openSheet();
    type('postpone');
    const senses = await within(sheet()).findAllByTestId('quick-sense');
    expect(senses.map((x) => x.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    fireEvent.click(within(sheet()).getByRole('button', { name: '1 anlam daha' }));
    const all = within(sheet()).getAllByTestId('quick-sense');
    expect(all).toHaveLength(4);
    fireEvent.click(all[0]!);
    // Nothing picked: nothing to add.
    expect(within(sheet()).getByTestId('add-word-save')).toBeDisabled();
    fireEvent.click(all[3]!);
    fireEvent.click(within(sheet()).getByTestId('add-word-save'));
    await within(sheet()).findByTestId('add-word-saved');
    const found = await findNoteByTerm('postpone');
    expect(found?.senses.map((x) => x.meaning_tr)).toEqual(['anlam 4']);
  });

  it('an unknown word is looked up further only when asked', async () => {
    renderShell();
    openSheet();
    type('zyzzyva');
    await new Promise((r) => setTimeout(r, 900));
    // Typing alone brings no result and no sign-in line; the button does.
    expect(screen.queryByTestId('add-word-result')).toBeNull();
    expect(within(sheet()).queryByText(/giriş yap/)).toBeNull();
    find();
    expect(await screen.findByTestId('add-word-result')).toBeInTheDocument();
  });

  it('a guest’s unknown word: an honest line, and the hand-written form', async () => {
    renderShell();
    openSheet();
    type('zyzzyva');
    find();
    expect(await within(sheet()).findByTestId('signin-needed-title')).toHaveTextContent(
      SIGN_IN_LINE,
    );
    expect(within(sheet()).getByTestId('add-word-manual')).toHaveAttribute(
      'href',
      '/add?term=zyzzyva',
    );
    // A real Google button, and "Elle ekle" when nothing was found (B4).
    expect(
      within(sheet()).getByRole('button', { name: /Google ile giriş yap/ }),
    ).toBeInTheDocument();
    expect(within(sheet()).getByTestId('add-word-manual')).toHaveTextContent('Elle ekle');
  });

  it('a word already on the user’s cards shows its meaning, no sign-in line', async () => {
    await addNoteWithSenses({ term: 'zyzzyva', senses: [{ meaning_tr: 'bir böcek' }] });
    renderShell();
    openSheet();
    type('zyzzyva');
    expect(await within(sheet()).findByTestId('quick-mine')).toHaveTextContent('bir böcek');
    expect(within(sheet()).queryByText(/giriş yap/)).toBeNull();
  });

  it('an already-carded meaning is shown as such and cannot be added again (ekle.md #8)', async () => {
    await db.word_bank.put(entryFromRow(bankRow));
    await addNoteWithSenses({ term: 'postpone', senses: [{ meaning_tr: 'ertelemek' }] });
    renderShell();
    openSheet();
    type('postpone');
    const mine = await within(sheet()).findByTestId('quick-mine');
    expect(mine).toHaveTextContent('ertelemek');
    expect(mine).toHaveTextContent('Kartlarında var');
    expect(within(sheet()).queryByTestId('quick-sense')).toBeNull();
    expect(within(sheet()).queryByTestId('add-word-save')).toBeNull();
  });

  it('a Turkish word: the field wants English, no sign-in wall (ekle.md #9)', async () => {
    renderShell();
    openSheet();
    type('çalışmak');
    find();
    expect(await within(sheet()).findByText(/“çalışmak” Türkçe görünüyor/)).toBeInTheDocument();
    expect(within(sheet()).queryByText(/giriş yap/)).toBeNull();
    expect(within(sheet()).queryByTestId('add-word-signin')).toBeNull();
  });

  it('an empty field: no button to press, and Enter stays in the sheet', () => {
    renderShell();
    openSheet();
    expect(within(sheet()).queryByRole('button', { name: 'Anlamını bul' })).toBeNull();
    type('   ');
    fireEvent.keyDown(screen.getByTestId('add-word-input'), { key: 'Enter' });
    expect(sheet()).toBeInTheDocument();
    expect(screen.queryByTestId('add-word-result')).toBeNull();
  });

  it('a pasted text goes to Metin ekle whole; Enter in it is a new line', async () => {
    const router = renderShell();
    openSheet();
    const text = 'The river was high that morning.\nNobody dared to cross it before noon.';
    type(text);
    expect(within(sheet()).getByTestId('add-text-result')).toHaveTextContent(
      '13 kelimelik bir metin',
    );
    expect(within(sheet()).queryByRole('button', { name: 'Anlamını bul' })).toBeNull();
    fireEvent.keyDown(screen.getByTestId('add-word-input'), { key: 'Enter' });
    expect(router.state.location.pathname).toBe('/');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Metni aç' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname + router.state.location.search).toBe('/add?tab=paste');
    expect(readPastedText(router.state.location.state)).toBe(text);
  });

  it('Esc gives the focus back to the (+); a way out to another page does not', async () => {
    const router = renderShell();
    const plus = screen.getByTestId('nav-add');
    plus.focus();
    fireEvent.click(plus);
    expect(plus).not.toHaveFocus();
    fireEvent.keyDown(sheet(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(plus).toHaveFocus());

    fireEvent.click(plus);
    fireEvent.click(within(sheet()).getByRole('link', { name: 'PDF' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/add'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('nav-add')).not.toHaveFocus();
  });

  it('a pasted list of words is no single term: it goes on whole', async () => {
    const router = renderShell();
    openSheet();
    type('apple\nbread\nchair');
    expect(within(sheet()).queryByRole('button', { name: 'Anlamını bul' })).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Metni aç' }));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=paste'));
    expect(readPastedText(router.state.location.state)).toBe('apple\nbread\nchair');
  });

  it('a list with meanings goes to the word list import whole', async () => {
    const router = renderShell();
    openSheet();
    type('give up - vazgeçmek\nbank - kıyı');
    expect(within(sheet()).getByTestId('add-list-result')).toHaveTextContent('2 kelimelik bir liste');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Listeyi aç' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/import/csv'));
    expect(readPastedText(router.state.location.state)).toBe('give up - vazgeçmek\nbank - kıyı');
  });

  it('a text whose lines look like a list can still be opened as a text', async () => {
    const text = 'Chapter 1 - The start\nChapter 2 - The end';
    const router = renderShell();
    openSheet();
    type(text);
    const card = within(sheet()).getByTestId('add-list-result');
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Listeyi aç',
      'Metin olarak aç',
    ]);
    fireEvent.click(within(card).getByRole('button', { name: 'Metin olarak aç' }));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=paste'));
    expect(readPastedText(router.state.location.state)).toBe(text);
  });

  it('a link opens the article page with its address; a guest is told what it needs', async () => {
    const router = renderShell();
    openSheet();
    type('https://example.com/a?b=1&c=2');
    const card = within(sheet()).getByTestId('add-link-result');
    expect(card).toHaveTextContent('example.com');
    expect(card).toHaveTextContent(LINK_SIGN_IN_LINE);
    fireEvent.keyDown(screen.getByTestId('add-word-input'), { key: 'Enter' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/makale'));
    expect(new URLSearchParams(router.state.location.search).get('url')).toBe(
      'https://example.com/a?b=1&c=2',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a link while offline says so', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      renderShell();
      openSheet();
      type('https://example.com/a');
      expect(within(sheet()).getByTestId('add-link-result')).toHaveTextContent(LINK_OFFLINE_LINE);
    } finally {
      online.mockRestore();
    }
  });

  it('openAddSheet(section): imports open "Diğer yollar", word puts the cursor in the field', async () => {
    renderShell();
    act(() => openAddSheet('import'));
    expect(screen.getByTestId('add-other-ways')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('add-way-anki')).toBeVisible();
    act(() => closeAddSheet());
    act(() => openAddSheet({ type: 'click' }));
    expect(sheet()).toBeInTheDocument();
    expect(screen.getByTestId('add-other-ways')).toHaveAttribute('aria-expanded', 'false');
    act(() => closeAddSheet());
    act(() => openAddSheet('word'));
    await waitFor(() => expect(screen.getByTestId('add-word-input')).toHaveFocus());
  });

  it('builds the hand-written form’s address', () => {
    expect(quickAddHref(' run out ')).toBe('/add?term=run%20out');
    expect(quickAddHref('   ')).toBe('/add');
    const href = quickAddHref('bank', [
      { meaning_tr: 'kıyı, sahil', pos: 'noun', example_en: 'We sat on the bank & rested.' },
      { meaning_tr: 'banka' },
      { meaning_tr: '  ' },
    ]);
    expect(readQuickAddSenses(new URLSearchParams(href.split('?')[1]))).toEqual([
      {
        meaning_tr: 'kıyı, sahil',
        pos: 'noun',
        gloss_en: null,
        example_en: 'We sat on the bank & rested.',
        lexicon_sense_id: null,
      },
      { meaning_tr: 'banka', pos: null, gloss_en: null, example_en: null, lexicon_sense_id: null },
    ]);
  });
});

describe('tab bar', () => {
  it('marks Profil in the side rail for the settings pages; the phone bar marks no place', () => {
    renderShell('/settings/calisma');
    const [rail, bar] = screen.getAllByRole('navigation', { name: 'Ana gezinme' });
    expect(within(rail!).getByRole('link', { name: 'Profil' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail!).getByRole('link', { name: 'Bugün' })).not.toHaveAttribute('aria-current');
    // ADR 0092: Profil is a header button on phones, not a tab.
    expect(within(bar!).queryByRole('link', { name: 'Profil' })).toBeNull();
    expect(within(bar!).queryByRole('link', { current: 'page' })).toBeNull();
  });

  it('on a (+) page no tab is current; the (+) is', () => {
    installDomPolyfills();
    const router = createMemoryRouter([{ path: '*', element: <AppShell addSection>x</AppShell> }], {
      initialEntries: ['/decks'],
    });
    render(
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>,
    );
    const nav = screen.getAllByRole('navigation', { name: 'Ana gezinme' })[1]!;
    expect(within(nav).queryByRole('link', { current: 'page' })).toBeNull();
    expect(within(nav).getByTestId('nav-add')).toHaveAttribute('aria-current', 'page');
  });
});
