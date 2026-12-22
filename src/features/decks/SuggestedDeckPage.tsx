// A ready-made deck (/decks/suggested/:key, docs/design.md §4.9): what it is, how much of it the
// learner already has, "Kelimelerime ekle" and the words with their status.
// "Ekle" only adds words the learner neither knows nor has (data/deckHub.addSuggestedDeck);
// the new cards then come a few a day through the normal queue and its smart order.
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { getSettings, logError, markKnown, unmarkKnown } from '@/data';
import { findTagDeck } from '@/data/deckHub';
import { runDeckAdd, useDeckAddProgress } from './deckAddRunner';
import { CEFR } from '@/domain/level';
import {
  deckProgress,
  deckWords,
  deckWordStatus,
  type DeckWordStatus,
  knownShare,
  levelSpread,
  type SuggestedSpec,
} from '@/domain/suggestedDecks';
import type { WordBankEntry } from '@/domain/wordBank';
import {
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ListGroup,
  ListRow,
  PageFrame,
  SectionHeader,
  Skeleton,
  StatTile,
  buttonClasses,
  toast,
} from '@/ui';
import { BankMissing } from './DeckCatalog';
import { READY_DECKS_HREF, nf } from './deckUi';
import {
  falseFriendLemmas,
  parseSuggestedKey,
  specBody,
  specTitle,
  useBankData,
  useFalseFriends,
  useWordBankDownload,
} from './suggested';

const PAGE = 50;

/** One chip per status word on the rows, so a chip counts exactly the rows that show its word. */
type Filter = 'all' | DeckWordStatus;

const STATUS = {
  learned: 'sLearned',
  studying: 'sStudying',
  known: 'sKnown',
  new: 'sNew',
} as const satisfies Record<DeckWordStatus, string>;

export function SuggestedDeckPage() {
  const { t } = useTranslation();
  const { key = '' } = useParams();
  const spec = parseSuggestedKey(key);
  const back = { to: READY_DECKS_HREF, label: t('deckHub.suggested.parent') };
  if (!spec)
    return (
      <PageFrame back={back} title={t('deckHub.suggested.notFound')} hideTitle>
        <EmptyState
          pageTitle
          title={t('deckHub.suggested.notFound')}
          description={t('deckHub.suggested.notFoundBody')}
          action={
            <Link to={READY_DECKS_HREF} className={buttonClasses({ variant: 'secondary' })}>
              {t('deckHub.suggested.toDiscover')}
            </Link>
          }
        />
      </PageFrame>
    );
  return <SuggestedBody key={key} spec={spec} back={back} />;
}

