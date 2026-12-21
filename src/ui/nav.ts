import type { IconName } from './icon-paths';

/** A tab of the bottom bar / side rail: a link to a section of the app. */
export interface NavLinkItem {
  kind: 'link';
  to: string;
  /** i18n key under nav.* */
  labelKey: 'nav.home' | 'nav.decks' | 'nav.read' | 'nav.profile';
  icon: IconName;
  end?: boolean;
  /** Other path prefixes that belong to this tab (e.g. /library under "Kelimeler"). */
  also?: string[];
}

/** The (+) beside the tabs: opens the Add sheet, never navigates. */
export interface NavActionItem {
  kind: 'add';
  labelKey: 'nav.add';
  icon: IconName;
}

export type NavItem = NavLinkItem | NavActionItem;

/** True when `pathname` is one of the item's extra sections (`also`), or below one. */
export function navAlsoActive(item: NavLinkItem, pathname: string): boolean {
  return (item.also ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The tab that owns `pathname`: its own path (exactly, for `end`), below it, or an `also` section. */
export function isNavActive(item: NavLinkItem, pathname: string): boolean {
  const own = item.end
    ? pathname === item.to
    : pathname === item.to || pathname.startsWith(`${item.to}/`);
  return own || navAlsoActive(item, pathname);
}

/**
 * Three places and the (+) (ADR 0092): Bugün · Kelimeler · Oku · (+). Kelimeler holds the
 * user's own words and decks, the ready-made decks and the word bank; Oku is every text.
 * Profil (with İlerleme and Ayarlar) is a button at the top of those three (ProfileButton) and
 * an entry of the side rail. /add belongs to no tab: it is the (+) sheet's own flow.
 */
export const navItems: NavItem[] = [
  { kind: 'link', to: '/', labelKey: 'nav.home', icon: 'home', end: true },
  { kind: 'link', to: '/decks', labelKey: 'nav.decks', icon: 'cards', also: ['/library'] },
  { kind: 'link', to: '/oku', labelKey: 'nav.read', icon: 'book', also: ['/kitaplik'] },
  { kind: 'add', labelKey: 'nav.add', icon: 'plus' },
];

/** Profil: the header button on phones, the last entry of the side rail. */
export const profileItem: NavLinkItem = {
  kind: 'link',
  to: '/profile',
  labelKey: 'nav.profile',
  icon: 'user',
  also: ['/settings', '/progress'],
};
