// "Biraz daha çalış" reads several queues: Bugün asks for them only once the day's words are
// done (or only learning steps wait), never while there is something to study.
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { addNoteWithSenses, answerCard, ensureSettings, getMoreStudyOverview, getStudyQueue } from '@/data';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { HomeScreen } from './HomeScreen';

vi.mock('@/data', async (original) => {
  const real = await original<typeof import('@/data')>();
  return { ...real, getMoreStudyOverview: vi.fn(real.getMoreStudyOverview) };
});

beforeEach(async () => {
  await resetDb();
  await ensureSettings(Date.now() - 3 * 86_400_000);
  vi.mocked(getMoreStudyOverview).mockClear();
});

it.each([
  ['the day is done', 4],
  ['only a learning step waits', 3],
] as const)('no extra-study read while words are due; read once %s', async (_name, rating) => {
  await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
  renderRoute(<HomeScreen />);
  await screen.findByTestId('today-hero');
  // The secondary reads have started (the goal prompt is one of them).
  await screen.findByTestId('home-goals');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 100));
  });
  expect(getMoreStudyOverview).not.toHaveBeenCalled();
  const [item] = (await getStudyQueue({ studyMode: 'word' })).items;
  await answerCard({ card_id: item!.card_id, rating, duration_ms: 3000 });
  await waitFor(() => expect(getMoreStudyOverview).toHaveBeenCalled());
});
