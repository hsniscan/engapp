import { beforeEach, describe, expect, it } from 'vitest';
import { CardState } from '../domain/types';
import { makeCard, makeLog } from '../test/factories';
import { resetDb } from '../test/db';
import { db } from './db';
import { getReminderFacts, medianSeconds } from './reminder';

const NOW = Date.UTC(2026, 9, 20, 7);
const D = 86_400_000;

describe('reminder facts from the device', () => {
  beforeEach(resetDb);

  it('counts studied, live, unsuspended, unlocked cards like the server', async () => {
    await db.cards.bulkAdd([
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW + 1000 }),
      makeCard({ note_id: 'n', state: CardState.Learning, due: NOW - 1000 }),
      makeCard({ note_id: 'n', state: CardState.New, due: NOW }),
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW, suspended: true }),
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW, deleted_at: NOW }),
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW, unlocked: false }),
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW + 40 * D }),
      // Picture cards of older versions (decision 0091), not yet removed on a linked device.
      makeCard({ note_id: 'n', state: CardState.Review, due: NOW, card_type: 'image' }),
    ]);
    const f = await getReminderFacts(NOW);
    expect(f.dueTimes).toEqual([NOW - 1000, NOW + 1000]);
  });

  it('a resting card counts at the end of its rest (ADR 0071)', async () => {
    await db.cards.bulkAdd([
      makeCard({ note_id: 'n', state: CardState.Relearning, due: NOW + 600_000, rest_until: NOW + 2 * D }),
      makeCard({ note_id: 'n', state: CardState.Relearning, due: NOW + 600_000, rest_until: NOW + 40 * D }),
    ]);
    const f = await getReminderFacts(NOW);
    expect(f.dueTimes).toEqual([NOW + 2 * D]);
  });

  it('takes the last answered review (not undo rows) and the median pace', async () => {
    await db.review_logs.bulkAdd([
      makeLog({ card_id: 'c', reviewed_at: NOW - 3000, duration_ms: 4000 }),
      makeLog({ card_id: 'c', reviewed_at: NOW - 2000, duration_ms: 8000 }),
      makeLog({ card_id: 'c', reviewed_at: NOW - 1000, duration_ms: 1, undo_of: 'x' }),
    ]);
    const f = await getReminderFacts(NOW);
    expect(f.lastReviewAt).toBe(NOW - 2000);
    expect(f.secPerCard).toBe(6);
  });

  it('median caps answers at 60 s and is null without history', () => {
    expect(medianSeconds([])).toBeNull();
    expect(
      medianSeconds([{ duration_ms: 120_000 }, { duration_ms: 2000 }, { duration_ms: 4000 }]),
    ).toBe(4);
  });
});
