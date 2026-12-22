// The graded reading library list (v0.5 İP5, decision 0047; sample "Oku", ADR 0092): "Seviyene
// uygun" first (texts that fit the user's reading difficulty, measured against what they know,
// as plain rows), then `between` (Metinlerim), then "Bütün metinler", which opens the whole
// library with a search box, level and topic chips and how much of each text the user
// understands. Whether it is open is in the address (?kitaplik=1), so coming back from a text
// finds the list again. Opening a text makes (or reuses) its reading row and goes to the reader.
// With `hideOwn`, texts the user already started are left out: they are listed once, in
// Metinlerim, with their progress (v0.5.1, decision 0054).
//
// Everything reads the downloaded catalogue in Dexie; the only network call is the catalogue
// pull when the list mounts (public data, nothing about the user is sent).
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import {
  kickGradedCatalogPull,
  openGradedText,
  scoreLibrary,
  type GradedPullOutcome,
} from '@/data/library';
import { db } from '@/data/db';
import {
  filterLibrary,
  stretchTexts,
  suggestTexts,
  understoodPercent,
  type ScoredGradedText,
} from '@/domain/library';
import { readerPath } from '@/domain/texts';
import { useOnline } from '@/lib/online';
import {
  GRADED_LEVELS,
  GRADED_TOPIC_KEYS,
} from '../../../supabase/functions/_shared/graded-contract';
import { Button, Chip, ChipRow, cn, EmptyState, Icon, Skeleton, TextField, toast } from '@/ui';

/** The small headings of Oku (sample: 16 px, semibold). */
const HEADING = 'text-body font-semibold text-fg';
const PAGE = 30;
const SUGGESTIONS = 3;
const TOPIC_ORDER: readonly string[] = GRADED_TOPIC_KEYS;

const FIT_KEY = { '-1': 'easy', '0': 'fits', '1': 'hard' } as const;

