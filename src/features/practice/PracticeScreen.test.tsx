// The practice round takes taps as the study session does (domain/tapGuard.ts): the second tap
// of a double tap neither answers nor opens the next card. Keys are deliberate, never held back.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { addNoteWithSenses, answerCard, db, ensureSettings, getStudyQueue } from '@/data';
import { manualClock } from '@/test/clock';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { PracticeScreen } from './PracticeScreen';

const clock = manualClock();
const show = () => screen.getByRole('button', { name: 'Cevabı göster' });
const know = () => screen.getByRole('button', { name: 'Bildim' });
const flipped = () => document.querySelector('[data-flipped="true"]') !== null;
const logs = () => db.practice_logs.count();
const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));

beforeEach(async () => {
  await resetDb();
  const t = Date.now() - 2 * 86_400_000;
  await ensureSettings(t);
  for (const term of ['bank', 'light', 'tide'])
    await addNoteWithSenses({ term, senses: [{ meaning_tr: `${term} anlamı` }] }, t);
  for (const { card_id } of (await getStudyQueue({ studyMode: 'word' }, t)).items)
    await answerCard({ card_id, rating: 4, duration_ms: 1000 }, t);
  renderRoute(<PracticeScreen />, { path: '/practice', url: '/practice?source=recent&size=10' });
  await waitFor(() => expect(show()).toBeEnabled());
  await waitFor(() => expect(document.querySelector('[data-flipped]')).not.toBeNull());
});

it('a double tap on "Cevabı göster" does not answer, one on "Bildim" does not open the next card', async () => {
  clock.settle();
  fireEvent.click(show());
  expect(flipped()).toBe(true);
  clock.skip(200);
  fireEvent.click(know());
  expect(flipped()).toBe(true);
  expect(await logs()).toBe(0);
  clock.settle();
  fireEvent.click(know());
  await waitFor(() => expect(flipped()).toBe(false));
  await waitFor(async () => expect(await logs()).toBe(1));
  clock.skip(200);
  fireEvent.click(show());
  expect(flipped()).toBe(false);
  clock.settle();
  fireEvent.click(show());
  expect(flipped()).toBe(true);
});

it.each(['1', '2'])('after the key %s the focus is on the new card, and Space goes on at once', async (key) => {
  await press(' ');
  await press(key);
  await waitFor(() => expect(flipped()).toBe(false));
  await waitFor(() => expect(show()).toHaveFocus());
  await act(() => void fireEvent.keyDown(show(), { key: ' ' }));
  expect(flipped()).toBe(true);
});

it('the keys answer at once', async () => {
  await press(' ');
  expect(flipped()).toBe(true);
  await press('2');
  await waitFor(async () => expect(await logs()).toBe(1));
  await waitFor(() => expect(flipped()).toBe(false));
});
