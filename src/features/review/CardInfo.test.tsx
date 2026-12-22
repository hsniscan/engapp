import { screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { addNoteWithSenses, db, getCardView, setLevelOverride } from '@/data';
import { resetDb } from '@/test/db';
import { renderRoute } from '@/test/ui';
import { CardInfoDialog } from './CardInfo';

beforeEach(resetDb);

it('the level links to the page that credits its sources (ADR 0074)', async () => {
  const { note } = await addNoteWithSenses({ term: 'reluctant', senses: [{ meaning_tr: 'isteksiz' }] });
  await setLevelOverride(note.id, 'B2');
  const card = (await db.cards.where('note_id').equals(note.id).first())!;
  const view = (await getCardView(card.id))!;
  renderRoute(<CardInfoDialog view={view} revealed open onOpenChange={() => {}} />);
  expect(await screen.findByTestId('level-explanation')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Kaynaklar' })).toHaveAttribute('href', '/settings/kaynaklar');
});
