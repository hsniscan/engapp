// The browser tab says what the page's own heading says (audit 2026-12-22 #20). The route names
// itself first (src/app/routeHandle.ts), so there is a title while the screen loads; then the
// page header (ui/PageFrame) or a screen with its own h1 puts its heading here, and the root
// layout writes it to document.title.
import { useEffect, useSyncExternalStore } from 'react';

let current: { title: string } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  for (const l of listeners) l();
}

/** Names the browser tab while the calling screen is shown; null leaves the route's title. */
export function useTabTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (!title) return;
    const mine = { title };
    set(mine);
    return () => {
      // The next screen may have named itself already.
      if (current === mine) set(null);
    };
  }, [title]);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** The heading of the screen on show, if it gave one (RootLayout). */
export function useCurrentTabTitle(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => current?.title ?? null,
    () => null,
  );
}