export function GradedLibraryList({
  hideOwn = false,
  between,
  hold = false,
}: {
  hideOwn?: boolean;
  /** Something in `between` is still being read: keep the placeholder a moment longer. */
  hold?: boolean;
  /** Drawn between the suggestions and the whole library (Metinlerim), always. */
  between?: ReactNode;
} = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const all = params.get('kitaplik') === '1';
  const lib = useLiveQuery(() => scoreLibrary(), []);
  const offlineIds = useLiveQuery(
    async () => new Set((await db.graded_bodies.toCollection().primaryKeys()) as string[]),
    [],
  );
  const [pull, setPull] = useState<GradedPullOutcome | 'running'>('running');
  const [level, setLevel] = useState<string | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [opening, setOpening] = useState<string | null>(null);

  const refresh = (force = false) => {
    setPull('running');
    void kickGradedCatalogPull({ force }).then(setPull);
  };
  useEffect(() => {
    let live = true;
    void kickGradedCatalogPull().then((r) => live && setPull(r));
    return () => {
      live = false;
    };
  }, []);

  const topicLabel = useCallback(
    (k: string) => t(`gradedLibrary.topics.${k}`, { defaultValue: k }),
    [t],
  );
  const topics = useMemo(() => {
    const present = new Set(lib?.texts.map((s) => s.entry.topic));
    return TOPIC_ORDER.filter((k) => present.has(k));
  }, [lib]);
  const levels = useMemo(() => {
    const present = new Set(lib?.texts.map((s) => s.entry.level));
    return GRADED_LEVELS.filter((l) => present.has(l));
  }, [lib]);
  // The texts listed: all of them, or (under "Metinlerim") those the user has not opened.
  const listed = useMemo(
    // A text opened but not started yet stays here (decision 0089); Metinlerim lists it once
    // it is started or finished.
    () =>
      lib
        ? hideOwn
          ? lib.texts.filter((s) => !lib.started.has(s.entry.id) && !lib.finished.has(s.entry.id))
          : lib.texts
        : [],
    [lib, hideOwn],
  );
  const filtered = useMemo(
    () => filterLibrary(listed, { level, topic, query, topicLabel }),
    [listed, level, topic, query, topicLabel],
  );
  const suggestions = useMemo(
    () => (lib ? suggestTexts(listed, lib.difficulty, SUGGESTIONS, lib.finished) : []),
    [lib, listed],
  );
  // Every text over the user's level: the closest ones, and the heading says that they are harder.
  const stretch = useMemo(
    () => (lib && suggestions.length === 0 ? stretchTexts(listed, SUGGESTIONS, lib.finished) : []),
    [lib, listed, suggestions],
  );
  const offered = suggestions.length > 0 ? suggestions : stretch;
  const filtering = level !== null || topic !== null || query.trim() !== '';
  const clear = () => {
    setLevel(null);
    setTopic(null);
    setQuery('');
    setShown(PAGE);
  };

  const open = async (s: ScoredGradedText) => {
    if (opening) return;
    setOpening(s.entry.id);
    try {
      const id = await openGradedText({ id: s.entry.id, title: s.entry.title });
      void navigate(readerPath(id));
    } catch {
      toast({ title: t('gradedLibrary.openFailed'), tone: 'danger' });
    } finally {
      setOpening(null);
    }
  };

  // `between` keeps its place in the tree in every state, so what the user started there (a story
  // being written) is not lost when the library arrives.
  // While what stands above it is being read, `between` is there but not shown: it would jump.
  const pending = lib === undefined || hold;
  const frame = (above: ReactNode, below: ReactNode) => (
    <>
      {above}
      <div className={cn('flex flex-col gap-9 empty:hidden', pending && 'hidden')}>{between}</div>
      {below}
    </>
  );

  if (pending) return frame(<LibrarySkeleton />, null);
  // The first download of the catalogue: under Metinlerim, which is ready to use meanwhile.
  if (lib.texts.length === 0 && pull === 'running') return frame(null, <LibrarySkeleton />);

  if (lib.texts.length === 0) {
    const status = typeof pull === 'string' ? pull : pull.status;
    const description =
      status === 'offline'
        ? t('gradedLibrary.emptyOffline')
        : status === 'no_backend'
          ? t('gradedLibrary.emptyNoBackend')
          : status === 'failed'
            ? t('gradedLibrary.emptyFailed')
            : t('gradedLibrary.emptySoon');
    return frame(
      null,
      <section aria-labelledby="graded-empty" className="flex flex-col gap-1 px-2">
        <h2 id="graded-empty" className={HEADING}>
          {t('gradedLibrary.emptyTitle')}
        </h2>
        <p className="max-w-prose text-ui text-fg-muted">{description}</p>
        {(status === 'offline' || status === 'failed') && (
          <Button variant="secondary" className="mt-3 self-start" onClick={() => refresh(true)}>
            {t('gradedLibrary.retry')}
          </Button>
        )}
      </section>,
    );
  }

  const row = (brief: boolean) => (s: ScoredGradedText) => (
    <TextRow
      key={s.entry.id}
      s={s}
      brief={brief}
      topic={topicLabel(s.entry.topic)}
      finished={lib.finished.has(s.entry.id)}
      started={lib.started.has(s.entry.id)}
      offline={!online && (offlineIds?.has(s.entry.id) ?? false)}
      busy={opening === s.entry.id}
      onOpen={() => void open(s)}
    />
  );

  return frame(
    <section aria-labelledby="graded-for-you">
      <div className="flex flex-col gap-1 px-2">
        <h2 id="graded-for-you" className={HEADING}>
          {t(stretch.length > 0 ? 'gradedLibrary.stretch' : 'gradedLibrary.forYou')}
        </h2>
        {stretch.length > 0 && (
          <p className="text-ui text-fg-muted">
            {t('gradedLibrary.stretchHint', {
              difficulty: t(`gradedLibrary.difficulty.${lib.difficulty}`),
            })}
          </p>
        )}
        {offered.length === 0 && (
          <p className="text-ui text-fg-muted">{t('gradedLibrary.forYouNone')}</p>
        )}
      </div>
      {offered.length > 0 && (
        <ul
          aria-label={t(
            stretch.length > 0 ? 'gradedLibrary.stretch' : 'gradedLibrary.suggestionsLabel',
          )}
          className="divide-y divide-border"
        >
          {offered.map(row(true))}
        </ul>
      )}
    </section>,

    <section aria-labelledby="graded-all" className="flex flex-col gap-4">
      <h2 id="graded-all">
        <button
          type="button"
          aria-expanded={all}
          onClick={() =>
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                if (all) next.delete('kitaplik');
                else next.set('kitaplik', '1');
                return next;
              },
              { replace: true, preventScrollReset: true },
            )
          }
          className="flex min-h-14 w-full items-center gap-3 rounded-control px-2 text-left hover:bg-hover"
          data-testid="library-all"
        >
          <span className={cn(HEADING, 'flex-1')}>{t('gradedLibrary.showAll')}</span>
          <span className="tabular text-ui text-fg-muted" aria-live="polite">
            {all ? filtered.length : listed.length}
          </span>
          <Icon
            name={all ? 'chevron-up' : 'chevron-down'}
            size={18}
            className="shrink-0 text-fg-subtle"
          />
        </button>
      </h2>
      {all && (
        <>
          <TextField
            type="search"
            label={t('gradedLibrary.search')}
            hideLabel
            placeholder={t('gradedLibrary.searchPlaceholder')}
            leadingIcon="search"
            value={query}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            data-testid="library-search"
          />
          <div role="group" aria-label={t('gradedLibrary.filters')} className="flex flex-col gap-1">
            <ChipRow label={t('gradedLibrary.level')}>
              <Chip selected={level === null} onClick={() => (setLevel(null), setShown(PAGE))}>
                {t('gradedLibrary.allLevels')}
              </Chip>
              {levels.map((l) => (
                <Chip
                  key={l}
                  selected={level === l}
                  onClick={() => (setLevel(level === l ? null : l), setShown(PAGE))}
                >
                  {l}
                </Chip>
              ))}
            </ChipRow>
            <ChipRow label={t('gradedLibrary.topic')}>
              <Chip selected={topic === null} onClick={() => (setTopic(null), setShown(PAGE))}>
                {t('gradedLibrary.allTopics')}
              </Chip>
              {topics.map((k) => (
                <Chip
                  key={k}
                  selected={topic === k}
                  onClick={() => (setTopic(topic === k ? null : k), setShown(PAGE))}
                >
                  {topicLabel(k)}
                </Chip>
              ))}
            </ChipRow>
          </div>
          {filtered.length === 0 ? (
            <EmptyState
              compact
              tone="placeholder"
              title={t('gradedLibrary.noMatch')}
              description={
                query.trim() ? t('gradedLibrary.noMatchQuery', { query: query.trim() }) : undefined
              }
              action={
                filtering ? (
                  <Button variant="secondary" onClick={clear}>
                    {t('gradedLibrary.clearFilters')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul aria-label={t('gradedLibrary.listLabel')} className="divide-y divide-border">
              {filtered.slice(0, shown).map(row(false))}
            </ul>
          )}
          {filtered.length > shown && (
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => setShown((n) => n + PAGE)}
            >
              {t('gradedLibrary.more', { count: filtered.length - shown })}
            </Button>
          )}
        </>
      )}
    </section>,
  );
}

