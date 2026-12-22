// Old addresses and where they live now (ADR 0092; three places: Bugün · Kelimeler · Oku).
// Bookmarks, shared links, notification taps (/review) and the installed PWA's start URLs keep working. Pure: the router turns the
// result into a redirect before anything renders.

function withParams(path: string, params: URLSearchParams): string {
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

/** Copy of `search` with `set` applied on top (the new place's own params win). */
function merge(search: string, set: Record<string, string>): URLSearchParams {
  const p = new URLSearchParams(search);
  for (const [k, v] of Object.entries(set)) p.set(k, v);
  return p;
}

/** Copy of `search` without `drop`, with `set` applied on top. */
function moved(search: string, drop: string, set: Record<string, string>): URLSearchParams {
  const p = merge(search, set);
  p.delete(drop);
  return p;
}

/**
 * Where an old path goes now, keeping its query string; null for a path that is not old.
 * `search` is location.search ("?a=b" or "").
 */
export function legacyRedirect(pathname: string, search = ''): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  switch (path) {
    case '/review': {
      // The word study session; "?mode=ahead" (tomorrow's cards now) is the study screen's
      // own "ahead" mode.
      const p = new URLSearchParams(search);
      const out = new URLSearchParams({ mode: p.get('mode') === 'ahead' ? 'ahead' : 'word' });
      for (const [k, v] of p) if (k !== 'mode') out.append(k, v);
      return withParams('/study', out);
    }
    case '/more':
      // "Biraz daha çalış" (extra new cards, a practice round, tomorrow's cards) is offered on
      // the finished home screen and the session summary; its full page is /study/more.
      return withParams('/study/more', new URLSearchParams(search));
    case '/kelime-bankasi':
      return withParams('/decks', merge(search, { tab: 'bank' }));
    case '/library':
      // "Tüm kelimelerim" is the first view of Kelimeler; its filters and ?note= go along.
      return withParams('/decks', moved(search, 'tab', {}));
    case '/stats':
      // ?tab=rapor (the weekly report) keeps working on İlerleme.
      return withParams('/progress', new URLSearchParams(search));
    case '/settings/profile':
      return withParams('/settings/ilgi-alanlari', new URLSearchParams(search));
    case '/kitaplik':
      // The graded library is part of Oku.
      return withParams('/oku', new URLSearchParams(search));
    case '/kesfet': {
      // Keşfet's filters: ready-made decks and words are views of Kelimeler, the rest is Oku.
      const f = new URLSearchParams(search).get('f');
      if (f === 'desteler') return withParams('/decks', moved(search, 'f', { tab: 'ready' }));
      if (f === 'kelimeler') return withParams('/decks', moved(search, 'f', { tab: 'bank' }));
      return withParams('/oku', moved(search, 'f', {}));
    }
    case '/decks': {
      // Desteler's old Keşfet and Okuma segments; the views of today (mine, ready, bank) stay.
      const tab = new URLSearchParams(search).get('tab');
      if (tab === 'discover') return withParams('/decks', merge(search, { tab: 'ready' }));
      if (tab === 'reading') return withParams('/oku', moved(search, 'tab', {}));
      return null;
    }
    default:
      return null;
  }
}

/** The old paths the router redirects (each gets a redirecting route). */
export const LEGACY_PATHS = [
  'review',
  'more',
  'library',
  'stats',
  'kelime-bankasi',
  'settings/profile',
  'kitaplik',
  'kesfet',
] as const;
