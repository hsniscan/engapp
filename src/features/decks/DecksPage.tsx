// "Kelimeler" (ADR 0092): one search field over three views, kept in the URL as
// /decks?tab=mine|ready|bank so each can be linked and the back button leaves the screen
// instead of stepping through views: Benim (the user's words, plain list), Hazır desteler
// (the ready-made decks) and Banka (the leveled list to pick words from). The search text goes
// along from view to view (?q=).
import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { db } from '@/data';
import { scanCount } from '@/data/scan';
import { WordsPanel } from '@/features/cards/WordsPanel';
import { PageFrame, ProfileButton, Skeleton, TextField } from '@/ui';
import { DECK_TABS, type DeckTab, deckTabHref, nf, parseDeckTab } from './deckUi';
import { ViewPills } from './ViewPills';

const BankTab = lazy(() =>
  import('@/features/wordbank/WordBankPage').then((m) => ({ default: m.WordBankPanel })),
);

const ReadyTab = lazy(() => import('./ReadyTab').then((m) => ({ default: m.ReadyTab })));

/** The URL follows the search box this long after the last key. */
const URL_DELAY = 300;

export function DecksPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = parseDeckTab(params.get('tab'));
  const count = useLiveQuery(() => scanCount(db.notes, (n) => n.deleted_at === null), []);

  // The search box is local state (instant typing); the URL follows without history entries.
  const urlQ = params.get('q') ?? '';
  const [q, setQ] = useState(urlQ);
  const deferredQ = useDeferredValue(q);
  const written = useRef(urlQ);
  const writeQ = useCallback(
    (text: string) => {
      written.current = text;
      setParams(
        (p) => {
          if (text) p.set('q', text);
          else p.delete('q');
          return p;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  useEffect(() => {
    if (deferredQ === written.current) return;
    const id = setTimeout(() => writeQ(deferredQ), URL_DELAY);
    return () => clearTimeout(id);
  }, [deferredQ, writeQ]);
  // An address from outside (a link, the tab bar) brings its own search text.
  useEffect(() => {
    if (urlQ === written.current) return;
    written.current = urlQ;
    setQ(urlQ);
  }, [urlQ]);
  const clearSearch = useCallback(() => setQ(''), []);

  // ?find=1 (old links to the search): focus the field once.
  const searchRef = useRef<HTMLInputElement>(null);
  const wantFocus = params.get('find') === '1';
  useEffect(() => {
    if (!wantFocus) return;
    searchRef.current?.focus();
    setParams(
      (p) => {
        p.delete('find');
        return p;
      },
      { replace: true },
    );
  }, [wantFocus, setParams]);

  const goTo = (next: DeckTab) => {
    const text = q.trim();
    written.current = text;
    const href = deckTabHref(next);
    void navigate(
      text ? `${href}${href.includes('?') ? '&' : '?'}q=${encodeURIComponent(text)}` : href,
      { replace: true },
    );
  };
  const labels: Record<DeckTab, string> = {
    mine: count ? t('deckHub.tabMineCount', { count: nf.format(count) }) : t('deckHub.tabMine'),
    ready: t('deckHub.tabReady'),
    bank: t('deckHub.tabBank'),
  };
  const searchLabel = tab === 'ready' ? t('deckHub.searchDecks') : t('deckHub.searchWords');

  return (
    <PageFrame title={t('deckHub.title')} actions={<ProfileButton />}>
      <div className="flex flex-col">
        {/* The search stays in reach while the list scrolls (canvas behind it). */}
        <div
          role="search"
          className="sticky top-0 z-10 -mx-4 bg-canvas px-4 pt-2 pb-2 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10"
        >
          <TextField
            ref={searchRef}
            size="lg"
            label={searchLabel}
            hideLabel
            type="search"
            leadingIcon="search"
            placeholder={searchLabel}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <div className="mt-3">
          <ViewPills<DeckTab>
            label={t('deckHub.segments')}
            value={tab}
            onChange={goTo}
            options={DECK_TABS.map((k) => ({ value: k, label: labels[k] }))}
          />
        </div>
        <div className="mt-4">
          {tab === 'mine' ? (
            <WordsPanel q={deferredQ} onClearSearch={clearSearch} onSearchBank={() => goTo('bank')} />
          ) : (
            <Suspense
              fallback={
                <div aria-busy="true" className="px-2 pt-4">
                  <Skeleton lines={6} />
                </div>
              }
            >
              {tab === 'ready' ? <ReadyTab q={deferredQ} /> : <BankTab q={deferredQ} />}
            </Suspense>
          )}
        </div>
      </div>
    </PageFrame>
  );
}