function LibrarySkeleton() {
  const { t } = useTranslation();
  return (
    <div className="px-2" aria-busy="true">
      <span className="sr-only">{t('gradedLibrary.loading')}</span>
      <Skeleton className="my-1 h-4 w-32" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex min-h-[4.625rem] flex-col justify-center gap-2.5">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="w-2/5" />
        </div>
      ))}
    </div>
  );
}

function TextRow({
  s,
  brief,
  topic,
  finished,
  started,
  offline,
  busy,
  onOpen,
}: {
  s: ScoredGradedText;
  /** A suggestion: only how long it is and how much of it the user understands. */
  brief: boolean;
  topic: string;
  finished: boolean;
  started: boolean;
  offline: boolean;
  busy: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const fit = String(s.fit) as '-1' | '0' | '1';
  const understood = t('gradedLibrary.understood', { percent: understoodPercent(s.unknownRate) });
  const state = [
    finished ? t('gradedLibrary.finished') : started ? t('gradedLibrary.started') : null,
    offline ? t('gradedLibrary.offlineReady') : null,
  ].filter(Boolean);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-busy={busy || undefined}
        className="flex min-h-[4.625rem] w-full items-center gap-3 px-2 py-3 text-left transition-colors duration-(--duration-micro) hover:bg-hover focus-visible:outline-offset-[-2px]"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            lang="en"
            className="font-serif text-word font-normal text-ink [overflow-wrap:anywhere]"
          >
            {s.entry.title}
          </span>
          <span className="text-ui text-fg-muted">
            {brief ? (
              <>
                {t('gradedLibrary.words', { count: s.entry.words })}, {understood}
              </>
            ) : (
              <>
                {t('gradedLibrary.meta', { level: s.entry.level, topic })} ·{' '}
                <span data-testid="coverage-chip">
                  {understood} · {t(`gradedLibrary.fit.${FIT_KEY[fit]}`)}
                </span>
              </>
            )}
            {state.length > 0 && ` · ${state.join(' · ')}`}
          </span>
        </span>
        <Icon name="chevron-right" size={18} className="shrink-0 text-fg-subtle" />
      </button>
    </li>
  );
}
