// The reader screen, the lists of Oku and Bugün's line to read (v0.5 İP1) on the real Dexie schema.
import { act, configure, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addNoteWithSenses,
  applyWordBankPage,
  db,
  getText,
  markKnown,
  saveText,
  setTextFinished,
  updateSettings,
} from '@/data';
import { setLevelDataForTests } from '@/data/levelData';
import { applyGradedCatalogPage, setGradedRemoteForTests } from '@/data/library';
import { resetKnowledgeCache } from '@/data/knowledge';
import { parseClientLevels } from '@/domain/level';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { setAuthStateForTesting } from '@/features/auth/session';
import { DecksPage } from '@/features/decks/DecksPage';
import { TextImportPanel } from '@/features/import/TextImportPanel';
import { READER_EXIT, ReaderPage } from './ReaderPage';
import { ReadingTab } from './ReadingTab';
import { TodayReading } from './TodayReadingCard';
import { useListenAlong, type ListenAlongDeps } from './useListenAlong';

configure({ asyncUtilTimeout: 5000 });

const LEVELS = [
  '# @min_zipf 3',
  'walk\t5.1\tv:A1:j',
  'park\t5.0\tn:A1:j',
  'dog\t5.0\tn:A1:j',
  'morning\t5.2\tn:A1:j',
  'cope\t4.1\tv:B1:j',
  'serendipity\t3.1\tn:C2:o',
].join('\n');

const BODY =
  'Every morning I walk my dog in the park. It is quiet there.\n\nOne day I found serendipity in the park. I cope with it.';

beforeEach(async () => {
  await resetDb();
  localStorage.clear(); // the reader's own choices (sheet view, colours)
  resetKnowledgeCache();
  setLevelDataForTests(parseClientLevels(LEVELS));
  await updateSettings({ timezone: 'Europe/Istanbul', level: 'A2' });
  await applyWordBankPage([
    {
      lemma_norm: 'serendipity',
      pos: 'noun',
      lemma: 'serendipity',
      cefr: 'C2',
      list_source: 'octanove',
      zipf: 3.1,
      lexicon_term_id: null,
      senses: [
        {
          meaning_tr: 'mutlu tesadüf',
          example_en: 'It was pure serendipity.',
          example_tr: 'Tamamen mutlu bir tesadüftü.',
          sense_id: null,
        },
      ],
      retired: false,
      server_seq: 1,
    },
  ]);
});
afterEach(() => {
  setLevelDataForTests(null);
  setGradedRemoteForTests(undefined);
});

const openReader = (id: string) =>
  renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
const word = (text: string) =>
  within(screen.getByTestId('reader-text')).getAllByText(text, { selector: '[data-t]' }).at(0)!;

