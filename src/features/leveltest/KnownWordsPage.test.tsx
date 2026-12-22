// The back link names the screen it goes to, and that is the screen the page was opened from.
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/data';
import { cameFrom } from '@/features/settings/cameFrom';
import { renderRoute } from '@/test/ui';
import { KnownWordsPage } from './KnownWordsPage';

const PATH = '/settings/bilinen-kelimeler';

afterEach(async () => {
  await db.known_terms.clear();
});

describe('Bildiğim kelimeler: the way back', () => {
  it('opened on its own: the Seviye settings', async () => {
    renderRoute(<KnownWordsPage />, { path: PATH });
    expect(await screen.findByRole('link', { name: 'Seviye' })).toHaveAttribute(
      'href',
      '/settings/seviye',
    );
  });

  it('opened from Profil: Profil; an unknown origin is ignored', async () => {
    const { router } = renderRoute(<KnownWordsPage />, { path: PATH });
    await act(() => router.navigate(PATH, { state: cameFrom('profile') }));
    expect(await screen.findByRole('link', { name: 'Profil' })).toHaveAttribute('href', '/profile');
    await act(() => router.navigate(PATH, { state: { cameFrom: 'toString' } }));
    expect(await screen.findByRole('link', { name: 'Seviye' })).toBeInTheDocument();
  });
});
