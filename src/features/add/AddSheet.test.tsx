import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WordBankRow } from '../../../supabase/functions/_shared/wordbank-contract';
import { addNoteWithSenses, db, findNoteByTerm } from '@/data';
import { entryFromRow } from '@/domain/wordBank';
import { setAuthStateForTesting } from '@/features/auth/session';
import { resetDb } from '@/test/db';
import { installDomPolyfills } from '@/test/ui';
import { AppShell, TooltipProvider } from '@/ui';
import { AddSheet } from './AddSheet';
import {
  closeAddSheet,
  openAddSheet,
  quickAddHref,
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

describe('Add sheet (v0.5.2): three groups', () => {
  it('opens from the (+): Kelime ekle · Metin ekle (incl. Kelimelerimle metin) · İçe aktar', () => {
    renderShell();
    const plus = screen.getByTestId('nav-add');
    expect(plus).toHaveAccessibleName('Ekle');
    fireEvent.click(plus);
    const s = sheet();
    expect(
      within(s)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Kelime ekle', 'Metin ekle', 'İçe aktar']);
    const href = (id: string) => within(s).getByTestId(id).getAttribute('href');
    expect(href('add-way-word')).toBe('/add');
    expect(href('add-way-text')).toBe('/add?tab=paste');
    expect(href('add-way-pdf')).toBe('/add?tab=pdf');
    expect(href('add-way-article')).toBe('/makale');
    expect(href('add-way-photo')).toBe('/fotograf');
    expect(href('add-way-subtitle')).toBe('/altyazi');
    expect(href('add-way-compose')).toBe('/metin-olustur');
    expect(href('add-way-anki')).toBe('/import/anki');
    expect(href('add-way-csv')).toBe('/import/csv');
    expect(href('add-way-backup')).toBe('/settings/veri');
    // Ready-made decks and the word bank live in Kelimeler; no duplicate row.
    expect(within(s).queryByTestId('add-way-bank')).toBeNull();
    expect(within(s).queryByTestId('add-way-decks')).toBeNull();
    expect(within(s).queryByText('Kelime yaz')).toBeNull();
  });

  it('a word from Kelime Bankası is looked up in the sheet and becomes a card there', async () => {
    await db.word_bank.put(entryFromRow(bankRow));
    renderShell();
    fireEvent.click(screen.getByTestId('nav-add'));
    fireEvent.change(screen.getByTestId('add-word-input'), { target: { value: ' postponed ' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    expect(await within(sheet()).findByText('ertelemek')).toBeInTheDocument();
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
    fireEvent.click(within(sheet()).getByTestId('add-word-save'));
    expect(await within(sheet()).findByTestId('add-word-saved')).toHaveTextContent(
      '“postpone” kartlarına eklendi',
    );
    const found = await findNoteByTerm('postpone');
    expect(found?.senses.map((x) => x.meaning_tr)).toEqual(['ertelemek']);
  });

  it('a guest’s unknown word: an honest line, and the hand-written form', async () => {
    renderShell();
    fireEvent.click(screen.getByTestId('nav-add'));
    fireEvent.change(screen.getByTestId('add-word-input'), { target: { value: 'zyzzyva' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    expect(
      await within(sheet()).findByText(/Yapay zekânın anlamını bulması için giriş yap/),
    ).toBeInTheDocument();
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
    fireEvent.click(screen.getByTestId('nav-add'));
    fireEvent.change(screen.getByTestId('add-word-input'), { target: { value: 'zyzzyva' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    expect(await within(sheet()).findByTestId('quick-mine')).toHaveTextContent('bir böcek');
    expect(within(sheet()).queryByText(/giriş yap/)).toBeNull();
  });

  it('an already-carded meaning is shown but not picked; the button says so (ekle.md #8)', async () => {
    await db.word_bank.put(entryFromRow(bankRow));
    await addNoteWithSenses({ term: 'postpone', senses: [{ meaning_tr: 'ertelemek' }] });
    renderShell();
    fireEvent.click(screen.getByTestId('nav-add'));
    fireEvent.change(screen.getByTestId('add-word-input'), { target: { value: 'postpone' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    const sense = await within(sheet()).findByTestId('quick-sense');
    expect(sense).toHaveAttribute('aria-pressed', 'false');
    expect(sense).toBeDisabled();
    expect(sense).toHaveTextContent('Kartlarında');
    expect(within(sheet()).getByText('Kartlarında var')).toBeInTheDocument();
    const save = within(sheet()).getByTestId('add-word-save');
    expect(save).toBeDisabled();
    expect(save).toHaveTextContent('Hepsi kartlarında');
  });

  it('a Turkish word: the field wants English, no sign-in wall (ekle.md #9)', async () => {
    renderShell();
    fireEvent.click(screen.getByTestId('nav-add'));
    // A guest is not promised an AI lookup (3.11).
    expect(within(sheet()).getByText(/Giriş yaparsan yapay zekâ da bulur/)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('add-word-input'), { target: { value: 'çalışmak' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    expect(await within(sheet()).findByText(/“çalışmak” Türkçe görünüyor/)).toBeInTheDocument();
    expect(within(sheet()).queryByText(/giriş yap/)).toBeNull();
    expect(within(sheet()).queryByTestId('add-word-signin')).toBeNull();
  });

  it('an empty word stays in the sheet', () => {
    renderShell();
    fireEvent.click(screen.getByTestId('nav-add'));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Anlamını bul' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('add-word-result')).toBeNull();
  });

  it('openAddSheet(section) brings that group into view; a click event opens it at the top', async () => {
    const scrolled: string[] = [];
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this.dataset.testid ?? '');
    });
    try {
      renderShell();
      act(() => openAddSheet('import'));
      await waitFor(() => expect(scrolled).toContain('add-sheet-import'));
      act(() => closeAddSheet());
      act(() => openAddSheet({ type: 'click' }));
      expect(sheet()).toBeInTheDocument();
      act(() => closeAddSheet());
      act(() => openAddSheet('word'));
      await waitFor(() => expect(screen.getByTestId('add-word-input')).toHaveFocus());
    } finally {
      spy.mockRestore();
    }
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