describe('ReaderPage', () => {
  it('colours the text, shows the coverage and counts the encounters once per text', async () => {
    const cope = await addNoteWithSenses({ term: 'cope', senses: [{ meaning_tr: 'başa çıkmak' }] });
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    const first = openReader(id);
    expect(await screen.findByRole('heading', { name: 'A walk' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('reader-coverage')).toHaveTextContent(
        /Bu metnin %\d+'(ını|ini|sini|ünü|sını|unu|ü|i) biliyorsun/,
      ),
    );
    await waitFor(() => expect(word('serendipity')).toHaveAttribute('data-mark', 'new'));
    // A card not studied yet is drawn as new, not as being learned (2026-11-26 #11).
    expect(word('cope')).toHaveAttribute('data-mark', 'fresh');
    expect(word('walk')).not.toHaveAttribute('data-mark');
    await waitFor(async () =>
      expect(await db.encounters.where('note_id').equals(cope.note.id).count()).toBe(1),
    );
    first.unmount();
    // The same text opened again: nothing more is counted ("metinde" counts texts).
    openReader(id);
    await screen.findByTestId('reader-coverage');
    await new Promise((r) => setTimeout(r, 50));
    const rows = await db.encounters.where('note_id').equals(cope.note.id).toArray();
    expect(rows.reduce((n, r) => n + r.n, 0)).toBe(1);
    // The colours can be switched off.
    await updateSettings({ reader_highlight: false });
    await waitFor(() => expect(word('serendipity')).not.toHaveAttribute('data-mark'));
  });

  it('a tapped word: the meaning offline at once, then a card with the sentence', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    await waitFor(() => expect(word('serendipity')).toHaveAttribute('data-mark', 'new'));
    await user.click(word('serendipity'));
    const sheet = await screen.findByRole('dialog');
    // "Hep tahmin ettir" is off by default: no guess step, even for a new word (decision 0089).
    expect(await within(sheet).findByText('mutlu tesadüf')).toBeInTheDocument();
    expect(within(sheet).queryByTestId('reader-reveal')).toBeNull();
    await user.click(within(sheet).getByTestId('reader-add-card'));
    await within(sheet).findByText('Bu kelime kartlarında var.');
    // Met in this text (2026-11-26 #11): counted at once, not "henüz karşılaşmadın".
    await waitFor(() =>
      expect(within(sheet).getByTestId('encounter-line')).toHaveTextContent(
        'Bu kelimeyi 1 metinde gördün',
      ),
    );
    const note = (await db.notes.toArray()).find((n) => n.term_norm === 'serendipity')!;
    expect(await db.encounters.where('note_id').equals(note.id).count()).toBe(1);
    const sense = (await db.senses.where('note_id').equals(note.id).toArray())[0]!;
    expect(sense).toMatchObject({
      meaning_tr: 'mutlu tesadüf',
      source_sentence: 'One day I found serendipity in the park.',
      span: [16, 27],
    });
    // The word now shows as a card not studied yet.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(word('serendipity')).toHaveAttribute('data-mark', 'fresh'));
    // Escape gives the focus back to the word, so the keyboard goes on from there.
    await waitFor(() => expect(word('serendipity')).toHaveFocus());
  });

  it('selects a phrase by growing the selection', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'P', body: 'I walk my dog every morning.' });
    openReader(id);
    await screen.findByTestId('reader-coverage');
    await user.click(word('walk'));
    const sheet = await screen.findByRole('dialog');
    // Growing the selection is behind "Daha fazla", which stays open for the next word.
    expect(within(sheet).queryByRole('button', { name: 'Sonraki kelimeyi de al' })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Daha fazla' }));
    await user.click(within(sheet).getByRole('button', { name: 'Sonraki kelimeyi de al' }));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'walk my' })).toBeInTheDocument(),
    );
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Daha az' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('the top holds close, "Diğer", listen and the two switches; the settings are in the menu', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    const bar = (await screen.findByTestId('reader-listen')).closest('header')!;
    await screen.findByTestId('reader-coverage');
    expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Okuyucuyu kapat',
      'Diğer',
      'Dinleyerek oku',
      'Renkler',
      'Türkçe',
    ]);
    for (const name of ['Renkler', 'Türkçe'])
      expect(within(bar).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
    await user.click(within(bar).getByRole('button', { name: 'Diğer' }));
    // The Turkish is a switch of the bar, not a menu item.
    expect(screen.queryByRole('menuitem', { name: 'Türkçesini göster' })).toBeNull();
    await user.click(await screen.findByRole('menuitem', { name: 'Okuma ayarları' }));
    expect(await screen.findByRole('dialog', { name: 'Okuma ayarları' })).toBeInTheDocument();
  });

  it('several meanings: the first is shown, another can be put on the card', async () => {
    const user = userEvent.setup();
    await applyWordBankPage([
      {
        lemma_norm: 'cope',
        pos: 'noun',
        lemma: 'cope',
        cefr: 'C2',
        list_source: 'octanove',
        zipf: 3.1,
        lexicon_term_id: null,
        senses: ['başa çıkmak', 'pelerin'].map((meaning_tr) => ({
          meaning_tr,
          example_en: 'An example.',
          example_tr: 'Bir örnek.',
          sense_id: null,
        })),
        retired: false,
        server_seq: 2,
      },
    ]);
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    await screen.findByTestId('reader-coverage');
    await user.click(word('cope'));
    const sheet = await screen.findByRole('dialog', { name: 'cope' });
    expect(await within(sheet).findByText('başa çıkmak')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Daha fazla' }));
    const choices = within(sheet).getByRole('list', { name: 'Karta girecek anlam' });
    await user.click(within(choices).getByRole('button', { name: /pelerin/ }));
    await user.click(within(sheet).getByRole('button', { name: 'Kartlarıma ekle' }));
    await within(sheet).findByText('Bu kelime kartlarında var.');
    const note = (await db.notes.toArray()).find((n) => n.term_norm === 'cope')!;
    const senses = await db.senses.where('note_id').equals(note.id).toArray();
    expect(senses.map((s) => s.meaning_tr)).toEqual(['pelerin']);
  });

  it('finishing, "zordu" and reading again', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    await user.click(await screen.findByTestId('reader-finish'));
    await user.click(await screen.findByRole('button', { name: 'Zordu' }));
    await waitFor(async () => expect((await getText(id))!.feedback).toBe('hard'));
    expect((await db.settings.get('settings'))!.reading_offset).toBe(0.1);
    await user.click(screen.getByRole('button', { name: 'Yeniden oku' }));
    await waitFor(async () => expect((await getText(id))!.finished_at).toBeNull());
  });

  it('after "Bitirdim" there are three optional answers; "uygundu" keeps the difficulty', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    await user.click(await screen.findByTestId('reader-finish'));
    const group = await screen.findByRole('group', { name: 'Bu metin sana nasıldı?' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Kolaydı',
      'Uygundu',
      'Zordu',
    ]);
    expect(screen.getByText('İstersen cevap vermeden geçebilirsin.')).toBeInTheDocument();
    // Finishing alone records no answer.
    expect((await getText(id))!.finished_at).not.toBeNull();
    expect((await getText(id))!.feedback ?? null).toBeNull();

    await user.click(within(group).getByRole('button', { name: 'Zordu' }));
    await waitFor(async () => expect((await db.settings.get('settings'))!.reading_offset).toBe(0.1));
    await user.click(within(group).getByRole('button', { name: 'Uygundu' }));
    await waitFor(async () => expect((await getText(id))!.feedback).toBe('ok'));
    expect((await db.settings.get('settings'))!.reading_offset).toBe(0);
    await waitFor(() =>
      expect(within(group).getByRole('button', { name: 'Uygundu' })).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(await screen.findByText('Teşekkürler. Okuma zorluğun böyle kalacak.')).toBeInTheDocument();
    // Tapping the chosen answer again takes it back.
    await user.click(within(group).getByRole('button', { name: 'Uygundu' }));
    await waitFor(async () => expect((await getText(id))!.feedback).toBeNull());
  });

  it('an unknown text id says so', async () => {
    openReader('nope');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Metin bulunamadı' }),
    ).toBeInTheDocument();
  });
});

