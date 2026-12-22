import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { db, getImportJob, setKnownTermsProvider, type ImportJobRecord } from '@/data';
import { setAuthStateForTesting } from '@/features/auth/session';
import { resetDb } from '@/test/db';
import { Toaster, TooltipProvider } from '@/ui';
import { ImportPreviewPage } from './ImportPreviewPage';
import { PdfImportPanel } from './PdfImportPanel';
import { TextImportPanel } from './TextImportPanel';
import { FAKE_SPECS, seedReadyJob } from './testing/fakeData';

function renderAt(path: string, routes: { path: string; element: React.ReactNode }[]) {
  const router = createMemoryRouter(
    [
      ...routes,
      { path: '/library', element: <p>library page</p> },
      { path: '/add', element: <p>add page</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <TooltipProvider>
      <RouterProvider router={router} />
      <Toaster />
    </TooltipProvider>,
  );
  return router;
}

const signedIn = () =>
  setAuthStateForTesting({
    status: 'signed_in',
    user: { id: 'u1', email: 'h@example.com', name: 'Hasan', avatarUrl: null },
  });

beforeEach(async () => {
  await resetDb();
  signedIn();
});
afterEach(() => {
  cleanup();
  setKnownTermsProvider(null);
});

/** The preview row whose headword is `term`. */
const row = (items: HTMLElement[], term: string) =>
  items.find((li) => li.querySelector('span[lang="en"]')?.textContent === term)!;

describe('import panels', () => {
  it('guests can paste and read; only the extraction asks for sign-in (v0.5.1)', () => {
    setAuthStateForTesting({ status: 'guest', user: null });
    renderAt('/', [{ path: '/', element: <TextImportPanel /> }]);
    expect(screen.getByRole('textbox', { name: 'İngilizce metin' })).toBeInTheDocument();
    expect(screen.getByTestId('open-in-reader')).toHaveTextContent('Okuyucuda aç');
    expect(screen.queryByTestId('capture-extract')).toBeNull();
    expect(screen.getByTestId('capture-extract-signin')).toHaveTextContent(
      'Yeni kelimeleri yapay zekâ bulur; bunun için giriş yap.',
    );
    expect(screen.getByRole('button', { name: /Google ile giriş yap/ })).toBeInTheDocument();
  });

  it('"Panodan yapıştır" fills the box; a refused read says how to paste (3.10)', async () => {
    setAuthStateForTesting({ status: 'guest', user: null });
    const readText = vi.fn(async () => 'The committee postponed the decision.\r\nAgain.');
    Object.defineProperty(navigator, 'clipboard', { value: { readText }, configurable: true });
    try {
      renderAt('/', [{ path: '/', element: <TextImportPanel /> }]);
      await userEvent.click(screen.getByTestId('paste-clipboard'));
      expect(screen.getByRole('textbox', { name: 'İngilizce metin' })).toHaveValue(
        'The committee postponed the decision.\nAgain.',
      );
      readText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
      await userEvent.click(screen.getByTestId('paste-clipboard'));
      expect(await screen.findByTestId('paste-clipboard-note')).toHaveTextContent(
        'Panoya erişilemedi',
      );
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('without a backend extraction says it is off; reading still works', () => {
    setAuthStateForTesting({ status: 'unavailable', user: null });
    renderAt('/', [{ path: '/', element: <TextImportPanel /> }]);
    expect(screen.getByText(/Yeni kelimeleri bulma bu sürümde kapalı/)).toBeInTheDocument();
    expect(screen.getByTestId('open-in-reader')).toBeInTheDocument();
  });

  it('extraction saves the text first, links the job to it and opens the job', async () => {
    const user = userEvent.setup();
    const router = renderAt('/', [
      { path: '/', element: <TextImportPanel /> },
      { path: '/import/:jobId', element: <p>job page</p> },
    ]);
    // The privacy note sits next to the extraction choice.
    expect(
      screen.getByText(
        'Gizli iş belgelerini gönderme: kelimeleri bulmak için metin sunucuya gider.',
      ),
    ).toBeInTheDocument();
    const area = screen.getByRole('textbox', { name: 'İngilizce metin' });
    await user.click(area);
    await user.paste(
      FAKE_SPECS.slice(0, 5)
        .map((s) => s.sentence)
        .join(' '),
    );
    expect(screen.getByText(/kelime ·/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Metindeki yeni kelimeleri bul/ }));
    expect(await screen.findByText('job page')).toBeInTheDocument();
    const job = (await db.import_jobs.toArray())[0] as ImportJobRecord;
    expect(job.title).toMatch(/^After years of trying/);
    expect(router.state.location.pathname).toBe(`/import/${job.id}`);
    expect(job.text_id).toBeTruthy();
    const text = await db.texts.get(job.text_id!);
    expect(text?.kind).toBe('paste');
    expect(text?.body).toMatch(/^After years of trying/);
  });

  it('a pasted Turkish text is not sent for extraction; the screen says why (review #8)', async () => {
    const user = userEvent.setup();
    renderAt('/', [
      { path: '/', element: <TextImportPanel /> },
      { path: '/import/:jobId', element: <p>job page</p> },
    ]);
    await user.click(screen.getByRole('textbox', { name: 'İngilizce metin' }));
    await user.paste(
      'Bugün sabah erkenden kalktım ve parka yürüyüşe gittim. Hava çok güzeldi, ama biraz ' +
        'soğuktu. Sonra bir kafede kahve içtim ve kitabımı okudum.',
    );
    await user.click(screen.getByRole('button', { name: /Metindeki yeni kelimeleri bul/ }));
    expect(await screen.findByTestId('capture-not-english')).toHaveTextContent(
      'Bu metin Türkçe görünüyor.',
    );
    expect(screen.queryByText('job page')).toBeNull();
    expect(await db.import_jobs.count()).toBe(0);
  });

  it('the PDF panel rejects a non-PDF file with a clear message', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = render(
      <TooltipProvider>
        <PdfImportPanel />
      </TooltipProvider>,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu dosya bir PDF değil.');
  });
});

describe('ImportPreviewPage', () => {
  it('"Metni oku" opens the text the words came from (v0.5.1)', async () => {
    const { saveText } = await import('@/data/texts');
    const jobId = await seedReadyJob(5);
    const textId = await saveText({ kind: 'paste', title: 'Kaynak', body: 'The cat sat.' });
    await db.import_jobs.update(jobId, { text_id: textId } as Partial<ImportJobRecord>);
    renderAt(`/import/${jobId}`, [{ path: '/import/:jobId', element: <ImportPreviewPage /> }]);
    expect(await screen.findByTestId('read-text')).toHaveAttribute('href', `/oku/${textId}`);
    expect(screen.getByTestId('read-text')).toHaveTextContent('Metni oku');
  });

  it('smart sections: for you (selected by level), easy and known closed; Biliyorum; confirm creates notes', async () => {
    // "bank" (kıyı) already exists with the same lexicon sense → "Biliyorsun", not selected.
    const { addNoteWithSenses } = await import('@/data');
    await addNoteWithSenses({
      term: 'bank',
      senses: [{ meaning_tr: 'kıyı', lexicon_sense_id: 'lex-sense-9' }],
    });
    const marked: string[] = [];
    setKnownTermsProvider({
      getKnownTermKeys: () => Promise.resolve(new Set()),
      markKnown: (term) => {
        marked.push(term);
        return Promise.resolve();
      },
    });
    const jobId = await seedReadyJob(40);
    const user = userEvent.setup();
    const router = renderAt(`/import/${jobId}`, [
      { path: '/import/:jobId', element: <ImportPreviewPage /> },
    ]);

    // B1 learner, 40 candidates: 9 B1, 11 B2, 4 above B2, 16 lower (one of them known).
    // Selected: all 9 B1 + 1 B2 (≤ 10 %) + 6 lower (closest level first) = 16.
    const forYou = await screen.findByRole('list', { name: 'Senin için' });
    const items = within(forYou).getAllByRole('listitem');
    expect(items).toHaveLength(26);
    expect(screen.getByTestId('smart-summary')).toHaveTextContent(
      'B1 seviyene göre bu metinde 40 kelime: senin için 26, kolay 9, zaten bildiğin 1. Seviyenin çok üstünde olan 4 kelime önerilmedi.',
    );
    expect(screen.getByText('16/36 seçili', { selector: 'span[aria-live]' })).toBeInTheDocument();
    // Never above B2: C1/C2 candidates are not listed at all.
    for (const term of ['subsidy', 'cut corners', 'by and large', 'hinder'])
      expect(screen.queryByText(term, { selector: 'span[lang="en"]' })).toBeNull();
    const selectedLevels = items
      .filter((li) => within(li).getByRole('checkbox').getAttribute('aria-checked') === 'true')
      .map((li) => li.querySelector('[data-level]')?.getAttribute('data-level'));
    expect(selectedLevels.filter((l) => l === 'B1')).toHaveLength(9);
    expect(selectedLevels.filter((l) => l === 'B2')).toHaveLength(1);
    expect(selectedLevels.filter((l) => l === 'A1' || l === 'A2')).toHaveLength(6);

    // Surface highlighted in its sentence; level badge with its source.
    const giveUp = row(items, 'give up');
    expect(within(giveUp).getByText('gave up', { selector: 'mark' })).toBeInTheDocument();
    expect(giveUp.querySelector('[data-level="A2"]')).not.toBeNull();
    // Low confidence: text + percentage, not colour alone.
    const low = row(items, 'curb');
    expect(within(low).getByText('Emin değil')).toBeInTheDocument();
    expect(within(low).getByText('%55')).toBeInTheDocument();

    // "Kolay" and "Biliyorsun" are closed; opening shows them.
    expect(screen.queryByRole('list', { name: 'Kolay' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Kolay \d+$/ }));
    expect(
      within(screen.getByRole('list', { name: 'Kolay' })).getAllByRole('listitem'),
    ).toHaveLength(9);
    await user.click(screen.getByRole('button', { name: /^Biliyorsun \d+$/ }));
    const bank = row(
      within(screen.getByRole('list', { name: 'Biliyorsun' })).getAllByRole('listitem'),
      'bank',
    );
    expect(within(bank).getByText('Zaten var')).toBeInTheDocument();
    expect(within(bank).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');

    // Type filter.
    await user.click(screen.getByRole('button', { name: /^Kalıp/, pressed: false }));
    const patterns = new Set(FAKE_SPECS.filter((s) => s.type === 'pattern').map((s) => s.term));
    const shownPatterns = within(screen.getByRole('list', { name: 'Senin için' }))
      .getAllByRole('listitem')
      .map((li) => li.querySelector('span[lang="en"]')!.textContent!);
    expect(shownPatterns.length).toBeGreaterThan(0);
    expect(shownPatterns.every((t) => patterns.has(t))).toBe(true);
    await user.click(screen.getByRole('button', { name: /^Tümü/, pressed: false }));

    // "Biliyorum": cope moves to "Biliyorsun", unselected; the provider hears about it.
    const list = () =>
      within(screen.getByRole('list', { name: 'Senin için' })).getAllByRole('listitem');
    await user.click(within(row(list(), 'cope')).getByRole('button', { name: 'cope: biliyorum' }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Biliyorsun' })).getByText('cope', {
          selector: 'span[lang="en"]',
        }),
      ).toBeInTheDocument(),
    );
    expect(marked).toEqual(['cope']);

    // Edit a meaning in place.
    const reluctant = row(list(), 'reluctant');
    const input = within(reluctant).getByRole('textbox', { name: 'Türkçe anlamı: reluctant' });
    await user.clear(input);
    await user.type(input, 'gönülsüz{Enter}');
    expect(within(reluctant).getByText('Düzeltildi')).toBeInTheDocument();

    // Select none in "Senin için", then two.
    await user.click(screen.getByRole('button', { name: 'Senin için: hiçbirini seçme' }));
    expect(screen.getByRole('button', { name: 'Eklenecek kelime seç' })).toBeDisabled();
    await user.click(within(row(list(), 'reluctant')).getByRole('checkbox'));
    await user.click(within(row(list(), 'give up')).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: '2 kelimeyi ekle' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/library'));
    expect(await screen.findByText('2 kelime eklendi')).toBeInTheDocument();
    const note = (await db.notes.where('term_norm').equals('reluctant').first())!;
    const sense = (await db.senses.where('note_id').equals(note.id).first())!;
    expect(sense).toMatchObject({
      meaning_tr: 'isteksiz',
      meaning_tr_override: 'gönülsüz',
      lexicon_sense_id: 'lex-sense-1',
    });
    expect((await getImportJob(jobId))!.status).toBe('done');
  }, 30_000);

  it('show_easy_candidates opens "Kolay" by default; a text without B1 words selects nothing', async () => {
    const { updateSettings } = await import('@/data');
    await updateSettings({ show_easy_candidates: true });
    // The first 12 corpus words have no B1 word (A1–A2, B2, C1, C2).
    const jobId = await seedReadyJob(12);
    renderAt(`/import/${jobId}`, [{ path: '/import/:jobId', element: <ImportPreviewPage /> }]);
    expect(
      await screen.findByText(/Bu metinde B1 seviyesinde yeni kelime yok/),
    ).toBeInTheDocument();
    expect(screen.getByText('0/9 seçili', { selector: 'span[aria-live]' })).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Kolay' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Kolay \d+$/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('a word marked known elsewhere while the preview is open is unselected (B1)', async () => {
    const known = new Set<string>();
    setKnownTermsProvider({
      getKnownTermKeys: () => Promise.resolve(new Set(known)),
      markKnown: () => Promise.resolve(),
    });
    const jobId = await seedReadyJob(40);
    renderAt(`/import/${jobId}`, [{ path: '/import/:jobId', element: <ImportPreviewPage /> }]);
    const forYou = await screen.findByRole('list', { name: 'Senin için' });
    const selected = within(forYou)
      .getAllByRole('listitem')
      .find((li) => within(li).getByRole('checkbox').getAttribute('aria-checked') === 'true')!;
    const term = selected.querySelector('span[lang="en"]')!.textContent!;
    expect(screen.getByText('16/36 seçili', { selector: 'span[aria-live]' })).toBeInTheDocument();
    known.add(term.toLowerCase());
    const { refreshKnownCandidates } = await import('@/data/smartExtract');
    await refreshKnownCandidates(jobId);
    await waitFor(() =>
      expect(screen.getByText('15/36 seçili', { selector: 'span[aria-live]' })).toBeInTheDocument(),
    );
  });

  it('shows a friendly page for an unknown job', async () => {
    renderAt('/import/nope', [{ path: '/import/:jobId', element: <ImportPreviewPage /> }]);
    expect(await screen.findByText('Bu liste bulunamadı')).toBeInTheDocument();
  });
});
