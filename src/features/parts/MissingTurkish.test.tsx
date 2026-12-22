import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnalysisOutcome, fillCardTurkish, type FillProgress, missingCardTurkish } from '@/data';
import { setAuthStateForTesting } from '@/features/auth/session';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { MissingTurkishDialog, MissingTurkishNote } from './MissingTurkish';

vi.mock('@/data/sentenceParts', async (load) => ({
  ...(await load<typeof import('@/data/sentenceParts')>()),
  missingCardTurkish: vi.fn(),
  fillCardTurkish: vi.fn(),
}));

const missing = vi.mocked(missingCardTurkish);
const fill = vi.mocked(fillCardTurkish);
let run: { signal: AbortSignal; progress: (p: FillProgress) => void; end: (o: AnalysisOutcome) => void };

beforeEach(async () => {
  await resetDb();
  setAuthStateForTesting({ status: 'signed_in', user: { id: 'u', email: null, name: null, avatarUrl: null } });
  missing.mockResolvedValue({ missing: 1009, total: 2572, withoutParts: 1563 });
  fill.mockReset();
  fill.mockImplementation(
    (o) =>
      new Promise((end) => {
        run = { signal: o!.signal!, progress: o!.onProgress!, end };
      }),
  );
});

const end = (o: AnalysisOutcome) => act(async () => run.end(o));

describe('"Türkçe ve renkleri hazırla"', () => {
  // First: how the last run ended is kept for the app's life.
  it('the sheet: a guest gets the way to an account; nothing missing says so', async () => {
    setAuthStateForTesting({ status: 'guest', user: null });
    const { unmount } = renderRoute(<MissingTurkishDialog open onOpenChange={() => {}} />);
    expect(await screen.findByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/auth');
    // Both numbers, and what is sent.
    expect(screen.getByTestId('missing-tr-sheet')).toHaveTextContent(
      '1.009 cümlenin Türkçesi yok. 1.563 cümle renklendirilebilir.Kartlarındaki bu cümleler Türkçesi ve renkleri için yapay zekâ servisine gönderilir.',
    );
    unmount();
    missing.mockResolvedValue({ missing: 0, total: 3, withoutParts: 0 });
    renderRoute(<MissingTurkishDialog open onOpenChange={() => {}} />);
    expect(await screen.findByRole('dialog', { name: 'Bütün cümleler hazır' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Türkçe ve renkleri hazırla' })).toBeNull();
  });

  it('says how many and what is sent; one tap starts, it can be stopped and goes on later', async () => {
    renderRoute(<MissingTurkishNote />);
    expect(await screen.findByRole('heading', { name: '1.009 cümlenin Türkçesi yok' })).toBeVisible();
    expect(screen.getByText(/yapay zekâ servisine gönderilir/)).toBeVisible();
    expect(fill).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Türkçe ve renkleri hazırla' }));
    expect(fill).toHaveBeenCalledTimes(1);
    expect(fill.mock.calls[0]![0]).toMatchObject({ scope: 'all' });
    act(() => run.progress({ done: 40, total: 1009 }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '40 / 1.009 cümle');
    fireEvent.click(screen.getByRole('button', { name: 'Durdur' }));
    expect(run.signal.aborted).toBe(true);
    await end('partial');
    expect(screen.getByTestId('missing-tr-outcome')).toHaveTextContent('Durdurdun.');
    fireEvent.click(screen.getByRole('button', { name: 'Devam et' }));
    expect(fill).toHaveBeenCalledTimes(2);
    await end('limit');
    expect(screen.getByTestId('missing-tr-outcome')).toHaveTextContent(
      'Bugünkü sınır doldu. Yarın devam edebilirsin.',
    );
    // Nothing to tap that cannot work today.
    expect(screen.queryByRole('button', { name: 'Devam et' })).toBeNull();
  });

  it('only colours left: the title says so', async () => {
    missing.mockResolvedValue({ missing: 0, total: 2572, withoutParts: 2572 });
    renderRoute(<MissingTurkishNote />);
    expect(await screen.findByRole('heading', { name: '2.572 cümle renklendirilebilir' })).toBeVisible();
  });

  it('closed for good; not for a guest', async () => {
    const { unmount } = renderRoute(<MissingTurkishNote />);
    fireEvent.click(await screen.findByRole('button', { name: 'Kapat' }));
    await waitFor(() => expect(screen.queryByTestId('missing-tr-note')).toBeNull());
    unmount();
    missing.mockClear();
    renderRoute(<MissingTurkishNote />);
    await waitFor(() => expect(missing).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('missing-tr-note')).toBeNull();
  });
});