// ------------------------------------------------------------------ v0.5.1 (decision 0054)

const GID = '00000000-0000-4000-8000-000000000001';
const GRADED_SENTENCES = [
  { en: 'The train was late.', tr: 'Tren geç kaldı.', audio_key: 'en-US/aaa.mp3', p: 0 },
  { en: 'We waited at the station.', tr: 'İstasyonda bekledik.', audio_key: 'en-US/bbb.mp3', p: 0 },
  { en: 'Then it came.', tr: 'Sonra geldi.', audio_key: null, p: 1 },
];
const GRADED_BODY = 'The train was late. We waited at the station.\n\nThen it came.';
const catalogRow = (n: number, title: string) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  level: 'A2',
  topic: 'travel',
  title,
  words: 12,
  tokens: 10,
  cov_level: 0.97,
  lemma_profile: { train: 1, late: 1, station: 1 },
  target_lemmas: ['station'],
  status: 'approved',
  server_seq: n,
});

async function seedGraded() {
  setGradedRemoteForTests(null);
  await applyGradedCatalogPage([catalogRow(1, 'The Late Train'), catalogRow(2, 'Another Day')]);
  await db.graded_bodies.put({
    id: GID,
    title: 'The Late Train',
    sentences: GRADED_SENTENCES,
    glosses: [],
    fetched_at: 1,
  });
}