function SuggestedBody({
  spec,
  back,
}: {
  spec: SuggestedSpec;
  back: { to: string; label: string };
}) {
  const { t } = useTranslation();
  const { download, retry } = useWordBankDownload();
  const data = useBankData();
  const ffNotes = useFalseFriends();
  const title = specTitle(t, spec);
  const perDay = useLiveQuery(async () => (await getSettings()).daily_new_limit, []);
  const myDeck = useLiveQuery(() => findTagDeck(title), [title]);

  const words = useMemo(
    () =>
      data
        ? deckWords(data.entries, spec, {
            falseFriends: spec.kind === 'falseFriends' ? falseFriendLemmas(ffNotes) : undefined,
          })
        : [],
    [data, spec, ffNotes],
  );
  const progress = useMemo(() => (data ? deckProgress(words, data.idx) : null), [data, words]);

  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [scan, setScan] = useState(false);
  const [starting, setStarting] = useState(false);
  // A run of this deck going on (also one resumed at start-up) shows here (v0.5.3 A1).
  const run = useDeckAddProgress();
  const adding = run ? { done: run.done, total: run.total } : starting ? { done: 0, total: 0 } : null;

  const frame = (children: ReactNode) => (
    <PageFrame
      back={back}
      title={title}
      description={specBody(t, spec)}
    >
      {children}
    </PageFrame>
  );

  if (!data || !progress || (spec.kind === 'falseFriends' && ffNotes === null))
    return frame(
      <div aria-busy="true" className="flex flex-col gap-4">
        <Skeleton className="h-48" />
        <Skeleton lines={6} />
      </div>,
    );
  if (data.entries.length === 0) return frame(<BankMissing download={download} onRetry={retry} />);

  const statusOf = (w: WordBankEntry) => deckWordStatus(w, data.idx);
  const visibleAll = words.filter((w) => {
    const s = statusOf(w);
    const f: Filter = scan ? 'new' : filter;
    return f === 'all' || s === f;
  });
  const visible = visibleAll.slice(0, shown);
  const carded = progress.learned + progress.studying;
  const share = knownShare(progress);
  const spread = levelSpread(words);
  const days = perDay ? Math.ceil(progress.fresh / perDay) : null;
  const levels = CEFR.filter((l) => spread[l] > 0);

  const add = async () => {
    if (adding) return;
    setStarting(true);
    try {
      const r = await runDeckAdd(words, title);
      if (!r) return;
      if (r.added === 0) toast({ title: t('deckHub.suggested.addedNothing'), tone: 'warn' });
      else
        toast({
          title: t('deckHub.suggested.added', { name: title }),
          description: t('deckHub.suggested.addedBody', {
            words: nf.format(r.added),
            cards: nf.format(r.cards),
          }),
          tone: 'success',
        });
    } catch (e) {
      void logError(e, 'SuggestedDeck.add');
      toast({ title: t('deckHub.suggested.addFailed'), tone: 'danger' });
    } finally {
      setStarting(false);
    }
  };

  const know = async (w: WordBankEntry) => {
    try {
      await markKnown(w.lemma, 'manual');
      toast.undo({
        title: t('deckHub.suggested.markedKnown', { term: w.lemma }),
        undoLabel: t('ui.undo'),
        onUndo: () => void unmarkKnown(w.lemma),
      });
    } catch (e) {
      void logError(e, 'SuggestedDeck.known');
      toast({ title: t('deckHub.suggested.addFailed'), tone: 'danger' });
    }
  };

  const filters: [Filter, string][] = [
    ['all', t('deckHub.suggested.fAll', { count: progress.total })],
    ['new', t('deckHub.suggested.fNew', { count: progress.fresh })],
    ['studying', t('deckHub.suggested.fCarded', { count: progress.studying })],
    ...(progress.learned > 0
      ? ([['learned', t('deckHub.suggested.fLearned', { count: progress.learned })]] as [Filter, string][])
      : []),
    ...(progress.known > 0
      ? ([['known', t('deckHub.suggested.fKnown', { count: progress.known })]] as [Filter, string][])
      : []),
  ];

  return frame(
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div
          role="group"
          aria-label={t('deckHub.suggested.status')}
          className="flex flex-wrap gap-x-10 gap-y-3 px-2"
        >
          <StatTile bare value={nf.format(progress.total)} label={t('deckHub.detail.statWords')} />
          <StatTile
            bare
            value={t('deckHub.suggested.knownPct', { pct: Math.round(share * 100) })}
            label={t('deckHub.suggested.knownLabel')}
          />
          <StatTile bare value={nf.format(progress.fresh)} label={t('deckHub.suggested.freshLabel')} />
        </div>

        <div className="flex flex-col gap-3">
          {progress.fresh > 0 && (
            <Button
              size="lg"
              fullWidth
              loading={adding !== null}
              onClick={() => void add()}
              className="sm:max-w-sm"
            >
              {adding
                ? t('deckHub.suggested.adding', { done: adding.done, total: adding.total })
                : myDeck
                  ? t('deckHub.suggested.addMore', { count: progress.fresh })
                  : t('deckHub.suggested.add')}
            </Button>
          )}
          {myDeck && (
            <Link
              to={`/decks/${encodeURIComponent(myDeck.id)}`}
              className={buttonClasses({
                variant: 'secondary',
                size: 'lg',
                fullWidth: true,
                className: 'sm:max-w-sm',
              })}
            >
              {t('deckHub.suggested.openMine')}
            </Link>
          )}
          <div className="flex flex-col gap-1 px-2 text-meta text-fg-muted">
            {progress.fresh > 0 && days ? (
              <p>
                {t('deckHub.suggested.paceLine', { perDay, days })}{' '}
                <Link
                  to="/settings/calisma"
                  className="relative text-accent-text underline underline-offset-4 after:absolute after:-inset-3 after:content-['']"
                >
                  {t('deckHub.suggested.paceChange')}
                </Link>
              </p>
            ) : (
              progress.fresh === 0 && <p>{t('deckHub.suggested.paceNone')}</p>
            )}
            {progress.known + carded > 0 && progress.fresh > 0 && (
              <p>
                {t('deckHub.suggested.skipNote', {
                  known: nf.format(progress.known),
                  carded: nf.format(carded),
                })}
              </p>
            )}
            {levels.length > 1 && (
              <p>{levels.map((l) => `${l} ${nf.format(spread[l])}`).join(', ')}</p>
            )}
          </div>
        </div>
      </div>

      <section aria-labelledby="sd-words" className="flex flex-col">
        <SectionHeader
          id="sd-words"
          title={t('deckHub.detail.wordsTitle')}
          className="px-2"
          description={scan ? t('deckHub.suggested.scanBody') : undefined}
          action={
            progress.fresh > 0 ? (
              <Button
                variant={scan ? 'tonal' : 'ghost'}
                size="sm"
                aria-pressed={scan}
                onClick={() => {
                  setScan((s) => !s);
                  setShown(PAGE);
                }}
              >
                {scan ? t('deckHub.suggested.scanDone') : t('deckHub.suggested.scan')}
              </Button>
            ) : undefined
          }
        />
        <div className="flex flex-col gap-3">
          {!scan && (
            <ChipRow label={t('deckHub.suggested.filter')}>
              {filters.map(([f, label]) => (
                <Chip
                  key={f}
                  selected={filter === f}
                  onClick={() => {
                    setFilter(f);
                    setShown(PAGE);
                  }}
                >
                  {label}
                </Chip>
              ))}
            </ChipRow>
          )}
          {visible.length === 0 ? (
            <EmptyState compact title={t('deckHub.suggested.empty')} />
          ) : (
            <ListGroup plain aria-label={t('deckHub.suggested.words')}>
              {visible.map((w) => {
                const s = statusOf(w);
                return (
                  <ListRow
                    key={w.id}
                    term
                    gutter="page"
                    title={w.lemma}
                    description={w.senses.map((x) => x.meaning_tr).join(', ')}
                    trailing={
                      scan && s === 'new' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={t('deckHub.suggested.markKnownLabel', { term: w.lemma })}
                          onClick={() => void know(w)}
                        >
                          {t('deckHub.suggested.markKnown')}
                        </Button>
                      ) : (
                        <span className="shrink-0 text-ui text-fg-muted">
                          {t(`deckHub.suggested.${STATUS[s]}`)}
                        </span>
                      )
                    }
                  />
                );
              })}
            </ListGroup>
          )}
          {visibleAll.length > shown && (
            <Button
              variant="ghost"
              wrap
              className="self-center"
              onClick={() => setShown((n) => n + PAGE * 4)}
            >
              {t('deckHub.suggested.more', { count: Math.min(PAGE * 4, visibleAll.length - shown) })}
            </Button>
          )}
        </div>
      </section>
    </div>,
  );
}
