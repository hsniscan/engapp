import { beforeEach, describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { resetDb } from '@/test/db';
import { addNoteWithSenses } from './actions';
import { db } from './db';
import { retirePictureCards } from './pictureCards';
import { getStudyQueue } from './queries';
import { ensureSettings, getSettings } from './settings';

const T = Date.UTC(2026, 11, 21, 9);

/** A word with a due, unlocked picture card, as an older version left it. */
async function withPictureCard() {
  const { note } = await addNoteWithSenses({ term: 'apple', senses: [{ meaning_tr: 'elma' }] }, T);
  const sense = (await db.senses.where('note_id').equals(note.id).toArray())[0]!;
  const card = makeCard({ id: 'pic-1', note_id: note.id, sense_id: sense.id, card_type: 'image', unlocked: true, due: T });
  await db.cards.put(card);
  return card;
}

describe('retirePictureCards (decision 0091)', () => {
  beforeEach(async () => {
    await resetDb();
    await ensureSettings();
  });

  it('removes the live picture cards, keeps the other cards, and queues both changes for sync', async () => {
    await withPictureCard();
    const others = await db.cards.filter((c) => c.card_type !== 'image').count();
    await db.outbox.clear();

    expect(await retirePictureCards(T + 1000)).toBe(1);
    expect((await db.cards.get('pic-1'))!.deleted_at).not.toBeNull();
    expect(await db.cards.filter((c) => c.card_type !== 'image' && c.deleted_at === null).count()).toBe(others);
    // An older app version on another device reads this as "off" and makes no new ones.
    expect((await getSettings()).image_cards).toBe(false);
    const tables = (await db.outbox.toArray()).map((o) => o.table);
    expect(tables).toEqual(expect.arrayContaining(['cards', 'settings']));
  });

  it('writes nothing when there is none', async () => {
    await addNoteWithSenses({ term: 'pear', senses: [{ meaning_tr: 'armut' }] }, T);
    await db.outbox.clear();
    expect(await retirePictureCards(T)).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect((await getSettings()).image_cards).toBeUndefined();
  });

  it('the study queue never holds one, even before it is removed', async () => {
    await withPictureCard();
    for (const studyMode of [undefined, 'production'] as const) {
      const q = await getStudyQueue(studyMode ? { studyMode } : {}, T);
      expect(q.items.map((i) => i.card_id)).not.toContain('pic-1');
    }
  });
});
