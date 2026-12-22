import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useOutlet } from 'react-router';
import { cn } from './cn';
import { isNavActive, type NavLinkItem } from './nav';
import { SideRail, TabBar } from './TabBar';

export interface AppShellProps {
  /** Sync status indicator (side rail on wide screens). */
  syncSlot?: ReactNode;
  /**
   * Immersive pages (a study session, the level test, the reader) hide the navigation and draw
   * their own top row (× and progress). Feature routes opt in through their route `handle`.
   */
  immersive?: boolean;
  /** The raised (+) of the tab bar: opens the Add sheet. */
  onAdd?: () => void;
  /** The Add sheet is open (for aria-expanded on the (+)). */
  addOpen?: boolean;
  /**
   * The current page is one of the (+) flows (/add, /makale, /import/…; route handle
   * `navSection: 'add'`): no tab is current, the (+) is marked instead.
   */
  addSection?: boolean;
  /** Override the routed content (used by tests/the gallery); defaults to the router outlet. */
  children?: ReactNode;
}

/**
 * Application frame. Phones: no top bar (every screen draws its own header) and a floating
 * bar: Bugün · Kelimeler · Oku and the (+). ≥768 px: a left rail; ≥1024 px the
 * rail widens to a labelled sidebar. The (+) opens the Add sheet, it is not a page.
 */
export function AppShell({
  syncSlot,
  immersive = false,
  onAdd,
  addOpen,
  addSection = false,
  children,
}: AppShellProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const outlet = useOutlet();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // On navigation: reset scroll and move focus to the new page, so screen readers start there.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const content = children ?? outlet;
  const isActive = (item: NavLinkItem) => !addSection && isNavActive(item, location.pathname);

  return (
    <div className={cn('min-h-dvh bg-canvas text-fg', !immersive && 'md:pl-22 lg:pl-60')}>
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-surface-raised px-4 py-3 font-medium text-fg shadow-overlay focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('nav.skipToContent')}
      </a>

      {!immersive && (
        <SideRail
          isActive={isActive}
          onAdd={onAdd}
          addOpen={addOpen}
          addSection={addSection}
          syncSlot={syncSlot}
        />
      )}

      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className={cn(
          'outline-none',
          !immersive &&
            'safe-top pb-[calc(var(--nav-height)+env(safe-area-inset-bottom)+3rem)] md:pb-0',
        )}
      >
        {/* CSS-only page enter (keyed by path; no exit wait, so a switch never lags). */}
        <div key={location.pathname} className="animate-page-in">
          {content}
        </div>
      </main>

      {!immersive && (
        <TabBar isActive={isActive} onAdd={onAdd} addOpen={addOpen} addSection={addSection} />
      )}
    </div>
  );
}
