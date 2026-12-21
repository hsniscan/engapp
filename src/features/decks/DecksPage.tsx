// "Kelimeler" (ADR 0092; was Kelimelerim): everything about words in three views, kept in the
// URL as /decks?tab=mine|ready|bank so each can be linked and the back button leaves the screen
// instead of stepping through views: Benim (every word, decks, tags, themes), Hazır desteler
// (the suggested decks, from Keşfet) and Kelime Bankası (the leveled list to pick words from).
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { IconButton, PageFrame, ProfileButton, SegmentedControl, Skeleton } from '@/ui';
import { DECK_TABS, type DeckTab, deckTabHref, parseDeckTab } from './deckUi';
import { MineTab } from './MineTab';

const BankTab = lazy(() =>
  import('@/features/wordbank/WordBankPage').then((m) => ({ default: m.WordBankPanel })),
);

const ReadyTab = lazy(() => import('./ReadyTab').then((m) => ({ default: m.ReadyTab })));

export function DecksPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab = parseDeckTab(params.get('tab'));
  const labels: Record<DeckTab, string> = {
    mine: t('deckHub.tabMine'),
    ready: t('deckHub.tabReady'),
    bank: t('deckHub.tabBank'),
  };

  return (
    <PageFrame
      title={t('deckHub.title')}
      actions={
        <>
          <IconButton
            icon="search"
            label={t('deckHub.mine.search')}
            onClick={() => void navigate('/library?find=1')}
          />
          <ProfileButton />
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <SegmentedControl<DeckTab>
          legend={t('deckHub.segments')}
          hideLegend
          value={tab}
          onValueChange={(v) => void navigate(deckTabHref(v), { replace: true })}
          options={DECK_TABS.map((k) => ({ value: k, label: labels[k] }))}
          className="md:max-w-xl"
        />
        {tab === 'mine' ? (
          <MineTab />
        ) : (
          <Suspense
            fallback={
              <div aria-busy="true">
                <Skeleton lines={6} />
              </div>
            }
          >
            {tab === 'ready' ? <ReadyTab /> : <BankTab />}
          </Suspense>
        )}
      </div>
    </PageFrame>
  );
}
