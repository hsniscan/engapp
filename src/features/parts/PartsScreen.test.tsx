import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, studySentences } from '@/data';
import { setAuthStateForTesting } from '@/features/auth/session';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { PartsRoute } from './PartsScreen';
import { TEST_SENTENCES } from './testSentences';

vi.mock('@/data/sentenceParts', async (load) => ({
  ...(await load<typeof import('@/data/sentenceParts')>()),
  studySentences: vi.fn(),
}));

const clock = manualClock();
const sentences = vi.mocked(studySentences);

beforeEach(async () => {
  await resetDb();
  sentences.mockReset();
  sentences.mockResolvedValue(TEST_SENTENCES);
  setAuthStateForTesting({ status: 'guest', user: null });
});

const open = () => renderRoute(<PartsRoute />, { path: '/study/cumle' });
const word = (name: string) => within(screen.getByTestId('pick-sentence')).getByRole('button', { name });
/** A real tap: after the guard time, with a click count. */
const tap = (el: HTMLElement) => {
  clock.settle();
  fireEvent.click(el, { detail: 1 });
};
const question = () => screen.getByTestId('parts-question').textContent;
const coloured = () =>
  [...screen.getByTestId('pick-sentence').querySelectorAll('[data-role]')].map((x) => x.getAttribute('data-role'));

describe('"Cümle yapısı"', () => {
  it('asks part by part, colours what is found, then opens the Turkish', async () => {
    open();
    await screen.findByTestId('pick-sentence');
    expect(sentences).toHaveBeenCalledWith({ limit: 10, seed: expect.any(Number) as number });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 / 2 cümle');
    expect(coloured()).toEqual([]);
    expect(screen.queryByText(/kapıyı/)).toBeNull();
    expect(question()).toContain('Yüklem hangisi? Ne yaptı, ne oldu?');

    tap(word('opened'));
    expect(question()).toContain('Doğru, yüklem.');
    expect(question()).toContain('Özne hangisi?');
    tap(word('Thomas'));
    expect(question()).toContain('Nesne hangisi?');
    // Any word of the part is right, and the whole part takes the colour.
    tap(word('heavy'));
    expect(screen.getByTestId('pick-sentence').querySelector('[data-role="o"]')).toHaveTextContent(
      'the heavy door',
    );
    expect(question()).toContain('Zaman ve durum hangisi?');
    tap(word('quietly'));
    expect(screen.queryByTestId('pick-sentence')).toBeNull();
    expect(screen.getByTestId('sentence-tr')).toHaveTextContent('ağır kapıyı');
    expect(screen.getByRole('button', { name: 'Sonraki cümle' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hepsini göster' })).toBeNull();
  });

  it('a miss names what was tapped; the second miss shows the part', async () => {
    open();
    await screen.findByTestId('pick-sentence');
    tap(word('door'));
    expect(question()).toContain('Bu parça nesne. Bir daha dene.');
    expect(question()).toContain('Yüklem hangisi?');
    expect(coloured()).toEqual([]);
    tap(word('Thomas'));
    expect(question()).toContain('Yüklem renklendi.');
    expect(coloured()).toEqual(['v']);
    expect(question()).toContain('Özne hangisi?');
  });

  it('the second tap of a double tap is not an answer', async () => {
    open();
    await screen.findByTestId('pick-sentence');
    tap(word('opened'));
    fireEvent.click(word('opened'), { detail: 2 });
    expect(question()).toContain('Doğru, yüklem.');
    tap(word('opened'));
    expect(question()).toContain('Onu buldun.');
    clock.settle();
    fireEvent.click(screen.getByRole('button', { name: 'Hepsini göster' }), { detail: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Sonraki cümle' }), { detail: 1 });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  });

  it('keyboard: one tab stop, arrows between words, Enter chooses, focus goes on', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByTestId('pick-sentence');
    expect(
      within(screen.getByTestId('pick-sentence'))
        .getAllByRole('button')
        .filter((b) => b.tabIndex === 0),
    ).toHaveLength(1);
    act(() => word('Thomas').focus());
    await user.keyboard('{ArrowRight}{ArrowRight}{Enter}');
    expect(word('opened')).toHaveFocus();
    expect(question()).toContain('Doğru, yüklem.');
    await user.keyboard('{Home}{Enter}{End} {ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{Enter}');
    expect(screen.getByRole('button', { name: 'Sonraki cümle' })).toHaveFocus();
    clock.settle();
    await user.keyboard('{Enter}');
    expect(word('They')).toHaveFocus();
  });

  it('two clauses: one question, both parts take the colour', async () => {
    sentences.mockResolvedValue([TEST_SENTENCES[1]!]);
    open();
    await screen.findByTestId('pick-sentence');
    tap(word('left'));
    expect(question()).toContain('Doğru. Bu cümlede 2 yüklem var.');
    expect(coloured()).toEqual(['v', 'v']);
    tap(word('and'));
    tap(word('and'));
    tap(word('and'));
    // No miss: the question stays and the part is not shown.
    expect(question()).toContain('Bu kelime bir parçaya ait değil.');
    expect(question()).toContain('Özne hangisi?');
    expect(coloured()).toEqual(['v', 'v']);
  });

  it('the end: first tries, the hardest part, another round; nothing is stored', async () => {
    const { router } = open();
    await screen.findByTestId('pick-sentence');
    const logs = await db.review_logs.count();
    const practice = await db.practice_logs.count();
    for (const w of ['opened', 'Thomas', 'door', 'quietly']) tap(word(w));
    tap(screen.getByRole('button', { name: 'Sonraki cümle' }));
    for (const w of ['she', 'talked', 'she']) tap(word(w));
    tap(screen.getByRole('button', { name: 'Bitir' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(screen.getByTestId('summary-words')).toHaveTextContent(
      "2 cümlenin 1'ini ilk denemede buldun.",
    );
    expect(screen.getByTestId('summary-hardest')).toHaveTextContent('En çok yüklemde zorlandın.');
    expect(await db.review_logs.count()).toBe(logs);
    expect(await db.practice_logs.count()).toBe(practice);
    clock.settle();
    fireEvent.click(screen.getByRole('button', { name: 'Bir tur daha' }), { detail: 1 });
    expect(await screen.findByTestId('pick-sentence')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/study/cumle');
    expect(sentences).toHaveBeenCalledTimes(2);
  });

  it('no sentences: a guest is told about the account', async () => {
    sentences.mockResolvedValue([]);
    open();
    expect(await screen.findByText('Hazır cümle yok')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/auth');
  });

  it('no sentences, signed in: the way to Oku; offline: try again', async () => {
    setAuthStateForTesting({ status: 'signed_in', user: { id: 'u', email: null, name: null, avatarUrl: null } });
    sentences.mockResolvedValue([]);
    open();
    expect(await screen.findByRole('link', { name: "Oku'ya git" })).toHaveAttribute('href', '/oku');
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    sentences.mockResolvedValue(TEST_SENTENCES);
    online.mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByTestId('pick-sentence')).toBeInTheDocument();
  });
});
