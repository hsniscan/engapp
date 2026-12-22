import { describe, expect, it } from 'vitest';
import { LEGACY_PATHS, legacyRedirect } from './redirects';
import { isImmersive } from './routeHandle';

describe('old addresses', () => {
  it('sends each old place to its new home', () => {
    expect(legacyRedirect('/review')).toBe('/study?mode=word');
    expect(legacyRedirect('/more')).toBe('/study/more');
    expect(legacyRedirect('/kelime-bankasi')).toBe('/decks?tab=bank');
    expect(legacyRedirect('/library')).toBe('/decks');
    expect(legacyRedirect('/stats')).toBe('/progress');
    expect(legacyRedirect('/settings/profile')).toBe('/settings/ilgi-alanlari');
    expect(legacyRedirect('/kitaplik')).toBe('/oku');
    expect(legacyRedirect('/kesfet')).toBe('/oku');
  });

  it('sends each Keşfet filter to the place that has it now (ADR 0092)', () => {
    expect(legacyRedirect('/kesfet', '?f=desteler')).toBe('/decks?tab=ready');
    expect(legacyRedirect('/kesfet', '?f=kelimeler')).toBe('/decks?tab=bank');
    expect(legacyRedirect('/kesfet', '?f=okuma')).toBe('/oku');
    expect(legacyRedirect('/kesfet', '?f=hepsi')).toBe('/oku');
    // The rest of the query string goes along, the old filter does not.
    expect(legacyRedirect('/kesfet/', '?f=desteler&from=push')).toBe('/decks?from=push&tab=ready');
    expect(legacyRedirect('/kesfet', '?from=push')).toBe('/oku?from=push');
    expect(legacyRedirect('/kitaplik', '?from=push')).toBe('/oku?from=push');
  });

  it('sends Desteler’s old Keşfet and Okuma segments to Hazır desteler and Oku', () => {
    expect(legacyRedirect('/decks', '?tab=discover')).toBe('/decks?tab=ready');
    expect(legacyRedirect('/decks', '?tab=reading')).toBe('/oku');
    expect(legacyRedirect('/decks/', '?tab=reading&from=push')).toBe('/oku?from=push');
    // The views of today stay where they are.
    expect(legacyRedirect('/decks', '?tab=ready')).toBeNull();
    expect(legacyRedirect('/decks', '?tab=bank')).toBeNull();
    expect(legacyRedirect('/decks', '?tab=mine')).toBeNull();
    expect(legacyRedirect('/decks', '')).toBeNull();
  });

  it('sends Tüm kelimelerim to Benim with its filters and open word', () => {
    expect(legacyRedirect('/library', '?note=abc')).toBe('/decks?note=abc');
    expect(legacyRedirect('/library/', '?state=learning&tag=su')).toBe('/decks?state=learning&tag=su');
    expect(legacyRedirect('/library', '?deck=d1&q=hat')).toBe('/decks?deck=d1&q=hat');
    // Never another view, whatever the old address says.
    expect(legacyRedirect('/library', '?tab=bank&find=1')).toBe('/decks?find=1');
  });

  it('keeps the query string (report tab, word bank filters)', () => {
    expect(legacyRedirect('/stats', '?tab=rapor')).toBe('/progress?tab=rapor');
    expect(legacyRedirect('/kelime-bankasi', '?level=B1')).toBe('/decks?level=B1&tab=bank');
    expect(legacyRedirect('/kelime-bankasi', '?tab=x')).toBe('/decks?tab=bank');
  });

  it('keeps the review screen’s own "ahead" mode', () => {
    expect(legacyRedirect('/review', '?mode=ahead')).toBe('/study?mode=ahead');
    expect(legacyRedirect('/review', '?from=push')).toBe('/study?mode=word&from=push');
  });

  it('ignores a trailing slash and leaves new paths alone', () => {
    expect(legacyRedirect('/review/')).toBe('/study?mode=word');
    expect(legacyRedirect('/')).toBeNull();
    expect(legacyRedirect('/decks')).toBeNull();
    expect(legacyRedirect('/decks/themes')).toBeNull();
    expect(legacyRedirect('/study', '?mode=word')).toBeNull();
    expect(legacyRedirect('/oku')).toBeNull();
    expect(legacyRedirect('/oku/abc')).toBeNull();
  });

  it('has a redirect for every listed old path', () => {
    for (const p of LEGACY_PATHS) {
      const to = legacyRedirect(`/${p}`);
      expect(to).not.toBeNull();
      // …and it lands on a place of today, never on another old address.
      const [path, query] = to!.split('?');
      expect(legacyRedirect(path!, query ? `?${query}` : '')).toBeNull();
    }
  });
});

describe('immersive routes', () => {
  const study = { immersive: (s: URLSearchParams) => s.has('mode') };
  it('decides from the query string when the route asks to', () => {
    expect(isImmersive([undefined, study], new URLSearchParams('mode=word'))).toBe(true);
    expect(isImmersive([undefined, study], new URLSearchParams(''))).toBe(false);
  });
  it('takes a plain flag as it is', () => {
    expect(isImmersive([{ immersive: true }], new URLSearchParams())).toBe(true);
    expect(isImmersive([null, {}], new URLSearchParams())).toBe(false);
  });
});
