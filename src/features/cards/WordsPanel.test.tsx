import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, createDeck, db } from '@/data';
import { CardState } from '@/domain/types';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { getToasts } from '@/ui/toast-store';
import { DecksPage } from '@/features/decks/DecksPage';

configure({ asyncUtilTimeout: 5000 });

beforeEach(async () => {
  await resetDb();
  await addNoteWithSenses(
    {
      term: 'bank',
      senses: [
        { meaning_tr: 'banka' },
        { meaning_tr: 'kıyı', source_sentence: 'We sat on the bank.', span: [14, 18] },
      ],
      tags: ['su'],
    },
    1000,
  );
  await addNoteWithSenses(
    { term: 'give up', senses: [{ meaning_tr: 'vazgeçmek' }], tags: ['iş'] },
    2000,
  );
  await addNoteWithSenses({ term: 'tide', senses: [{ meaning_tr: 'gelgit' }] }, 3000);
});

const rowTerms = () =>
  within(screen.getByRole('list', { name: 'Kelimeler' }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('[lang="en"]')?.textContent);

const startSelecting = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Diğer işlemler' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Kelime seç' }));
};

/** An item of the word sheet's ⋯ menu. */
const sheetMenu = async (
  user: ReturnType<typeof userEvent.setup>,
  sheet: HTMLElement,
  item: string,
) => {
  await user.click(within(sheet).getByRole('button', { name: 'Diğer işlemler' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};

describe('Kelimeler › Benim', () => {
  it('lists notes newest first with their senses', async () => {
    renderRoute(<DecksPage />, { path: '/decks' });
    await waitFor(() => expect(rowTerms()).toEqual(['tide', 'give up', 'bank']));
    expect(screen.getByText('banka, kıyı')).toBeInTheDocument();
    // The stage of each word is a word at the right; the view's pill has the count.
    expect(screen.getAllByText('Yeni')).toHaveLength(3);
    expect(await screen.findByRole('button', { name: 'Benim, 3', pressed: true })).toBeInTheDocument();
  });

  it('searches terms and Turkish meanings, ignoring case and Turkish letters', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.type(screen.getByRole('searchbox'), 'KIYI');
    await waitFor(() => expect(rowTerms()).toEqual(['bank']));
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'vazgec');
    await waitFor(() => expect(rowTerms()).toEqual(['give up']));
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByRole('heading', { name: 'Kelime bulunamadı' })).toBeInTheDocument();
    // The same text can be looked up in the word bank.
    await user.click(screen.getByRole('button', { name: 'Bankada ara' }));
    expect(screen.getByRole('button', { name: 'Banka', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('zzz');
  });

  it('filters by state, card type, suspension and tag from the URL', async () => {
    const tide = (await db.notes.where('term_norm').equals('tide').first())!;
    const rec = (await db.cards
      .where('note_id')
      .equals(tide.id)
      .filter((c) => c.card_type === 'recognition')
      .first())!;
    await db.cards.update(rec.id, { state: CardState.Review, ramp_step: 1, stability: 3 });
    const bank = (await db.notes.where('term_norm').equals('bank').first())!;
    await db.cards.where('note_id').equals(bank.id).modify({ suspended: true });

    const r1 = renderRoute(<DecksPage />, { path: '/decks', url: '/decks?state=consolidating' });
    await waitFor(() => expect(rowTerms()).toEqual(['tide']));
    r1.unmount();

    const r2 = renderRoute(<DecksPage />, { path: '/decks', url: '/decks?type=cloze' });
    await waitFor(() => expect(rowTerms()).toEqual(['bank']));
    r2.unmount();

    const r3 = renderRoute(<DecksPage />, {
      path: '/decks',
      url: '/decks?suspended=suspended',
    });
    await waitFor(() => expect(rowTerms()).toEqual(['bank']));
    // The line above the list says what it shows; the sheet has the chosen chip.
    expect(screen.getByText('1 kelime, Askıda')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Süz ve sırala, 1 süzgeç etkin' }));
    expect(await screen.findByRole('button', { name: /^Askıda/, pressed: true })).toBeInTheDocument();
    r3.unmount();

    renderRoute(<DecksPage />, {
      path: '/decks',
      url: '/decks?tag=i%C5%9F&suspended=active',
    });
    await waitFor(() => expect(rowTerms()).toEqual(['give up']));
  });

  it('bulk-suspends the selected notes', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await startSelecting(user);
    await user.click(screen.getByRole('checkbox', { name: '“tide” kelimesini seç' }));
    await user.click(screen.getByRole('checkbox', { name: '“bank” kelimesini seç' }));
    const bar = screen.getByRole('region', { name: 'Seçili kelimeler için işlemler' });
    expect(within(bar).getByText('2 kelime seçili')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Askıya al' }));
    await waitFor(async () => expect(await db.cards.filter((c) => c.suspended).count()).toBe(6));
  });

  it('"Geri al" of a bulk suspend wakes only the words it suspended', async () => {
    const user = userEvent.setup();
    const bank = (await db.notes.where('term_norm').equals('bank').first())!;
    await db.cards.where('note_id').equals(bank.id).modify({ suspended: true });
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await startSelecting(user);
    await user.click(screen.getByRole('checkbox', { name: '“tide” kelimesini seç' }));
    await user.click(screen.getByRole('checkbox', { name: '“bank” kelimesini seç' }));
    await user.click(screen.getByRole('button', { name: 'Askıya al' }));
    await waitFor(async () => expect(await db.cards.filter((c) => c.suspended).count()).toBe(6));
    await waitFor(() => expect(getToasts().at(-1)?.title).toMatch(/2 kelime/));
    getToasts().at(-1)!.action!.onClick();
    await waitFor(async () => {
      const asleep = await db.cards.filter((c) => c.suspended).toArray();
      expect(asleep).toHaveLength(4);
      expect(asleep.every((c) => c.note_id === bank.id)).toBe(true);
    });
  });

  it('"Geri al" in the word sheet leaves a card that was already suspended asleep', async () => {
    const user = userEvent.setup();
    const bank = (await db.notes.where('term_norm').equals('bank').first())!;
    const first = (await db.cards.where('note_id').equals(bank.id).first())!;
    await db.cards.update(first.id, { suspended: true });
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^bank/ }));
    const toasts = getToasts().length;
    await sheetMenu(user, await screen.findByRole('dialog', { name: 'bank' }), 'Askıya al');
    await waitFor(async () => expect(await db.cards.filter((c) => c.suspended).count()).toBe(4));
    await waitFor(() => expect(getToasts().length).toBeGreaterThan(toasts));
    getToasts().at(-1)!.action!.onClick();
    await waitFor(async () =>
      expect((await db.cards.filter((c) => c.suspended).toArray()).map((c) => c.id)).toEqual([first.id]),
    );
  });

  it('opens the word in a read view, edits a meaning, and deletes with Geri al', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^tide/ }));
    const dialog = await screen.findByRole('dialog', { name: 'tide' });
    // Read view first: the meaning as text, no form fields.
    expect(within(dialog).getByText('gelgit')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Türkçe anlamı')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Düzenle' }));
    const meaning = within(dialog).getByLabelText('Türkçe anlamı');
    await user.clear(meaning);
    await user.type(meaning, 'gelgit, met-cezir');
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(async () =>
      expect(await db.senses.filter((s) => s.meaning_tr === 'gelgit, met-cezir').count()).toBe(1),
    );
    // Saving goes back to the read view with the new meaning.
    expect(await within(dialog).findByText('gelgit, met-cezir')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^bank/ }));
    const sheet = await screen.findByRole('dialog', { name: 'bank' });
    // Deleting is undoable, so it happens at once and the toast offers "Geri al".
    await sheetMenu(user, sheet, 'Kelimeyi sil');
    await waitFor(async () =>
      expect((await db.notes.where('term_norm').equals('bank').first())?.deleted_at).not.toBeNull(),
    );
    const undo = getToasts().at(-1)!;
    expect(undo.action?.label).toBe('Geri al');
    undo.action!.onClick();
    await waitFor(async () =>
      expect((await db.notes.where('term_norm').equals('bank').first())?.deleted_at).toBeNull(),
    );
  });

  it('shows a resting card in the word detail and brings it back now (v0.5.3 B5)', async () => {
    const user = userEvent.setup();
    const tide = (await db.cards.toArray()).find((c) => c.card_type === 'recognition' && c.created_at === 3000)!;
    await db.cards.update(tide.id, { rest_until: Date.now() + 20 * 86_400_000 });
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^tide/ }));
    const dialog = await screen.findByRole('dialog', { name: 'tide' });
    const notice = await within(dialog).findByTestId('rest-notice');
    expect(notice).toHaveTextContent('Bu kelime dinleniyor');
    await user.click(within(notice).getByRole('button', { name: 'Şimdi geri getir' }));
    await waitFor(async () => expect((await db.cards.get(tide.id))!.rest_until).toBeNull());
    await waitFor(() => expect(within(dialog).queryByTestId('rest-notice')).toBeNull());
  });

  it('the word sheet suspends a word at once, and the list says so', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^tide/ }));
    await sheetMenu(user, await screen.findByRole('dialog', { name: 'tide' }), 'Askıya al');
    const tide = (await db.notes.where('term_norm').equals('tide').first())!;
    await waitFor(async () =>
      expect((await db.cards.where('note_id').equals(tide.id).toArray()).every((c) => c.suspended)).toBe(
        true,
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Kapat' }));
    expect(await screen.findByRole('button', { name: /^tide.*Askıda$/ })).toBeInTheDocument();
  });

  it('selects every listed word, and "Bitti" leaves selection mode', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await startSelecting(user);
    await user.click(screen.getByRole('checkbox', { name: 'Tümünü seç' }));
    const bar = screen.getByRole('region', { name: 'Seçili kelimeler için işlemler' });
    expect(within(bar).getByText('3 kelime seçili')).toBeInTheDocument();
    // A tap on the words of a row does the same as its checkbox.
    await user.click(screen.getByText('gelgit'));
    expect(within(bar).getByText('2 kelime seçili')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bitti' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Seçili kelimeler için işlemler' })).toBeNull();
  });

  it('filters by stage in the sheet and shows every word again', async () => {
    const user = userEvent.setup();
    const tide = (await db.notes.where('term_norm').equals('tide').first())!;
    await db.cards.where('note_id').equals(tide.id).modify({ state: CardState.Learning, reps: 1 });
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: 'Süz ve sırala' }));
    const sheet = await screen.findByRole('dialog', { name: 'Süz ve sırala' });
    await user.click(within(sheet).getByRole('button', { name: 'Öğreniyorsun 1' }));
    await user.click(within(sheet).getByRole('button', { name: 'Bitti' }));
    await waitFor(() => expect(rowTerms()).toEqual(['tide']));
    expect(screen.getByText('1 kelime, Öğreniyorsun')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hepsini göster' }));
    await waitFor(() => expect(rowTerms()).toHaveLength(3));
  });

  it('?deck= narrows the list to a deck, with a way to the deck and back to every word', async () => {
    const user = userEvent.setup();
    const deck = await createDeck({ name: 'Su', filter: { v: 1, tags: ['su'] } });
    renderRoute(<DecksPage />, { path: '/decks', url: `/decks?deck=${deck.id}` });
    await waitFor(() => expect(rowTerms()).toEqual(['bank']));
    expect(screen.getByRole('link', { name: 'Desteyi aç' })).toHaveAttribute('href', `/decks/${deck.id}`);
    await user.click(screen.getByRole('button', { name: 'Hepsini göster' }));
    await waitFor(() => expect(rowTerms()).toHaveLength(3));
  });

  it('edits the sentence translation in the detail sheet', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^bank/ }));
    const dialog = await screen.findByRole('dialog', { name: 'bank' });
    await user.click(within(dialog).getByRole('button', { name: 'Düzenle' }));
    // Only the sense with a sentence offers a translation field.
    const fields = within(dialog).getAllByLabelText(/Türkçe çevirisi/);
    expect(fields).toHaveLength(1);
    await user.type(fields[0]!, 'Kıyıda oturduk.');
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(async () =>
      expect((await db.senses.filter((s) => s.meaning_tr === 'kıyı').first())?.source_sentence_tr).toBe(
        'Kıyıda oturduk.',
      ),
    );
  });

  it('bulk delete never touches selected words the filter hides (B6)', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await startSelecting(user);
    await user.click(screen.getByRole('checkbox', { name: '“tide” kelimesini seç' }));
    await user.click(screen.getByRole('checkbox', { name: '“bank” kelimesini seç' }));
    await router.navigate('/decks?tag=su');
    await waitFor(() => expect(rowTerms()).toEqual(['bank']));
    const bar = screen.getByRole('region', { name: 'Seçili kelimeler için işlemler' });
    expect(within(bar).getByText('1 kelime seçili')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: '1 kelimeyi sil' }));
    const confirm = await screen.findByRole('dialog', { name: '1 kelime silinsin mi?' });
    await user.click(within(confirm).getByRole('button', { name: 'Sil' }));
    await waitFor(async () =>
      expect((await db.notes.where('term_norm').equals('bank').first())?.deleted_at).not.toBeNull(),
    );
    expect((await db.notes.where('term_norm').equals('tide').first())?.deleted_at).toBeNull();
  });

  it('asks before throwing away unsaved edits (B4)', async () => {
    const user = userEvent.setup();
    renderRoute(<DecksPage />, { path: '/decks' });
    await screen.findByRole('list', { name: 'Kelimeler' });
    await user.click(screen.getByRole('button', { name: /^tide/ }));
    const dialog = await screen.findByRole('dialog', { name: 'tide' });
    await user.click(within(dialog).getByRole('button', { name: 'Düzenle' }));
    await user.type(within(dialog).getByLabelText('Türkçe anlamı'), ' x');
    await user.keyboard('{Escape}');
    const ask = await screen.findByRole('dialog', { name: 'Değişiklikler kaydedilmedi' });
    await user.click(within(ask).getByRole('button', { name: 'Düzenlemeye dön' }));
    expect(screen.getByRole('dialog', { name: 'tide' })).toBeInTheDocument();
  });
});