describe('library texts in the reader', () => {
  it('shows the text from its sentences, each sentence’s Turkish, and keeps the body', async () => {
    const user = userEvent.setup();
    await seedGraded();
    // A row made by v0.5 (empty body): it opens all the same.
    const id = await saveText({
      kind: 'graded',
      graded_id: GID,
      title: 'The Late Train',
      body: '',
    });
    openReader(id);
    expect(await screen.findByRole('heading', { name: 'The Late Train' })).toBeInTheDocument();
    expect(screen.getByTestId('reader-text')).toHaveTextContent(
      'The train was late. We waited at the station.',
    );
    expect(word('station')).toBeInTheDocument();
    expect(screen.queryByText('Bu metnin içeriği henüz bu cihazda yok.')).toBeNull();
    await waitFor(async () => expect((await getText(id))!.body).toBe(GRADED_BODY));

    // "Türkçe" turns the text in its place: Turkish instead of the English, never under it.
    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    const paragraphs = () => [...screen.getByTestId('reader-text').querySelectorAll('p')].map((p) => p.textContent);
    expect(paragraphs()).toEqual(['Tren geç kaldı. İstasyonda bekledik.', 'Sonra geldi.']);
    expect(screen.getByTestId('reader-text')).toHaveAttribute('lang', 'tr');
    expect(screen.queryByTestId('analysis-note')).toBeNull();
    // A sentence there opens both languages, without a word view.
    await user.click(screen.getByText('İstasyonda bekledik.'));
    let sheet = await screen.findByRole('dialog', { name: 'Cümle' });
    expect(within(sheet).getByTestId('reader-sentence')).toHaveTextContent(
      'We waited at the station.İstasyonda bekledik.',
    );
    expect(within(sheet).queryByRole('radio')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Türkçe', hidden: true }));
    expect(paragraphs()).toEqual(['The train was late. We waited at the station.', 'Then it came.']);

    // A tapped word's sheet turns to its sentence.
    await user.click(word('station'));
    sheet = await screen.findByRole('dialog', { name: 'station' });
    await user.click(within(sheet).getByRole('radio', { name: 'Cümle' }));
    expect(within(sheet).getByTestId('sentence-tr')).toHaveTextContent('İstasyonda bekledik.');
  });

  it('/oku/<library id> makes the reading row and opens it', async () => {
    await seedGraded();
    const { router } = renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${GID}` });
    expect(await screen.findByRole('heading', { name: 'The Late Train' })).toBeInTheDocument();
    const rows = await db.texts.toArray();
    expect(rows).toEqual([expect.objectContaining({ kind: 'graded', graded_id: GID })]);
    expect(router.state.location.pathname).toBe(`/oku/${rows[0]!.id}`);
  });

  it('a library text that is not on the device and cannot be fetched says so', async () => {
    setGradedRemoteForTests(null);
    const id = await saveText({ kind: 'graded', graded_id: GID, title: 'Gone', body: '' });
    openReader(id);
    expect(await screen.findByText('Bu metin henüz bu cihazda değil')).toBeInTheDocument();
  });
});

describe('reading position (v0.5.1)', () => {
  it('leaving saves the position on screen, not the end of the text', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    const { unmount } = openReader(id);
    await screen.findByTestId('reader-coverage');
    unmount();
    await waitFor(async () => expect((await getText(id))!.read_ms).toBeGreaterThanOrEqual(0));
    await new Promise((r) => setTimeout(r, 50));
    expect((await getText(id))!.progress_offset).toBe(0);
  });

  it('a resumed text keeps its place when left without scrolling', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    const third = BODY.indexOf('One day');
    await db.texts.update(id, { progress_offset: third });
    const { unmount } = openReader(id);
    expect(await screen.findByTestId('reader-coverage')).toBeInTheDocument();
    // No dangling "Kaldığın yerden" beside the word count: the text simply opens there.
    expect(screen.queryByText('Kaldığın yerden')).toBeNull();
    unmount();
    await new Promise((r) => setTimeout(r, 50));
    expect((await getText(id))!.progress_offset).toBe(third);
  });
});

describe('own words, the colour legend and the new words (v0.5.1)', () => {
  it('a word shows its meaning at once; "Hep tahmin ettir" asks first for every word', async () => {
    const user = userEvent.setup();
    await addNoteWithSenses({ term: 'cope', senses: [{ meaning_tr: 'başa çıkmak' }] });
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    await waitFor(() => expect(word('cope')).toHaveAttribute('data-mark', 'fresh'));
    await user.click(word('cope'));
    let sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByText('başa çıkmak')).toBeInTheDocument();
    expect(within(sheet).queryByTestId('reader-reveal')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await updateSettings({ reader_always_guess: true });
    await user.click(word('cope'));
    sheet = await screen.findByRole('dialog');
    // The setting reaches the reader through a live query: wait for it rather than read at once.
    expect(await within(sheet).findByTestId('reader-reveal')).toBeInTheDocument();
    expect(within(sheet).queryByText('başa çıkmak')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // A new word asks too, and shows the meaning after "Anlamı göster".
    await user.click(word('serendipity'));
    sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText(/Önce cümleye bak/)).toBeInTheDocument();
    expect(within(sheet).queryByText('mutlu tesadüf')).toBeNull();
    await user.click(within(sheet).getByTestId('reader-reveal'));
    expect(await within(sheet).findByText('mutlu tesadüf')).toBeInTheDocument();
  });

  it('shows the colour legend once', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    const first = openReader(id);
    expect(await screen.findByTestId('reader-legend')).toHaveTextContent('Renklerin anlamı');
    first.unmount();
    openReader(id);
    await screen.findByTestId('reader-coverage');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('reader-legend')).toBeNull();
  });

  it('sums up the new words and adds several at once', async () => {
    const user = userEvent.setup();
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    openReader(id);
    const summary = await screen.findByTestId('reader-summary');
    expect(summary).toHaveTextContent(/Bu metinde \d+ yeni kelime gördün · henüz eklemedin/);
    await user.click(within(summary).getByTestId('reader-new-words-open'));
    const sheet = await screen.findByRole('dialog', { name: 'Bu metindeki yeni kelimeler' });
    const list = await within(sheet).findByTestId('reader-new-words');
    expect(within(list).getByRole('checkbox', { name: /serendipity mutlu tesadüf/ })).toBeChecked();
    await user.click(within(sheet).getByTestId('reader-new-words-add'));
    await waitFor(async () =>
      expect((await db.notes.toArray()).map((n) => n.term_norm)).toContain('serendipity'),
    );
    const note = (await db.notes.toArray()).find((n) => n.term_norm === 'serendipity')!;
    expect((await db.senses.where('note_id').equals(note.id).toArray())[0]).toMatchObject({
      meaning_tr: 'mutlu tesadüf',
      source_sentence: 'One day I found serendipity in the park.',
    });
    await waitFor(() => expect(summary).toHaveTextContent(/· 1'ini ekledin/));
  });
});

describe('useListenAlong', () => {
  it('reads sentence by sentence, pre-generated audio first, device voice otherwise', () => {
    const played: string[] = [];
    const done: (() => void)[] = [];
    const deps: ListenAlongDeps = {
      ready: (t) => t.startsWith('B'),
      playReady: (t, _v, onDone) => (played.push(`mp3:${t}`), done.push(onDone), true),
      device: (t, _v, onDone) => (played.push(`tts:${t}`), done.push(onDone), true),
      prefetch: vi.fn(),
      playClip: vi.fn(() => true),
      prefetchClips: vi.fn(),
      cancel: vi.fn(),
    };
    const { result } = renderHook(() =>
      useListenAlong(['A one.', '—', 'B two.', 'C three.'], 'en-US', true, deps),
    );
    act(() => void result.current.start(0));
    expect(result.current.current).toBe(0);
    act(() => done.shift()!());
    expect(result.current.current).toBe(2); // the dash is skipped
    act(() => done.shift()!());
    act(() => result.current.stop());
    expect(result.current.current).toBeNull();
    act(() => done.shift()!()); // a late "done" after stop does nothing
    expect(played).toEqual(['tts:A one.', 'mp3:B two.', 'tts:C three.']);
    expect(result.current.current).toBeNull();
    expect(deps.prefetch).toHaveBeenCalled();
  });
});

describe('useListenAlong speed (v0.5.2)', () => {
  it('passes the listening speed to every voice, normal speed as no rate', () => {
    const rates: (number | undefined)[] = [];
    const done: (() => void)[] = [];
    const deps: ListenAlongDeps = {
      ready: () => false,
      playReady: () => false,
      device: (_t, _v, onDone, rate) => (rates.push(rate), done.push(onDone), true),
      prefetch: vi.fn(),
      playClip: (_k, onDone, _f, rate) => (rates.push(rate), done.push(onDone), true),
      prefetchClips: vi.fn(),
      cancel: vi.fn(),
    };
    const { result, rerender } = renderHook(({ rate }: { rate: number }) =>
      useListenAlong(['One.', 'Two.', 'Three.'], 'en-US', false, deps, ['a.mp3', null, null], rate),
    { initialProps: { rate: 0.75 } });
    act(() => void result.current.start(0));
    act(() => done.shift()!());
    rerender({ rate: 1 });
    act(() => done.shift()!());
    expect(rates).toEqual([0.75, 0.75, undefined]);
  });
});

describe('useListenAlong with recorded sentences (library texts)', () => {
  it('plays each sentence’s clip, the device voice where a clip fails or is missing', () => {
    const played: string[] = [];
    const done: (() => void)[] = [];
    const deps: ListenAlongDeps = {
      ready: () => false,
      playReady: () => false,
      device: (t, _v, onDone) => (played.push(`tts:${t}`), done.push(onDone), true),
      prefetch: vi.fn(),
      playClip: (key, onDone, fallback) => {
        if (key === 'bad') return fallback();
        played.push(`clip:${key}`);
        done.push(onDone);
        return true;
      },
      prefetchClips: vi.fn(),
      cancel: vi.fn(),
    };
    const { result } = renderHook(() =>
      useListenAlong(['One.', 'Two.', 'Three.'], 'en-GB', true, deps, ['a.mp3', 'bad', null]),
    );
    act(() => void result.current.start(0));
    act(() => done.shift()!());
    act(() => done.shift()!());
    act(() => done.shift()!());
    expect(played).toEqual(['clip:a.mp3', 'tts:Two.', 'tts:Three.']);
    expect(deps.prefetchClips).toHaveBeenCalledWith(['bad', null]);
    expect(result.current.current).toBeNull();
  });
});

describe('the lists of Oku and the line to read on Bugün', () => {
  it('lists my texts with their progress and deletes one', async () => {
    const user = userEvent.setup();
    const a = await saveText({ kind: 'paste', title: 'First text', body: BODY }, 1000);
    const b = await saveText(
      { kind: 'pdf', title: 'Book', body: BODY, source_url: 'book.pdf' },
      2000,
    );
    await setTextFinished(b, true, 3000);
    renderRoute(<ReadingTab />);
    const list = await screen.findByTestId('my-texts');
    expect(within(list).getByRole('link', { name: /First text/ })).toHaveAttribute(
      'href',
      `/oku/${a}`,
    );
    expect(within(list).getByRole('link', { name: /Book/ })).toHaveTextContent('PDF · Bitti');
    expect(within(list).getByRole('link', { name: /First text/ })).toHaveTextContent('Başlanmadı');
    // Reversible, so no confirm: it goes at once, with "Geri al" in a toast.
    // "Sil" waits in the row's quiet ⋯ menu; no bin on every row.
    expect(within(list).queryByRole('button', { name: /sil/i })).toBeNull();
    await user.click(within(list).getByRole('button', { name: '“First text” için işlemler' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sil' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /First text/ })).toBeNull());
    expect((await db.texts.get(a))!.deleted_at).not.toBeNull();
  });

  it('labels a picked text and an earlier daily story by what they are (B6)', async () => {
    const story = (day: string, source?: 'daily' | 'picked') => ({
      day,
      ...(source ? { source } : {}),
      prompt_version: 'story-v1',
      targets: [],
      questions: [],
      glossed: [],
      unknown_rate: 0.03,
    });
    await saveText({ kind: 'story', title: 'Mine', body: BODY, story: story('2026-10-20', 'picked') }, 1000);
    await saveText({ kind: 'story', title: 'Old story', body: BODY, story: story('2026-10-20') }, 2000);
    renderRoute(<ReadingTab />);
    const list = await screen.findByTestId('my-texts');
    expect(within(list).getByRole('link', { name: /Mine/ })).toHaveTextContent('Kelimelerimle metin');
    expect(within(list).getByRole('link', { name: /Old story/ })).toHaveTextContent(/Hikâye · 20 Eki/);
    expect(within(list).queryByText('Bugünün hikâyesi')).toBeNull();
  });

  it('a library text I opened is listed once, as "%x okundu"', async () => {
    const user = userEvent.setup();
    await seedGraded();
    const id = await saveText({
      kind: 'graded',
      graded_id: GID,
      title: 'The Late Train',
      body: GRADED_BODY,
    });
    await db.texts.update(id, { progress_offset: GRADED_BODY.indexOf('Then') });
    renderRoute(<ReadingTab />);
    const mine = await screen.findByTestId('my-texts');
    const link = within(mine).getByRole('link', { name: /The Late Train/ });
    expect(link).toHaveTextContent(/Kitaplık · %\d+ okundu/);
    // The whole library is closed until asked for.
    expect(screen.queryByRole('list', { name: 'Metinler' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: /^Bütün metinler/ }));
    const library = await screen.findByRole('list', { name: 'Metinler' });
    await waitFor(() => expect(within(library).getAllByRole('listitem')).toHaveLength(1));
    expect(library).toHaveTextContent('Another Day');
    expect(library).not.toHaveTextContent('The Late Train');
  });

  it('Kelimeler has no Okuma view (texts live in Oku), and the reader closes to Oku', async () => {
    renderRoute(<DecksPage />, { path: '/decks', url: '/decks?tab=reading' });
    expect(screen.queryByRole('link', { name: 'Okuma' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Metinlerim' })).toBeNull();
    expect(READER_EXIT).toBe('/oku');
  });

  it('Bugün: the text left unfinished, with how far it was read', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    renderRoute(<TodayReading />);
    const line = await screen.findByTestId('today-reading');
    expect(line).toHaveAttribute('href', `/oku/${id}`);
    expect(line).toHaveTextContent('A walk');
    expect(line).toHaveTextContent('Okumaya başla');
    await db.texts.update(id, { progress_offset: Math.round(BODY.length / 2) });
    await waitFor(() => expect(line).toHaveTextContent('%50 okudun, kaldığın yerden devam et'));
  });

  it('Bugün: with nothing unfinished, a library text at the user’s difficulty', async () => {
    setGradedRemoteForTests(null);
    for (const w of ['walk', 'park', 'dog', 'morning']) await markKnown(w, 'manual');
    await applyGradedCatalogPage([
      { ...catalogRow(1, 'Too Hard'), lemma_profile: { serendipity: 5, blorp: 9 } },
      { ...catalogRow(2, 'In the Park'), lemma_profile: { walk: 9, park: 5, dog: 5, morning: 5 } },
    ]);
    // Finished texts are not "continue".
    await setTextFinished(await saveText({ kind: 'paste', title: 'Done one', body: BODY }), true);
    renderRoute(<TodayReading />);
    const line = await screen.findByTestId('today-reading-suggestion');
    expect(line).toHaveAttribute('href', `/oku/${catalogRow(2, '').id}`);
    expect(line).toHaveTextContent('In the Park');
    expect(line).toHaveTextContent('zorluğuna uygun');
    expect(screen.queryByTestId('today-reading')).toBeNull();
  });

  it('Bugün: no text and no library: no line at all', async () => {
    setGradedRemoteForTests(null);
    const { container } = renderRoute(<TodayReading />);
    // Longer than the wait before the library is asked (1.5 s).
    await act(async () => void (await new Promise((r) => setTimeout(r, 1800))));
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toBe('');
  });
});

describe('Okuyucuda aç', () => {
  const panel = () => renderRoute(<TextImportPanel />, { path: '*', url: '/add?tab=paste' });

  it('a guest pastes a text and it opens in the reader (no account, no AI)', async () => {
    const user = userEvent.setup();
    setAuthStateForTesting({ status: 'guest', user: null });
    const { router } = panel();
    // v0.5.1: the paste box is open for guests too; only extraction asks for sign-in.
    expect(screen.queryByTestId('capture-extract')).toBeNull();
    await user.click(screen.getByRole('textbox', { name: 'İngilizce metin' }));
    await user.paste('The cat sat on the mat.');
    await user.click(screen.getByRole('button', { name: /^Okuyucuda aç/ }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/oku\//));
    const id = router.state.location.pathname.split('/')[2]!;
    expect(await getText(id)).toMatchObject({
      kind: 'paste',
      title: 'The cat sat on the mat.',
      body: 'The cat sat on the mat.',
    });
  });

  it('signed in: next to "Metindeki yeni kelimeleri bul" in the paste form', async () => {
    const user = userEvent.setup();
    setAuthStateForTesting({
      status: 'signed_in',
      user: { id: 'u1', email: 'h@example.com', name: 'Hasan', avatarUrl: null },
    });
    const { router } = panel();
    await user.click(await screen.findByRole('textbox', { name: 'İngilizce metin' }));
    await user.paste('Dogs bark at night.');
    await user.click(screen.getByTestId('open-in-reader'));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/oku\//));
    expect(await db.import_jobs.count()).toBe(0); // reading starts no AI import
  });
});
