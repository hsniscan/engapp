import { describe, expect, it } from 'vitest';
import { isNavActive, navAlsoActive, navItems, profileItem, type NavLinkItem } from './nav';

const places = navItems.filter((i): i is NavLinkItem => i.kind === 'link');
// Profil is not in the bar: the header button on phones, the last entry of the side rail.
const links = [...places, profileItem];
const tab = (to: string) => links.find((i) => i.to === to)!;
const activeTabs = (path: string) => links.filter((i) => isNavActive(i, path)).map((i) => i.to);

describe('bottom navigation', () => {
  it('has three places and the (+); Profil is apart (ADR 0092)', () => {
    expect(navItems.map((i) => (i.kind === 'add' ? '+' : i.to))).toEqual(['/', '/decks', '/oku', '+']);
    expect(profileItem.to).toBe('/profile');
  });

  it('marks exactly one tab for each section of the app', () => {
    expect(activeTabs('/')).toEqual(['/']);
    expect(activeTabs('/decks')).toEqual(['/decks']);
    expect(activeTabs('/decks/abc')).toEqual(['/decks']);
    expect(activeTabs('/decks/suggested/freq-500')).toEqual(['/decks']);
    expect(activeTabs('/decks/themes')).toEqual(['/decks']);
    expect(activeTabs('/library')).toEqual(['/decks']);
    expect(activeTabs('/oku')).toEqual(['/oku']);
    expect(activeTabs('/kitaplik')).toEqual(['/oku']);
    expect(activeTabs('/oku/abc')).toEqual(['/oku']);
    // İlerleme lives at the top of Profil (v0.5.1).
    expect(activeTabs('/progress')).toEqual(['/profile']);
    expect(activeTabs('/profile')).toEqual(['/profile']);
    expect(activeTabs('/settings')).toEqual(['/profile']);
    expect(activeTabs('/settings/calisma')).toEqual(['/profile']);
  });

  it("marks no tab on the (+) sheet's own flows", () => {
    expect(activeTabs('/add')).toEqual([]);
    expect(activeTabs('/import/anki')).toEqual([]);
  });

  it('does not match a path that only shares a prefix', () => {
    expect(isNavActive(tab('/decks'), '/decksx')).toBe(false);
    expect(navAlsoActive(tab('/profile'), '/settingsx')).toBe(false);
    expect(isNavActive(tab('/'), '/decks')).toBe(false);
    expect(isNavActive(tab('/oku'), '/okuma')).toBe(false);
  });
});
