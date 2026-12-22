import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addNoteWithSenses, analysedForSense, type CardView, db, ensureSettings, getCardView } from '@/data';
import { placeParts } from '@/domain/sentenceParts';
import type { CardType } from '@/domain/types';
import { resetDb } from '@/test/db';
import { StudyBack } from '@/test/studyCard';
import { renderRoute } from '@/test/ui';

vi.mock('@/data/sentenceParts', async (load) => ({
  ...(await load<typeof import('@/data/sentenceParts')>()),
  analysedForSense: vi.fn(),
}));

const T = Date.UTC(2026, 9, 21, 9);
const EN = 'I marked our anniversary on the calendar.';
const TR = 'Yıldönümümüzü takvime işaretledim.';
const parts = placeParts(EN, TR, [
  { role: 's', en: ['I'], tr: [] },
  { role: 'v', en: ['marked'], tr: ['işaretledim'] },
  { role: 'o', en: ['our anniversary'], tr: ['Yıldönümümüzü'] },
  { role: 'y', en: ['on the calendar'], tr: ['takvime'] },
])!;
const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
const analysed = vi.mocked(analysedForSense);

async function viewOf(type: CardType): Promise<CardView> {
  const card = (await db.cards.toArray()).find((c) => c.card_type === type)!;
  return (await getCardView(card.id, T))!;
}
const roles = (el: HTMLElement) => [...el.querySelectorAll('[data-role]')].map((x) => x.getAttribute('data-role'));

beforeEach(async () => {
  await resetDb();
  await ensureSettings(T);
  await addNoteWithSenses(
    {
      term: 'anniversary',
      senses: [{ meaning_tr: 'yıldönümü', source_sentence: EN, source_sentence_tr: TR, span: [13, 24] }],
    },
    T,
  );
  analysed.mockReset();
  analysed.mockResolvedValue({ en: EN, tr: TR, parts });
});

describe('"Cümle yapısı" on a study card', () => {
  it.each(['recognition', 'production', 'cloze'] as const)(
    '%s: off by default, colours both languages in place, and goes off again',
    async (type) => {
      renderRoute(<StudyBack view={await viewOf(type)} speech={speech} />);
      const back = await screen.findByTestId('study-back');
      const toggle = await within(back).findByRole('button', { name: 'Cümle yapısı' });
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(roles(back)).toEqual([]);
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
      expect(roles(back)).toEqual(['s', 'v', 'o', 'y', 'o', 'y', 'v']);
      fireEvent.click(toggle);
      expect(roles(back)).toEqual([]);
      expect(back).toHaveTextContent(EN);
      expect(back).toHaveTextContent(TR);
    },
  );

  it('a shared example sentence brings its own parts', async () => {
    const view = await viewOf('recognition');
    renderRoute(<StudyBack view={{ ...view, sentence: { ...view.sentence!, exampleId: 'e1', parts } }} speech={speech} />);
    const back = await screen.findByTestId('study-back');
    fireEvent.click(await within(back).findByRole('button', { name: 'Cümle yapısı' }));
    expect(roles(back)).toEqual(['s', 'v', 'o', 'y', 'o', 'y', 'v']);
    expect(analysed).not.toHaveBeenCalled();
  });

  it('nothing is offered without parts, or when the card shows another sentence', async () => {
    const view = await viewOf('recognition');
    for (const answer of [null, { en: EN, tr: TR, parts: null }, { en: 'Another one.', tr: TR, parts }, { en: EN, tr: 'Başka.', parts }]) {
      analysed.mockClear();
      analysed.mockResolvedValue(answer);
      renderRoute(<StudyBack view={view} speech={speech} />);
      await screen.findByTestId('study-back');
      await vi.waitFor(() => expect(analysed).toHaveBeenCalledWith(view.sense!.id));
      await new Promise((r) => setTimeout(r, 30));
      expect(screen.queryByTestId('card-structure')).toBeNull();
      cleanup();
    }
  });
});
