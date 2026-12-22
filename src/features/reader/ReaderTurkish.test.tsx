// "Türkçe", "Renkler" and the sheet's Cümle view on the user's own text (decision 0095), on the
// real Dexie schema; only the answers of ai-sentences are made up.
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveText, updateSettings } from '@/data';
import { resetKnowledgeCache } from '@/data/knowledge';
import { setLevelDataForTests } from '@/data/levelData';
import { analysedSentences, setAnalyseForTests } from '@/data/sentenceParts';
import { parseClientLevels } from '@/domain/level';
import { placeParts } from '@/domain/sentenceParts';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReaderPage } from './ReaderPage';

configure({ asyncUtilTimeout: 5000 });

const BODY = 'The Boat.\n\nOne morning a small boat appeared. She carried it.\n\nThey talked.';
const ANSWERS: Record<string, [string, [string, string, string?][]]> = {
  'The Boat.': ['Tekne', []],
  'One morning a small boat appeared.': [
    'Bir sabah küçük bir tekne göründü.',
    [['z', 'One morning', 'Bir sabah'], ['s', 'a small boat', 'küçük bir tekne'], ['v', 'appeared', 'göründü']],
  ],
  'She carried it.': ['Onu taşıdı.', [['s', 'She'], ['v', 'carried', 'taşıdı'], ['o', 'it', 'Onu']]],
  // Titles are asked for with their text (decision 0095).
  'The boat': ['Tekne', []],
  Other: ['Diğer', []],
  'They talked.': ['Konuştular.', [['s', 'They'], ['v', 'talked', 'Konuştular']]],
};
type Analyse = NonNullable<Parameters<typeof setAnalyseForTests>[0]>;
const answer: Analyse = async (req) => ({
  prompt_version: 'sentences-v1',
  model: 'test',
  sentences: req.sentences.map((s) => {
    const [tr, parts] = ANSWERS[s.en]!;
    return {
      i: s.i,
      tr,
      parts: placeParts(s.en, tr, parts.map(([role, en, t]) => ({ role, en: [en], tr: t ? [t] : [] }))),
    };
  }),
  usage: null,
});
const asked: string[][] = [];
const serve = (fn: Analyse) =>
  setAnalyseForTests((req, opts) => {
    asked.push(req.sentences.map((s) => s.en));
    return fn(req, opts);
  });

beforeEach(async () => {
  await resetDb();
  resetKnowledgeCache();
  localStorage.clear();
  asked.length = 0;
  setLevelDataForTests(parseClientLevels('# @min_zipf 3\nboat\t5.1\tn:A1:j\nmorning\t5.2\tn:A1:j'));
  await updateSettings({ timezone: 'Europe/Istanbul', level: 'A2' });
  serve(answer);
});
afterEach(() => {
  setLevelDataForTests(null);
  setAnalyseForTests(null);
  vi.restoreAllMocks();
});

const open = async (title = 'The boat') => {
  const id = await saveText({ kind: 'paste', title, body: BODY });
  const view = renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
  await screen.findByTestId('reader-coverage');
  return { id, view };
};
const text = () => screen.getByTestId('reader-text');
const paragraphs = () => [...text().querySelectorAll('p')].map((p) => p.textContent);
const word = (w: string) => within(text()).getAllByText(w, { selector: '[data-t]' })[0]!;

