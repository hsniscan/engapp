import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNoteWithSenses, answerCard, ensureSettings, getStudyQueue } from '@/data';
import { Rating } from '@/domain/types';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { MoreStudyPage } from './MoreStudyPage';

beforeEach(async () => {
  await resetDb();
  await ensureSettings(Date.now() - 3 * 86_400_000);
});

describe('"Biraz daha çalış"', () => {
  it('with nothing to offer: one line and one button, no empty sections', async () => {
    renderRoute(<MoreStudyPage />, { path: '/study/more' });
    const fresh = await screen.findByRole('region', { name: 'Yeni kelimeler' });
    expect(fresh).toHaveTextContent('Bekleyen yeni kelime yok.');
    expect(within(fresh).getByRole('link', { name: 'Kelime ekle' })).toHaveAttribute('href', '/add');
    expect(screen.getAllByRole('region')).toHaveLength(1);
    // Cümle yapısı needs no words of one's own: the only row, and it is there always.
    const others = within(screen.getByRole('list', { name: 'Başka türlü çalış' })).getAllByRole('link');
    expect(others.map((x) => x.getAttribute('href'))).toEqual(['/study/cumle']);
  });

  it('"Kaç kelime?" is for the practice round and for listening', async () => {
    const user = userEvent.setup();
    await addNoteWithSenses({ term: 'bank', senses: [{ meaning_tr: 'banka' }] });
    const [item] = (await getStudyQueue({ studyMode: 'word' })).items;
    await answerCard({ card_id: item!.card_id, rating: Rating.Again, duration_ms: 3000 });
    renderRoute(<MoreStudyPage />, { path: '/study/more' });
    const practice = await screen.findByRole('region', { name: 'Pratik turu' });
    const listen = screen.getByTestId('more-hands-free');
    expect(listen).toHaveAttribute('href', expect.stringMatching(/mode=audio.*size=10/));
    await user.click(within(practice).getByRole('radio', { name: '20 kelime' }));
    await waitFor(() =>
      expect(listen).toHaveAttribute('href', expect.stringMatching(/mode=audio.*size=20/)),
    );
    expect(within(practice).getByRole('button', { name: 'Pratiğe başla' })).toBeInTheDocument();
  });
});
