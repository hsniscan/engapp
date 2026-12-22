// "Temalara ayır" when the answer has no group in it (audit 2026-12-22 #16).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { getThemePreview, saveThemePreview } from '@/data';
import { db } from '@/data';
import { renderRoute } from '@/test/ui';
import { ThemesPage } from './ThemesPage';

afterEach(async () => {
  await db.theme_previews.clear();
});

describe('ThemesPage without groups', () => {
  it('a short title, one line and one way back, which drops the empty answer', async () => {
    await saveThemePreview({ created_at: 1, model: 'm', groups: [], sent: 12 });
    const { router } = renderRoute(<ThemesPage />, { path: '/decks/themes' });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Grup bulunamadı' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Birkaç kelime daha ekledikten sonra yeniden dene.')).toBeInTheDocument();
    // No dead "Kaydedilecek grup yok" button under it.
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Geri']);
    await userEvent.click(screen.getByRole('button', { name: 'Geri' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/decks'));
    await waitFor(async () => expect(await getThemePreview()).toBeNull());
  });
});