describe('Türkçe', () => {
  it('sends nothing until it is tapped, says what is sent, then turns the text in its place', async () => {
    const user = userEvent.setup();
    let go = () => {};
    const gate = new Promise<void>((r) => (go = r));
    serve(async (req, opts) => (await gate, answer(req, opts)));
    await open();
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(asked).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    const note = await screen.findByTestId('analysis-note');
    expect(note).toHaveTextContent('Türkçesi hazırlanıyor. Bunun için metin yapay zekâ servisine gönderilir.');
    expect(within(note).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '0 / 4 cümle');
    // Until a sentence arrives its English holds the place.
    expect(paragraphs()[2]).toBe('They talked.');
    act(() => go());
    await waitFor(() =>
      expect(paragraphs()).toEqual(['Tekne', 'Bir sabah küçük bir tekne göründü. Onu taşıdı.', 'Konuştular.']),
    );
    await waitFor(() => expect(screen.queryByTestId('analysis-note')).toBeNull());
    expect(asked).toHaveLength(1);
    // The title turns with the text.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tekne');
    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    expect(paragraphs()[2]).toBe('They talked.');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('The boat');
  });

  it.each([
    ['daily_limit', 'limit', 'Bugünkü yapay zekâ sınırına ulaştın. Yarın devam edebilirsin.', null],
    ['unauthorized', 'signin', 'Türkçesi için Google ile giriş yap.', /Google/],
    ['internal', 'error', 'Türkçesi hazırlanamadı.', 'Tekrar dene'],
  ] as const)('%s: says so, with the way on', async (code, state, words, action) => {
    const user = userEvent.setup();
    serve(async () => {
      throw Object.assign(new Error(code), { code });
    });
    await open();
    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    const note = await screen.findByTestId('analysis-note');
    await waitFor(() => expect(note).toHaveAttribute('data-state', state));
    expect(note).toHaveTextContent(words);
    if (action === null) expect(within(note).queryByRole('button')).toBeNull();
    else expect(within(note).getByRole('button', { name: action })).toBeInTheDocument();
  });

  it('a text the app wrote: an interrupted analysis goes on at opening, once and without a tap', async () => {
    const id = await saveText({ kind: 'story', title: 'The boat', body: BODY });
    serve(async () => {
      throw Object.assign(new Error('down'), { code: 'ai_failed' });
    });
    const first = renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
    await waitFor(() => expect(asked).toHaveLength(1));
    await act(async () => void (await new Promise((r) => setTimeout(r, 80))));
    expect(asked).toHaveLength(1); // a failure is not repeated while it is open
    expect(screen.queryByTestId('analysis-note')).toBeNull();
    first.unmount();

    serve(answer);
    asked.length = 0;
    renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
    await waitFor(async () => expect((await analysedSentences(id)).size).toBe(4));
    expect(asked).toHaveLength(1);
  });

  it('offline: says so; again once online', async () => {
    const user = userEvent.setup();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await open();
    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    await waitFor(() => expect(screen.getByTestId('analysis-note')).toHaveAttribute('data-state', 'offline'));
    expect(asked).toEqual([]);
    online.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    await waitFor(() => expect(paragraphs()[2]).toBe('Konuştular.'));
  });
});

