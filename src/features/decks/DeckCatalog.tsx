// Kelimeler › Hazır desteler: decks cut from the word bank on the device: a featured deck for
// the learner's level, "Senin için", the most-used words (100 … 3000), by level, by part of
// speech (with level × part of speech links), "Kalıplar" (phrasal verbs and collocations,
// decision 0074, shown once the bank has them) and false friends. ADR 0092: one soft block for
// the featured deck, then plain rows of names and numbers. A search text lists every deck whose
// name has it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { listDecks } from '@/data';
import { parseDeckFilter } from '@/domain/deckFilter';
import { CEFR } from '@/domain/level';
import type { FalseFriendNote } from '@/domain/pairNotes';
import {
  CONTENT_POS,
  type ContentPos,
  deckWordStatus,
  knownShare,
  type OwnedIndex,
  type SuggestedSpec,
} from '@/domain/suggestedDecks';
import type { CefrLevel } from '@/domain/types';
import { foldForSearch } from '@/features/cards/libraryFilter';
import {
  Button,
  buttonClasses,
  Card,
  ChipRow,
  cn,
  EmptyState,
  ListGroup,
  ListRow,
  SectionHeader,
  Skeleton,
  Spinner,
  Term,
} from '@/ui';
import { knownLeftLine, nf } from './deckUi';
import { type DeckCard, deckCard, useDeckView } from './deckView';
import { allSpecs, type BankData, falseFriendLemmas, specHref, specTitle } from './suggested';

const knownPct = (d: DeckCard) => Math.round(knownShare(d.progress) * 100);

/**
 * Every ready-made deck (Kelimeler › Hazır desteler). The page owns the word bank download and
 * passes the bank rows in; `data` undefined while they load.
 */
