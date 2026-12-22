import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, db, ensureSettings, markKnown } from '@/data';
import { setAuthStateForTesting } from '@/features/auth/session';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { ProfilePage } from './ProfilePage';

beforeEach(async () => {
  await resetDb();
  await ensureSettings();
  setAuthStateForTesting({ status: 'guest', user: null });
});

describe('profile page', { timeout: 20_000 }, () => {
  it('shows the account, level, interests and the way to settings', async () => {
    setAuthStateForTesting({
      status: 'signed_in',
      user: { id: 'u1', email: 'h@example.com', name: 'Hasan', avatarUrl: null },
    });
    await db.settings.update('settings', {
      interests: ['travel', 'technology'],
      level: 'B1',
      level_source: 'manual',
      level_updated_at: Date.UTC(2026, 9, 1),
    });
    renderRoute(<ProfilePage />, { path: '/profile' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Hasan' })).toBeInTheDocument();
    expect(screen.getByText('Google hesabıyla giriş yapıldı')).toBeInTheDocument();
    // One way into Ayarlar: the row in the list (no settings icon in the header).
    const settings = screen.getAllByRole('link', { name: /^Ayarlar/ });
    expect(settings).toHaveLength(1);
    expect(settings[0]).toHaveAttribute('href', '/settings');
    expect(await screen.findByTestId('profile-level')).toHaveTextContent('B1');
    expect(screen.queryByText(/kelime hazinen/)).toBeNull();
    expect(screen.getByRole('link', { name: /^Seviyen/ })).toHaveAttribute('href', '/settings/seviye');
    const interests = screen.getByRole('link', { name: /^İlgi alanların/ });
    expect(interests).toHaveTextContent(/^İlgi alanlarınSeyahat, Teknoloji$/);
    expect(interests).toHaveAttribute('href', '/settings/ilgi-alanlari');
  });

  it('shows learned and known words in the rows; all words are the Kelimeler place', async () => {
    await addNoteWithSenses({ term: 'tide', senses: [{ meaning_tr: 'gelgit' }] });
    await markKnown('give up', 'manual');
    renderRoute(<ProfilePage />, { path: '/profile' });
    const progress = await screen.findByRole('link', { name: /^İlerleme/ });
    expect(progress).toHaveAttribute('href', '/progress');
    await waitFor(() => expect(progress).toHaveTextContent(/^İlerleme0 kelime öğrendin$/), {
      timeout: 8000,
    });
    expect(screen.queryByRole('link', { name: /Tüm kelimelerim/ })).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Kısayollar' });
    const known = within(nav).getByRole('link', { name: /Bildiğim kelimeler/ });
    expect(known).toHaveAttribute('href', '/settings/bilinen-kelimeler');
    await waitFor(() => expect(known).toHaveTextContent(/^Bildiğim kelimeler1$/));
    expect(screen.getByRole('heading', { level: 1, name: 'Misafir' })).toBeInTheDocument();
  });

  it('an unmeasured user sees "Ölçülmedi" and the way to the test, never a default B1', async () => {
    renderRoute(<ProfilePage />, { path: '/profile' });
    const level = await screen.findByTestId('profile-level');
    expect(level).toHaveTextContent('Ölçülmedi');
    expect(level).not.toHaveTextContent('B1');
    expect(screen.getByRole('link', { name: /^Seviyen5 dakikalık testle öğren/ })).toHaveAttribute(
      'href',
      '/level-test',
    );
    // The word-count estimate was removed: no "Tahmini kelime hazinen" anywhere.
    expect(screen.queryByText(/kelime hazinen/)).toBeNull();
  });

  it('after an unreliable test the level stays unmeasured, with its own hint (B4)', async () => {
    await db.level_tests.add({
      id: 't1',
      user_id: null,
      taken_at: Date.UTC(2026, 9, 1),
      result_level: 'C2',
      vocab_estimate: 9000,
      reliable: false,
      false_alarm_rate: 0.6,
      ratios: { A1: 1, A2: 1, B1: 1, B2: 1, C1: 1, C2: 1 },
      items: [],
      bank_version: 'v1',
      applied: false,
      duration_ms: 60_000,
      device_id: 'd1',
      hlc: '0',
    } as never);
    renderRoute(<ProfilePage />, { path: '/profile' });
    const level = await screen.findByTestId('profile-level');
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /Son test güvenilir sonuç vermedi; yeniden çöz/ }),
      ).toHaveAttribute('href', '/level-test'),
    );
    expect(level).toHaveTextContent('Ölçülmedi');
    expect(level).not.toHaveTextContent('B1');
    // Said once, not "Seviye, Seviye" for a screen reader (B11).
    expect(screen.getAllByText(/seviye/i)).toHaveLength(1);
  });

  it('stats and goals live on İlerleme: no streak or goals card here, ?edit=goals forwards', async () => {
    const { router } = renderRoute(<ProfilePage />, {
      path: '/profile',
      url: '/profile?edit=goals',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/progress'));
    expect(router.state.location.search).toBe('?edit=goals');
  });
});
