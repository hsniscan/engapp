// "Bildiğim kelimeler" and "Kaynaklar" are opened from more than one screen. Their back link
// names the screen it really goes to: the link that opens them says where it is (router state),
// and an address opened on its own goes to the settings page they belong to.
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

const PLACES = {
  profile: { to: '/profile', key: 'pageTitle.profile' },
  progress: { to: '/progress', key: 'pageTitle.progress' },
  bank: { to: '/decks?tab=bank', key: 'deckHub.tabBank' },
  level: { to: '/settings/seviye', key: 'settings.pages.seviye.title' },
  about: { to: '/settings/hakkinda', key: 'settings.pages.hakkinda.title' },
} as const;

type Place = keyof typeof PLACES;

/** Router state for a link: `<Link state={cameFrom('profile')}>`. */
export const cameFrom = (place: Place) => ({ cameFrom: place });

/** The back link of a page opened from several places. */
export function useBackTo(fallback: Place): { to: string; label: string } {
  const { t } = useTranslation();
  const state = useLocation().state as { cameFrom?: unknown } | null;
  const from = state?.cameFrom;
  const place =
    typeof from === 'string' && Object.hasOwn(PLACES, from) ? (from as Place) : fallback;
  const { to, key } = PLACES[place];
  return { to, label: t(key) };
}