export function DeckCatalog({
  data,
  ffNotes,
  download,
  onRetry,
  q,
}: {
  data: BankData | undefined;
  ffNotes: FalseFriendNote[] | null;
  download: string;
  onRetry: () => void;
  /** The search text of the screen's field. */
  q: string;
}) {
  const { t } = useTranslation();
  // Tags of the user's decks made from a ready-made one ("Destende").
  const mineTags = useLiveQuery(async () => {
    const out = new Set<string>();
    for (const d of await listDecks()) {
      const p = parseDeckFilter(d.filter);
      if (p.ok && p.filter.tags?.length === 1) out.add(p.filter.tags[0]!.toLocaleLowerCase('tr'));
    }
    return out;
  }, []);
  const view = useDeckView(data);

  const ffSet = useMemo(() => falseFriendLemmas(ffNotes), [ffNotes]);
  const ff = useMemo(() => {
    if (!data || !ffNotes || ffNotes.length === 0) return null;
    return deckCard(data.entries, data.idx, { kind: 'falseFriends' }, ffSet);
  }, [data, ffNotes, ffSet]);

  const text = foldForSearch(q);
  const found = useMemo(() => {
    if (!data || !text) return null;
    return allSpecs()
      .filter((spec) => foldForSearch(specTitle(t, spec)).includes(text))
      .map((spec) => deckCard(data.entries, data.idx, spec, ffSet))
      .filter((d) => d.words.length > 0);
  }, [data, text, t, ffSet]);

  if (!data)
    return (
      <div aria-busy="true" className="px-2 pt-4">
        <Skeleton lines={6} />
      </div>
    );
  if (!view) return <BankMissing download={download} onRetry={onRetry} />;

  const inMine = (spec: SuggestedSpec) =>
    mineTags?.has(specTitle(t, spec).toLocaleLowerCase('tr')) ?? false;
  const deckRow = (d: DeckCard, description: string) => (
    <ListRow
      key={specHref(d.spec)}
      to={specHref(d.spec)}
      gutter="page"
      title={specTitle(t, d.spec)}
      description={description}
      meta={inMine(d.spec) ? t('deckHub.discover.inDeck') : undefined}
    />
  );
  const sizeLine = (d: DeckCard) =>
    t('deckHub.discover.deckPct', { words: nf.format(d.progress.total), pct: knownPct(d) });

  if (found)
    return found.length === 0 ? (
      <EmptyState
        title={t('deckHub.discover.noMatch')}
        description={t('deckHub.discover.noMatchBody')}
      />
    ) : (
      <ListGroup plain aria-label={t('deckHub.tabReady')}>
        {found.map((d) => deckRow(d, sizeLine(d)))}
      </ListGroup>
    );

  return (
    <div className="flex flex-col gap-10 pt-2">
      {view.featured && <Featured deck={view.featured} idx={data.idx} />}

      {view.forYou.length > 0 && (
        <section aria-labelledby="dc-foryou">
          <SectionHeader id="dc-foryou" title={t('deckHub.discover.forYou')} className={HEAD} />
          <ListGroup plain aria-labelledby="dc-foryou">
            {view.forYou.map((d) => deckRow(d, sizeLine(d)))}
          </ListGroup>
        </section>
      )}

      <section aria-labelledby="dc-top">
        <SectionHeader id="dc-top" title={t('deckHub.discover.top')} className={HEAD} />
        <ListGroup plain aria-labelledby="dc-top">
          {view.top.map((d) => deckRow(d, knownLeftLine(t, d.progress)))}
        </ListGroup>
      </section>

      <section aria-labelledby="dc-level">
        <SectionHeader id="dc-level" title={t('deckHub.discover.byLevel')} className={HEAD} />
        {/* Three in a row; two when large text needs the room. */}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(max(6rem,(100%-1.5rem)/3),1fr))] gap-3">
          {view.levels.map((d) => {
            const lv = (d.spec as { level: CefrLevel }).level;
            const mine = lv === data.level;
            return (
              <li key={lv}>
                <Card
                  as={Link}
                  to={specHref(d.spec)}
                  interactive
                  padding="none"
                  tone={mine ? 'accent' : 'default'}
                  className="flex h-full flex-col gap-1 px-4 py-4"
                >
                  <span className="sr-only">{specTitle(t, d.spec)}</span>
                  <span aria-hidden="true" className="font-serif text-heading text-ink">
                    {lv}
                  </span>
                  <span className="tabular text-meta text-fg-muted">
                    {t('deckHub.words', {
                      count: d.progress.total,
                      formatted: nf.format(d.progress.total),
                    })}
                  </span>
                  <span className="tabular text-meta text-fg-muted">
                    {t('deckHub.discover.known', { pct: knownPct(d) })}
                  </span>
                  {mine && (
                    <span className="text-meta font-semibold text-accent-text">
                      {t('deckHub.discover.yourLevel')}
                    </span>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      </section>

      <PosSection
        counts={view.pos}
        levelPos={view.levelPos}
        idx={data.idx}
        ambiguous={view.ambiguous}
      />

      {view.phrases.length > 0 && <PhraseSection groups={view.phrases} idx={data.idx} />}

      {ff && ffNotes && ff.words.length > 0 && (
        <section aria-labelledby="dc-ff">
          <SectionHeader id="dc-ff" title={t('deckHub.discover.falseFriends')} className={HEAD} />
          <ListGroup plain aria-labelledby="dc-ff">
            <ListRow
              to={specHref(ff.spec)}
              gutter="page"
              term
              title={[...new Set(ffNotes.map((n) => n.term))].slice(0, 3).join(', ')}
              description={t('deckHub.discover.falseFriendsBody', {
                term: ffNotes[0]!.term,
                meaning: ffNotes[0]!.content.en_meaning_tr,
                word: ffNotes[0]!.content.tr_word,
              })}
              meta={t('deckHub.discover.pairs', { count: ffNotes.length })}
            />
          </ListGroup>
        </section>
      )}
    </div>
  );
}

/** Section titles line up with the words of the rows under them. */
const HEAD = 'mb-1 px-2';

/** A few words of a deck, in the serif. */
const Words = ({ words }: { words: string[] }) => (
  <Term className="text-body text-fg-muted">{words.join(', ')}</Term>
);

/** Links to the per-level decks of a row above. */
function LevelLinks({ label, decks, className }: { label: string; decks: DeckCard[]; className?: string }) {
  const { t } = useTranslation();
  return (
    <ChipRow label={label} className={cn('mt-2', className)}>
      {decks.map((d) => (
        <Link
          key={specHref(d.spec)}
          to={specHref(d.spec)}
          className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'shrink-0 snap-start' })}
        >
          {specTitle(t, d.spec)}
        </Link>
      ))}
    </ChipRow>
  );
}

/** The featured deck for the learner's level: its name, a few words, how much is known. */
function Featured({ deck, idx }: { deck: DeckCard; idx: OwnedIndex }) {
  const { t } = useTranslation();
  const sample = deck.words.filter((w) => deckWordStatus(w, idx) === 'new').slice(0, 5);
  return (
    <section
      aria-labelledby="dc-featured"
      className="flex flex-col rounded-sheet bg-accent-soft px-6 py-7 sm:px-8"
    >
      <p className="text-ui text-fg-muted">{t('deckHub.discover.featured')}</p>
      <h2 id="dc-featured" className="mt-1 text-body font-semibold text-fg">
        {specTitle(t, deck.spec)}
      </h2>
      {sample.length > 0 && (
        <Term as="p" italic className="mt-2 text-lead text-fg">
          {sample.map((w) => w.lemma).join(', ')}
        </Term>
      )}
      <p className="mt-2 text-ui text-fg-muted">{knownLeftLine(t, deck.progress)}</p>
      <Link
        to={specHref(deck.spec)}
        className={buttonClasses({
          variant: 'primary',
          size: 'lg',
          className: 'mt-6 w-full sm:w-auto sm:self-start',
        })}
      >
        {t('deckHub.discover.inspect')}
      </Link>
    </section>
  );
}

function PosSection({
  counts,
  levelPos,
  idx,
  ambiguous,
}: {
  counts: Record<ContentPos, Record<CefrLevel, number>>;
  levelPos: DeckCard[];
  idx: OwnedIndex;
  /** Words listed under several parts of speech: not used as examples. */
  ambiguous: ReadonlySet<string>;
}) {
  const { t } = useTranslation();
  // Two words to show per part of speech: open words at the learner's level.
  const examples = useMemo(() => {
    const out = {} as Record<ContentPos, string[]>;
    for (const d of levelPos) {
      const pos = (d.spec as { pos: ContentPos }).pos;
      const clear = d.words.filter((w) => !ambiguous.has(w.lemma_norm));
      const open = clear.filter((w) => deckWordStatus(w, idx) === 'new');
      out[pos] = (open.length >= 2 ? open : clear).slice(0, 2).map((w) => w.lemma);
    }
    return out;
  }, [levelPos, idx, ambiguous]);
  return (
    <section aria-labelledby="dc-pos">
      <SectionHeader id="dc-pos" title={t('deckHub.discover.byPos')} className={HEAD} />
      <ListGroup plain aria-labelledby="dc-pos">
        {CONTENT_POS.map((pos) => {
          const spec: SuggestedSpec = { kind: 'pos', pos };
          const words = examples[pos] ?? [];
          return (
            <ListRow
              key={pos}
              to={specHref(spec)}
              gutter="page"
              title={specTitle(t, spec)}
              description={words.length > 0 ? <Words words={words} /> : undefined}
              meta={nf.format(CEFR.reduce((n, lv) => n + counts[pos][lv], 0))}
            />
          );
        })}
      </ListGroup>
      {levelPos.length > 0 && <LevelLinks label={t('deckHub.discover.byPos')} decks={levelPos} />}
    </section>
  );
}

/** "Kalıplar": one row per kind the bank has, with a few open examples, then a link per level. */
function PhraseSection({
  groups,
  idx,
}: {
  groups: { all: DeckCard; levels: DeckCard[] }[];
  idx: OwnedIndex;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="dc-phrases">
      <SectionHeader id="dc-phrases" title={t('deckHub.discover.phrases')} className={HEAD} />
      <ul className="flex flex-col gap-3">
        {groups.map(({ all, levels }) => {
          const open = all.words.filter((w) => deckWordStatus(w, idx) === 'new');
          const sample = (open.length >= 3 ? open : all.words).slice(0, 3).map((w) => w.lemma);
          return (
            <li key={specHref(all.spec)}>
              <ListRow
                to={specHref(all.spec)}
                gutter="page"
                title={specTitle(t, all.spec)}
                description={<Words words={sample} />}
                meta={nf.format(all.progress.total)}
              />
              {levels.length > 1 && (
                <LevelLinks label={specTitle(t, all.spec)} decks={levels} className="mt-0" />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The bank is empty: downloading, offline, failed or no backend. */
export function BankMissing({ download, onRetry }: { download: string; onRetry: () => void }) {
  const { t } = useTranslation();
  if (download === 'running')
    return (
      <p className="flex items-center gap-3 px-2 py-6 text-ui text-fg-muted" role="status">
        <Spinner />
        {t('deckHub.discover.loading')}
      </p>
    );
  return (
    <EmptyState
      title={t('wordBank.emptyTitle')}
      description={
        download === 'no_backend'
          ? t('wordBank.emptyNoBackend')
          : download === 'offline'
            ? t('wordBank.emptyOffline')
            : t('wordBank.emptyFailed')
      }
      action={
        download === 'no_backend' ? undefined : (
          <Button variant="secondary" onClick={onRetry}>
            {t('wordBank.retry')}
          </Button>
        )
      }
    />
  );
}
