// Picture cards ("Görselden hatırlama", card_type 'image') are gone (decision 0091). Rows made by
// older versions still sync in and sit in backups, so the type stays readable; this removes the
// live ones the way the old "off" switch did: a tombstone per card, the answers untouched.
import type { Millis } from '../domain/types';
import { db } from './db';
import { getSettings, updateSettings } from './settings';
import { writeTx } from './writer';

/**
 * Tombstones every live picture card and returns how many. Runs at start-up and after a sync
 * (features/auth/startConnected.ts). Also stores settings.image_cards = false, which stops a
 * device that still runs an older version from making the cards again.
 */
export async function retirePictureCards(now: Millis = Date.now()): Promise<number> {
  const live = () =>
    db.cards
      .where('card_type')
      .equals('image')
      .filter((c) => c.deleted_at === null);
  if ((await live().count()) === 0) return 0;
  if ((await getSettings(now)).image_cards !== false) await updateSettings({ image_cards: false }, now);
  return writeTx([db.cards], now, async (w) => {
    const cards = await live().toArray();
    for (const c of cards) await w.put('cards', { ...c, deleted_at: w.now });
    return cards.length;
  });
}
