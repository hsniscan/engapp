// Picture cards ("Görselden hatırlama", card_type 'image') are gone (decision 0091). Rows made by
// older versions still sync in and sit in backups, so the type stays readable; this removes the
// live ones the way the old "off" switch did: a tombstone per card, the answers untouched.
import type { Millis } from '../domain/types';
import { db } from './db';
import { SETTINGS_ID } from './settings';
import { writeTx } from './writer';

/**
 * Tombstones every live picture card and returns how many. Also stores
 * settings.image_cards = false, which stops a device that still runs an older version from
 * making the cards again.
 *
 * That rewrites the whole settings row with a fresh stamp, and settings merge as one row: on a
 * device linked to an account, call this only right after a successful sync
 * (features/auth/startConnected.ts). Before it, a device that was closed for a week would push
 * its old settings over newer ones of another device. Everywhere else: retireGuestPictureCards.
 */
export function retirePictureCards(now: Millis = Date.now()): Promise<number> {
  return retire(now, false);
}

/**
 * The same for data that belongs to no account (start-up, after a restore); does nothing on a
 * linked device, signed in or not, where the next sync removes the cards. The study queue and
 * the practice rounds leave them out meanwhile. The owner is read in the write's own
 * transaction, so an account link running at the same time cannot slip in between.
 */
export function retireGuestPictureCards(now: Millis = Date.now()): Promise<number> {
  return retire(now, true);
}

async function retire(now: Millis, guestOnly: boolean): Promise<number> {
  const live = () =>
    db.cards
      .where('card_type')
      .equals('image')
      .filter((c) => c.deleted_at === null);
  if ((await live().count()) === 0) return 0;
  return writeTx([db.cards, db.settings], now, async (w) => {
    if (guestOnly && w.userId !== null) return 0;
    const cards = await live().toArray();
    if (cards.length === 0) return 0;
    // No row (dropped while an account is being linked): defaults written here would win over
    // the account's settings.
    const settings = await db.settings.get(SETTINGS_ID);
    if (settings && settings.image_cards !== false) await w.put('settings', { ...settings, image_cards: false });
    for (const c of cards) await w.put('cards', { ...c, deleted_at: w.now });
    return cards.length;
  });
}