describe('Renkler', () => {
  it('explains the colours once, colours both languages, rests the marks and is remembered', async () => {
    const user = userEvent.setup();
    const { view } = await open();
    await waitFor(() => expect(word('talked')).toHaveAttribute('data-mark', 'new'));
    await user.click(screen.getByRole('button', { name: 'Renkler' }));
    const legend = await screen.findByRole('dialog', { name: 'Cümle renkleri' });
    expect(within(legend).getAllByRole('listitem')).toHaveLength(5);
    await user.click(within(legend).getByRole('button', { name: 'Tamam' }));
    await waitFor(() => expect(text().querySelectorAll('[data-role="v"]')).toHaveLength(3));
    expect(word('talked')).not.toHaveAttribute('data-mark');
    expect(word('talked').closest('[data-role]')).toHaveTextContent('talked, Yüklem');
    // The words are still there to tap, by keyboard too.
    word('talked').focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'talked' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    expect(within(text()).getByText('göründü')).toHaveAttribute('data-role', 'v');
    view.unmount();

    // The next text opens coloured, but the user's text is not sent by itself.
    asked.length = 0;
    await saveText({ kind: 'paste', title: 'Other', body: 'They talked.' }).then((id) =>
      renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` }),
    );
    const note = await screen.findByTestId('analysis-note');
    expect(screen.getByRole('button', { name: 'Renkler' })).toHaveAttribute('aria-pressed', 'true');
    expect(note).toHaveAttribute('data-state', 'invite');
    expect(note).toHaveTextContent('Bunun için metin yapay zekâ servisine gönderilir.');
    expect(asked).toEqual([]);
    await waitFor(() => expect(word('talked')).toHaveAttribute('data-mark', 'new'));
    await user.click(within(note).getByRole('button', { name: 'Türkçesini hazırla' }));
    await waitFor(() => expect(text().querySelector('[data-role="v"]')).toHaveTextContent('talked, Yüklem'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Kelime | Cümle', () => {
  it('with "Renkler" on, the open sentence says once that its Turkish is not there', async () => {
    const user = userEvent.setup();
    const { view } = await open();
    await user.click(screen.getByRole('button', { name: 'Renkler' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tamam' }));
    // Behind the open legend nobody can tap a word: wait until it has gone.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // The colours replace the words: a word looked up before they came is not on the page any more
    // (a finger cannot press such a word; one pressed while they come: "on a slow phone" below).
    await waitFor(() => expect(text().querySelector('[data-role="s"]')).not.toBeNull());
    await user.click(word('boat'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('radio', { name: 'Cümle' }));
    await screen.findByTestId('sentence-tr');
    view.unmount();
    // Another text of the user's: nothing asked for yet.
    const id = await saveText({ kind: 'paste', title: 'Other', body: 'They talked.' });
    renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
    expect(await screen.findByTestId('analysis-note')).toHaveAttribute('data-state', 'invite');
    await user.click(word('talked'));
    const sheet = await screen.findByRole('dialog', { name: 'Cümle' });
    expect(within(sheet).getByTestId('analysis-note')).toBeInTheDocument();
    expect(screen.getAllByTestId('analysis-note')).toHaveLength(1);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByTestId('analysis-note')).toHaveLength(1);
  });

  describe('on a slow phone', () => {
    /** The clock runs on while the page is busy: what follows a press may come seconds later. */
    const late = () => {
      const now = Date.now() + 5000;
      vi.spyOn(Date, 'now').mockReturnValue(now);
    };
    const sheetNamed = (name: string) => screen.queryByRole('dialog', { name });

    it('focus that no user moved (the closing legend gives it back) does not close the word sheet', async () => {
      const user = userEvent.setup();
      await open();
      await user.click(word('boat'));
      await screen.findByRole('dialog', { name: 'boat' });
      late();
      act(() => screen.getByRole('button', { name: 'Renkler' }).focus());
      await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
      expect(sheetNamed('boat')).toBeInTheDocument();
      // The user's own ways out still close it: Escape, a tap elsewhere, Tab on in the page.
      await user.keyboard('{Escape}');
      await waitFor(() => expect(sheetNamed('boat')).toBeNull());
      await user.click(word('boat'));
      await screen.findByRole('dialog', { name: 'boat' });
      await user.click(screen.getByRole('heading', { level: 1 }));
      await waitFor(() => expect(sheetNamed('boat')).toBeNull());
      await user.click(word('boat'));
      await screen.findByRole('dialog', { name: 'boat' });
      act(() => screen.getByRole('button', { name: 'Renkler' }).focus());
      await user.tab();
      await waitFor(() => expect(sheetNamed('boat')).toBeNull());
    });

    it('a long press-to-click on the next word moves the sheet, on the same word closes it', async () => {
      const user = userEvent.setup();
      await open();
      await user.click(word('boat'));
      await screen.findByRole('dialog', { name: 'boat' });
      const slowTap = (el: HTMLElement) => {
        fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true });
        late();
        fireEvent.pointerUp(el, { pointerType: 'touch', isPrimary: true });
        fireEvent.click(el, { detail: 1 });
      };
      slowTap(word('talked'));
      await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
      expect(sheetNamed('talked')).toBeInTheDocument();
      slowTap(word('talked'));
      await waitFor(() => expect(sheetNamed('talked')).toBeNull());
    });

    /** "Renkler" is on and the colours are on their way; `go` lets them arrive. */
    const waitingForColours = async () => {
      const user = userEvent.setup();
      let go = () => {};
      const gate = new Promise<void>((r) => (go = r));
      serve(async (req, opts) => (await gate, answer(req, opts)));
      const { id } = await open();
      await user.click(screen.getByRole('button', { name: 'Renkler' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tamam' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      const ask = within(screen.getByTestId('analysis-note')).queryByRole('button');
      if (ask) await user.click(ask);
      const arrive = async () => {
        go();
        await waitFor(async () => expect((await analysedSentences(id)).size).toBeGreaterThan(0));
        await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
      };
      return { arrive };
    };
    const inColour = () => text().querySelector('[data-role="s"]') !== null;

    it('colours that arrive between press and click wait: the pressed word opens', async () => {
      const { arrive } = await waitingForColours();
      const pressed = word('boat');
      fireEvent.pointerDown(pressed, { isPrimary: true });
      await arrive();
      expect(pressed.isConnected).toBe(true);
      expect(inColour()).toBe(false);
      // The line above the text stays too, or the text would slide from under the finger.
      expect(screen.getByTestId('analysis-note')).toHaveAttribute('data-state', 'busy');
      fireEvent.pointerUp(pressed, { isPrimary: true });
      fireEvent.click(pressed, { detail: 1 });
      expect(await screen.findByRole('dialog', { name: 'boat' })).toBeInTheDocument();
      await waitFor(() => expect(inColour()).toBe(true));
    });

    it('a press that becomes a scroll lets the colours in at once and opens nothing', async () => {
      const { arrive } = await waitingForColours();
      fireEvent.pointerDown(word('boat'), { isPrimary: true });
      await arrive();
      expect(inColour()).toBe(false);
      fireEvent.pointerCancel(word('boat'), { isPrimary: true });
      await waitFor(() => expect(inColour()).toBe(true));
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('asks for the sentence on the tap, keeps the view from word to word and marks the sentence', async () => {
    const user = userEvent.setup();
    const { view } = await open();
    await user.click(word('boat'));
    let sheet = await screen.findByRole('dialog', { name: 'boat' });
    expect(within(sheet).getByRole('radio', { name: 'Kelime' })).toBeChecked();
    expect(asked).toEqual([]);
    await user.click(within(sheet).getByRole('radio', { name: 'Cümle' }));
    sheet = await screen.findByRole('dialog', { name: 'Cümle' });
    expect(await within(sheet).findByTestId('sentence-tr')).toHaveTextContent('Bir sabah');
    expect(document.getElementById('reader-s-1')).toHaveClass('bg-field');
    await user.click(within(sheet).getAllByRole('button', { name: /^göründü/ })[0]!);
    expect(within(sheet).getByTestId('sentence-say')).toHaveTextContent('Yüklem: Ne yaptı, ne oldu?');

    await user.click(word('talked'));
    await waitFor(() => expect(screen.getByTestId('sentence-tr')).toHaveTextContent('Konuştular'));
    expect(screen.getByTestId('sentence-say')).toHaveTextContent('Bir parçaya dokun');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    view.unmount();

    // Remembered; another own text is still sent only after a tap.
    asked.length = 0;
    const id = await saveText({ kind: 'paste', title: 'Other', body: 'They talked.' });
    renderRoute(<ReaderPage />, { path: '/oku/:textId', url: `/oku/${id}` });
    await screen.findByTestId('reader-coverage');
    await user.click(word('talked'));
    sheet = await screen.findByRole('dialog', { name: 'Cümle' });
    expect(within(sheet).getByTestId('analysis-note')).toHaveAttribute('data-state', 'invite');
    expect(asked).toEqual([]);
    await user.click(within(sheet).getByRole('button', { name: 'Türkçesini hazırla' }));
    expect(await within(sheet).findByTestId('sentence-tr')).toHaveTextContent('Konuştular');
  });
});
