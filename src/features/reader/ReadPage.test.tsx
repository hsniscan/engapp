// Oku (ADR 0092): the text left unfinished as the one large card, then Metinlerim and the library.
import { act, configure, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureSettings, saveText, setTextFinished } from '@/data';
import { setGradedRemoteForTests } from '@/data/library';
import { setAuthStateForTesting } from '@/features/auth/session';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ReadPage } from './ReadPage';

configure({ asyncUtilTimeout: 5000 });

const BODY = 'Every morning I walk my dog in the park. It is quiet there. Then I go home.';

beforeEach(async () => {
  await resetDb();
  setGradedRemoteForTests(null);
  setAuthStateForTesting({ status: 'guest', user: null });
  await ensureSettings();
});

const open = () => renderRoute(<ReadPage />, { path: '/oku' });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 100))));

describe('Oku', () => {
  it('nothing read yet: the page, the way to Profil and an invitation, no "continue" card', async () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: 'Oku' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profil' })).toHaveAttribute('href', '/profile');
    expect(await screen.findByText('Henüz metnin yok')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Metin ekle' }).length).toBeGreaterThan(0);
    await settle();
    expect(screen.queryByTestId('read-continue')).toBeNull();
    // Too few words for a story: no empty card either.
    expect(screen.queryByTestId('today-story')).toBeNull();
  });

  it('a text opened but not started: its first words, "Okumaya başla", no progress bar', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: `A walk\n\n${BODY}` });
    open();
    const card = await screen.findByRole('region', { name: 'A walk' });
    expect(card).toBe(screen.getByTestId('read-continue'));
    expect(card).toHaveTextContent(/\d+ kelime, henüz başlamadın/);
    // The opening of the text, without its title a second time.
    expect(within(card).getByText(BODY)).toHaveAttribute('lang', 'en');
    expect(within(card).queryByRole('progressbar')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Okumaya başla' })).toHaveAttribute('href', `/oku/${id}`);
  });

  it('a text half read: how far, and "Kaldığın yerden oku"', async () => {
    const id = await saveText({ kind: 'paste', title: 'A walk', body: BODY });
    await db.texts.update(id, { progress_offset: BODY.indexOf('It is'), read_ms: 20_000 });
    open();
    const card = await screen.findByTestId('read-continue');
    expect(card).toHaveTextContent(/%\d+ okundu/);
    // How far, once and in words: more than nothing, less than all of it.
    const pct = Number(/%(\d+) okundu/.exec(card.textContent ?? '')![1]);
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThan(100);
    expect(within(card).queryByRole('progressbar')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Kaldığın yerden oku' })).toHaveAttribute(
      'href',
      `/oku/${id}`,
    );
  });

  it('only the newest unfinished text is the large card; a finished one never is', async () => {
    const old = await saveText({ kind: 'paste', title: 'Old one', body: BODY }, 1000);
    const newer = await saveText({ kind: 'paste', title: 'Newer one', body: BODY }, 2000);
    open();
    const card = await screen.findByTestId('read-continue');
    expect(within(card).getByRole('heading', { name: 'Newer one' })).toBeInTheDocument();
    // Every text stays in Metinlerim.
    const mine = await screen.findByTestId('my-texts');
    expect(within(mine).getAllByRole('listitem')).toHaveLength(2);

    await setTextFinished(newer, true);
    expect(await screen.findByRole('heading', { name: 'Old one' })).toBeInTheDocument();
    await setTextFinished(old, true);
    await waitFor(() => expect(screen.queryByTestId('read-continue')).toBeNull());
    expect(within(screen.getByTestId('my-texts')).getAllByText(/Bitti/)).toHaveLength(2);
  });
});
