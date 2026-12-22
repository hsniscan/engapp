// Benim (Kelimeler, ADR 0092): the user's words as one plain list — the word, its meaning and
// its stage in a word. Decks, filters, sorting, selection and the organising tools wait behind
// one quiet row; everything about a single word is in its sheet (tap the row). The filters live
// in the URL (libraryFilter.ts); ?deck=<id> narrows the list to one deck; ?note=<id> opens the
// word sheet (&edit=1 in edit mode). Bulk actions: data/wordActions.ts, ADR 0063.
import { useLiveQuery } from 'dexie-react-hooks';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  db,
  getDeckNoteIds,
  getThemePreview,
  listTags,
  bulkSetSuspended,
  bulkSoftDeleteNotes,
  logError,
  markNotesKnown,
  restoreNotes,
  setSuspended,
  undoMarkNotesKnown,
} from '@/data';
import { scanCount, scanWhere } from '@/data/scan';
import { CEFR, noteLevel } from '@/domain/level';
import { WORD_STAGES, type WordStage } from '@/domain/stages';
import { MIN_THEME_WORDS } from '@/domain/themes';
import type { CardType } from '@/domain/types';
import { openAddSheet } from '@/features/add/addSheetStore';
import { nf, openImportSheet } from '@/features/decks/deckUi';
import { DecksSheet } from '@/features/decks/DecksSheet';
import { ChipCount } from '@/features/decks/parts';
import { TagSheet } from '@/features/decks/TagSheet';
import { TagsDialog } from '@/features/decks/TagsDialog';
import { useLevelData } from '@/features/levels/useLevelData';
import { MissingTurkishDialog, MissingTurkishNote } from '@/features/parts/MissingTurkish';
import {
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogClose,
  DropdownMenu,
  EmptyState,
  IconButton,
  Select,
  Skeleton,
  Switch,
  buttonClasses,
  cn,
  toast,
} from '@/ui';
import { ConfirmDialog } from './ConfirmDialog';
import {
  activeFilterCount,
  buildRows,
  EMPTY_FILTERS,
  filterRows,
  filtersFromParams,
  senseText,
  writeFilters,
  type LevelFilter,
  type LibraryFilters,
  type LibraryRow,
  type SortOrder,
  rowStage,
} from './libraryFilter';
import { cardTypeLabel } from './labels';
import { NoteDetailSheet } from './NoteDetailSheet';

const PAGE_SIZE = 60;

/**
 * Live notes with their senses, cards and levels, grouped. One pass over three tables plus the
 * cached lexicon rows (~5 ms for 1,000 notes); levels fill in once the level file has loaded.
 */
function useLibraryRows(): LibraryRow[] | undefined {
  const raw = useLiveQuery(async () => {
    const [notes, senses, cards] = await Promise.all([
      scanWhere(db.notes, (n) => n.deleted_at === null),
      scanWhere(db.senses, (s) => s.deleted_at === null),
      scanWhere(db.cards, (c) => c.deleted_at === null),
    ]);
    const ids = [...new Set(senses.map((s) => s.lexicon_sense_id).filter((x): x is string => !!x))];
    const lex = (await db.lexicon_cache.bulkGet(ids)).filter((r) => !!r);
    return { notes, senses, cards, lexicon: new Map(lex.map((r) => [r.id, r])) };
  }, []);
  const levelData = useLevelData();
  return useMemo(() => {
    if (!raw) return undefined;
    const lexOf = (id: string) => raw.lexicon.get(id);
    return buildRows(raw.notes, raw.senses, raw.cards, (note, ss) =>
      noteLevel(note, ss, lexOf, levelData),
    );
  }, [raw, levelData]);
}

const isSuspendedRow = (r: LibraryRow) => r.cards.length > 0 && r.suspendedCards === r.cards.length;

/** What the list is narrowed to, in the user's words: "Öğreniyorsun, B1, #iş". */
function describeFilters(t: TFunction, f: LibraryFilters): string {
  return [
    f.state !== 'all' && t(`library.stageWord.${f.state}`),
    f.suspended === 'suspended' && t('library.stageWord.suspended'),
    f.suspended === 'active' && t('library.filter.noSuspended'),
    f.level !== 'all' && (f.level === 'none' ? t('library.filter.levelUnknown') : f.level),
    f.tag && `#${f.tag}`,
    f.type !== 'all' && cardTypeLabel(t, f.type),
    f.dup && t('library.filter.dupOnly'),
  ]
    .filter(Boolean)
    .join(', ');
}

export interface WordsPanelProps {
  /** The search text of the screen's field (already deferred). */
  q: string;
  onClearSearch: () => void;
  /** "Bankada ara": the same text in the word bank. */
  onSearchBank: () => void;
}

export function WordsPanel({ q, onClearSearch, onSearchBank }: WordsPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const openNoteId = params.get('note');
  const openInEdit = params.get('edit') === '1';
  const rows = useLibraryRows();
  // Smart decks (v0.2 İP8): ?deck=<id> narrows the list to the deck.
  const deckId = params.get('deck');
  // Deck membership uses levels from the level file once it has loaded (levelData).
  const levelData = useLevelData();
  const deckIds = useLiveQuery(
    async () => ({ id: deckId, ids: deckId ? await getDeckNoteIds(deckId) : null }),
    [deckId, levelData],
  );
  const activeDeck = useLiveQuery(async () => {
    const d = deckId ? await db.decks.get(deckId) : undefined;
    return d && d.deleted_at === null ? d : null;
  }, [deckId]);
  const deckCount = useLiveQuery(() => scanCount(db.decks, (d) => d.deleted_at === null), []);
  const themesPending = useLiveQuery(async () => !!(await getThemePreview()), []);
  const [decksOpen, setDecksOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);

  const setFilters = useCallback(
    (patch: Partial<LibraryFilters>) =>
      setParams((p) => writeFilters(p, { ...filtersFromParams(p), ...patch }), { replace: true }),
    [setParams],
  );
  const effective = useMemo(() => ({ ...filters, q }), [filters, q]);
  const deckReady = !deckId || deckIds?.id === deckId;
  const deckFilterIds = deckId && deckIds?.id === deckId ? deckIds.ids : undefined;
  const inDeck = useCallback(
    (list: LibraryRow[]) => {
      if (!deckId) return list;
      if (!deckFilterIds) return []; // loading, or a deck this version cannot evaluate
      return list.filter((r) => deckFilterIds.has(r.note.id));
    },
    [deckId, deckFilterIds],
  );
  const filtered = useMemo(
    () => inDeck(rows ? filterRows(rows, effective) : []),
    [rows, effective, inDeck],
  );

  // Paging: render 60 rows, add more when the sentinel scrolls into view (or the button is pressed).
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Keyed on the filter values only: opening a word (?note=) must not reset the paging and
  // the scroll position underneath the sheet.
  const filterKey = JSON.stringify([effective, deckId]);
  const [limitFor, setLimitFor] = useState(filterKey);
  if (limitFor !== filterKey) {
    // New search or filter: start again from the first page.
    setLimitFor(filterKey);
    setLimit(PAGE_SIZE);
  }
  const sentinel = useRef<HTMLDivElement>(null);
  const more = filtered.length > limit;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE_SIZE);
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, limit]);
  const visible = filtered.slice(0, limit);

  // Selection mode ("Kelime seç" in the menu). Ids of notes deleted elsewhere drop out.
  const [selecting, setSelecting] = useState(false);
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  const selected = useMemo(() => {
    if (!rows || rawSelected.size === 0) return rawSelected;
    const live = new Set(rows.map((r) => r.note.id));
    return [...rawSelected].every((id) => live.has(id))
      ? rawSelected
      : new Set([...rawSelected].filter((id) => live.has(id)));
  }, [rows, rawSelected]);
  const toggle = useCallback(
    (id: string) =>
      setSelected((s) => {
        const n = new Set(s);
        if (!n.delete(id)) n.add(id);
        return n;
      }),
    [setSelected],
  );
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const allVisibleSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.note.id));
  const someSelected = filtered.some((r) => selected.has(r.note.id));

  const openNote = useCallback(
    (id: string | null) =>
      setParams((p) => {
        if (id) p.set('note', id);
        else p.delete('note');
        p.delete('edit');
        return p;
      }),
    [setParams],
  );
  const closeNote = useCallback(() => openNote(null), [openNote]);

  const filterCount = activeFilterCount(filters);
  const searching = q.trim() !== '';
  const narrowed = filterCount > 0 || searching || !!deckId;
  const clearAll = () => {
    onClearSearch();
    setParams(
      (p) => {
        p.delete('deck');
        return writeFilters(p, { ...EMPTY_FILTERS, sort: filters.sort });
      },
      { replace: true },
    );
  };

  const sheets = (
    <>
      <DecksSheet open={decksOpen} onOpenChange={setDecksOpen} />
      <TagsDialog open={tagsOpen} onOpenChange={setTagsOpen} />
      <MissingTurkishDialog open={missingOpen} onOpenChange={setMissingOpen} />
      <NoteDetailSheet noteId={openNoteId} startInEdit={openInEdit} onClose={closeNote} />
    </>
  );

  if (rows === undefined || !deckReady)
    return (
      <div aria-busy="true" className="flex flex-col gap-3 px-2 pt-4">
        <Skeleton lines={8} />
      </div>
    );

  if (rows.length === 0 && !deckId)
    return (
      <>
        <EmptyState
          title={t('library.empty')}
          description={t('library.emptyHint')}
          action={<Button onClick={() => openAddSheet('word')}>{t('library.emptyAdd')}</Button>}
        />
        {/* Decks can outlive their words: they stay reachable. */}
        {!!deckCount && (
          <Button variant="ghost" size="sm" onClick={() => setDecksOpen(true)}>
            {t('deckHub.mine.decksCount', { count: deckCount })}
          </Button>
        )}
        {sheets}
      </>
    );

  return (
    <div className="flex flex-col">
      {selecting ? (
        <div className="flex min-h-11 items-center justify-between gap-3 pr-0 pl-2">
          <Checkbox
            label={t('library.selectAll')}
            checked={allVisibleSelected ? true : someSelected ? 'indeterminate' : false}
            onCheckedChange={(v) =>
              setSelected((s) => {
                const n = new Set(s);
                for (const r of filtered) {
                  if (v === true) n.add(r.note.id);
                  else n.delete(r.note.id);
                }
                return n;
              })
            }
            disabled={filtered.length === 0}
          />
          <Button variant="ghost" size="sm" onClick={stopSelecting}>
            {t('common.done')}
          </Button>
        </div>
      ) : (
        <div className="flex min-h-11 items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            trailingIcon="chevron-right"
            className="-ml-2"
            aria-haspopup="dialog"
            onClick={() => setDecksOpen(true)}
          >
            {deckCount
              ? t('deckHub.mine.decksCount', { count: deckCount })
              : t('deckHub.mine.decks')}
          </Button>
          <div className="-mr-1.5 flex items-center">
            <FilterSheet
              rows={rows}
              inDeck={inDeck}
              filters={effective}
              onChange={setFilters}
              count={filterCount}
            />
            <DropdownMenu
              label={t('library.more')}
              trigger={<IconButton icon="more" label={t('library.more')} />}
              items={[
                {
                  label: t('library.selectWords'),
                  disabled: filtered.length === 0,
                  onSelect: () => setSelecting(true),
                },
                { label: t('deckHub.mine.tags'), onSelect: () => setTagsOpen(true) },
                // Grouping needs a few words to group (unless a preview waits).
                ...(themesPending || rows.length >= MIN_THEME_WORDS
                  ? [
                      {
                        label: themesPending
                          ? t('deckHub.mine.themesPending')
                          : t('deckHub.mine.themes'),
                        onSelect: () => void navigate('/decks/themes'),
                      },
                    ]
                  : []),
                { label: t('missingTr.menu'), onSelect: () => setMissingOpen(true) },
                { label: t('deckHub.mine.importTitle'), onSelect: openImportSheet },
              ]}
            />
          </div>
        </div>
      )}

      {!selecting && !narrowed && <MissingTurkishNote />}

      {/* What the list shows now, only when it is not simply every word. */}
      <div aria-live="polite">
        {narrowed && filtered.length > 0 && (
          <p className="px-2 pt-1 text-meta text-fg-muted">
            {[
              t('library.showing', { count: filtered.length, shown: nf.format(filtered.length) }),
              activeDeck && t('library.inDeck', { name: activeDeck.name }),
              describeFilters(t, filters),
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        )}
      </div>
      {(filterCount > 0 || deckId) && filtered.length > 0 && (
        <div className="-ml-2 flex flex-wrap">
          {activeDeck && (
            <Link
              to={`/decks/${encodeURIComponent(activeDeck.id)}`}
              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            >
              {t('library.deckOpen')}
            </Link>
          )}
          <Button variant="ghost" size="sm" onClick={clearAll}>
            {t('library.showAll')}
          </Button>
        </div>
      )}

      {deckId && deckIds?.ids === null && activeDeck ? (
        <EmptyState
          title={activeDeck.name}
          description={t('library.decks.unsupported')}
          action={
            <Button variant="secondary" onClick={clearAll}>
              {t('library.showAll')}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t('library.noMatch')}
          description={
            searching && filterCount === 0 && !deckId
              ? t('library.noMatchBank')
              : t('library.noMatchHint')
          }
          action={
            searching && filterCount === 0 && !deckId ? (
              <Button variant="secondary" onClick={onSearchBank}>
                {t('library.searchBank')}
              </Button>
            ) : (
              <Button variant="secondary" onClick={clearAll}>
                {t('library.showAll')}
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul aria-label={t('library.listLabel')} className="mt-1 divide-y divide-border">
            {visible.map((r) => (
              <NoteRow
                key={r.note.id}
                row={r}
                showLevel={filters.sort === 'level' || filters.sort === 'level_desc'}
                selected={selected.has(r.note.id)}
                selecting={selecting}
                onToggle={toggle}
                onOpen={openNote}
              />
            ))}
          </ul>
          {more && (
            <div ref={sentinel} className="flex justify-center p-3">
              <Button variant="ghost" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                {t('library.showMore', { count: filtered.length - limit })}
              </Button>
            </div>
          )}
        </>
      )}

      {selecting && <BulkBar rows={filtered} selected={selected} onClear={stopSelecting} />}
      {sheets}
    </div>
  );
}

/** One word: a tap opens its sheet, or marks it in selection mode. */
const NoteRow = memo(function NoteRow({
  row,
  showLevel,
  selected,
  selecting,
  onToggle,
  onOpen,
}: {
  row: LibraryRow;
  /** The level beside the stage, while the list is sorted by it. */
  showLevel: boolean;
  selected: boolean;
  selecting: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { note, senses } = row;
  const stage = isSuspendedRow(row) ? 'suspended' : rowStage(row);
  const notes = [
    stage !== 'suspended' &&
      row.suspendedCards > 0 &&
      t('cards.partlySuspended', { count: row.suspendedCards }),
    note.possible_duplicate && t('cards.possibleDuplicate'),
  ].filter(Boolean);
  const body = (
    // With very large text the stage takes its own line instead of squeezing the word.
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5">
      <span className="flex min-w-[min(100%,7.5rem)] flex-1 flex-col gap-0.5">
        <span lang="en" className="wrap-break-word font-serif text-word text-ink">
          {note.term}
        </span>
        <span className="line-clamp-2 text-ui text-fg-muted">
          {senses.length ? senses.map(senseText).join(', ') : t('library.noSenses')}
        </span>
        {notes.length > 0 && <span className="text-meta text-fg-subtle">{notes.join(', ')}</span>}
      </span>
      <span className="shrink-0 text-right text-ui text-fg-muted">
        {[showLevel && row.level?.cefr, stage && t(`library.stageWord.${stage}`)]
          .filter(Boolean)
          .join(', ')}
      </span>
    </span>
  );
  const rowClass =
    'flex min-h-18 w-full min-w-0 items-center gap-4 px-2 py-2.5 text-left transition-colors duration-(--duration-micro) hover:bg-hover';
  return (
    <li className="[contain-intrinsic-size:auto_72px] [content-visibility:auto]">
      {selecting ? (
        // The checkbox is the control; a tap anywhere on the row does the same.
        <div
          className={cn(rowClass, 'cursor-pointer', selected && 'bg-surface')}
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest('button, label')) onToggle(note.id);
          }}
        >
          <Checkbox
            hideLabel
            label={t('library.selectNote', { term: note.term })}
            checked={selected}
            onCheckedChange={() => onToggle(note.id)}
          />
          {body}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onOpen(note.id)}
          className={cn(rowClass, 'focus-visible:outline-offset-[-2px]')}
        >
          {body}
        </button>
      )}
    </li>
  );
});

const ANY_TAG = '__any';

/** "Süz ve sırala": the stages with their counts, then order, level, tag and the rarer ones. */
function FilterSheet({
  rows,
  inDeck,
  count,
  filters,
  onChange,
}: {
  rows: LibraryRow[];
  inDeck: (list: LibraryRow[]) => LibraryRow[];
  count: number;
  filters: LibraryFilters;
  onChange: (patch: Partial<LibraryFilters>) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t('library.filter.title');
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={label}
      trigger={
        <IconButton
          icon="filter"
          variant={count > 0 ? 'tonal' : 'ghost'}
          label={count > 0 ? `${label}, ${t('library.filter.activeSr', { count })}` : label}
        />
      }
      footer={
        <>
          <Button
            variant="ghost"
            disabled={count === 0}
            onClick={() =>
              onChange({
                type: 'all',
                state: 'all',
                suspended: 'all',
                tag: '',
                dup: false,
                level: 'all',
              })
            }
          >
            {t('library.filter.reset')}
          </Button>
          <DialogClose asChild>
            <Button>{t('common.done')}</Button>
          </DialogClose>
        </>
      }
    >
      {open && <FilterForm rows={rows} inDeck={inDeck} filters={filters} onChange={onChange} />}
    </Dialog>
  );
}

function FilterForm({
  rows,
  inDeck,
  filters,
  onChange,
}: {
  rows: LibraryRow[];
  inDeck: (list: LibraryRow[]) => LibraryRow[];
  filters: LibraryFilters;
  onChange: (patch: Partial<LibraryFilters>) => void;
}) {
  const { t } = useTranslation();
  const tagList = useLiveQuery(() => listTags(), []);
  const tags = useMemo(
    () => (tagList ?? []).map((x) => x.tag).sort((a, b) => a.localeCompare(b, 'tr')),
    [tagList],
  );
  const hasDuplicates = useMemo(() => rows.some((r) => r.note.possible_duplicate), [rows]);
  // Counts on the stage chips: everything the other filters let through.
  const counts = useMemo(() => {
    const base = inDeck(filterRows(rows, { ...filters, state: 'all', suspended: 'all' }));
    const c: Record<WordStage | 'all' | 'suspended', number> = {
      all: base.length,
      suspended: 0,
      new: 0,
      learning: 0,
      consolidating: 0,
      learned: 0,
      mastered: 0,
    };
    for (const r of base) {
      const s = rowStage(r);
      if (s) c[s]++;
      if (isSuspendedRow(r)) c.suspended++;
    }
    return c;
  }, [rows, filters, inDeck]);
  const current = filters.suspended === 'suspended' ? 'suspended' : filters.state;
  const choices: (WordStage | 'all' | 'suspended')[] = [
    'all',
    ...WORD_STAGES,
    ...(counts.suspended > 0 || current === 'suspended' ? (['suspended'] as const) : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label={t('library.filter.state')} className="flex flex-wrap gap-2">
        {choices.map((k) => (
          <Chip
            key={k}
            selected={current === k}
            onClick={() =>
              onChange(
                k === 'all' || current === k
                  ? { state: 'all', suspended: 'all' }
                  : k === 'suspended'
                    ? { state: 'all', suspended: 'suspended' }
                    : { state: k, suspended: 'all' },
              )
            }
          >
            <ChipCount
              label={k === 'all' ? t('library.filter.allChip') : t(`library.stageWord.${k}`)}
              count={counts[k]}
              selected={current === k}
            />
          </Chip>
        ))}
      </div>
      <Select
        label={t('library.filter.sort')}
        value={filters.sort}
        onValueChange={(v) => onChange({ sort: v as SortOrder })}
        options={[
          { value: 'new', label: t('library.filter.sortNew') },
          { value: 'az', label: t('library.filter.sortAz') },
          { value: 'level', label: t('library.filter.sortLevel') },
          { value: 'level_desc', label: t('library.filter.sortLevelDesc') },
        ]}
      />
      <Select
        label={t('library.filter.level')}
        value={filters.level}
        onValueChange={(v) => onChange({ level: v as LevelFilter })}
        options={[
          { value: 'all', label: t('library.filter.allLevels') },
          ...CEFR.map((l) => ({ value: l, label: `${l}, ${t(`settings.levels.${l}`)}` })),
          { value: 'none', label: t('library.filter.levelUnknown') },
        ]}
      />
      {(tags.length > 0 || filters.tag) && (
        <Select
          label={t('library.filter.tag')}
          value={filters.tag || ANY_TAG}
          onValueChange={(v) => onChange({ tag: v === ANY_TAG ? '' : v })}
          options={[
            { value: ANY_TAG, label: t('library.filter.anyTag') },
            ...tags.map((x) => ({ value: x, label: `#${x}` })),
          ]}
        />
      )}
      <Select
        label={t('library.filter.type')}
        value={filters.type}
        onValueChange={(v) => onChange({ type: v as CardType | 'all' })}
        options={[
          { value: 'all', label: t('library.filter.allTypes') },
          { value: 'recognition', label: t('cards.cardType.recognition') },
          { value: 'production', label: t('cards.cardType.production') },
          { value: 'cloze', label: t('cards.cardType.cloze') },
        ]}
      />
      {(counts.suspended > 0 || filters.suspended === 'active') && (
        <Switch
          label={t('library.filter.hideSuspended')}
          checked={filters.suspended === 'active'}
          onCheckedChange={(v) => onChange({ suspended: v ? 'active' : 'all' })}
        />
      )}
      {(hasDuplicates || filters.dup) && (
        <Switch
          label={t('library.filter.dupOnly')}
          description={t('library.filter.dupHint')}
          checked={filters.dup}
          onCheckedChange={(v) => onChange({ dup: v })}
        />
      )}
    </div>
  );
}

/**
 * Sticky action bar for the selected words. Sits above the phone tab bar. Before the first tick
 * it is there but hidden, so its place under the last row is free from the start (whatever its
 * height: with large text the actions take a second line).
 */
function BulkBar({
  rows,
  selected,
  onClear,
}: {
  /** The rows the current filter shows: an action never touches a selected row it hides. */
  rows: LibraryRow[];
  selected: Set<string>;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const chosen = rows.filter((r) => selected.has(r.note.id));
  const allSuspended = chosen.length > 0 && chosen.every(isSuspendedRow);
  const n = chosen.length;
  // The confirm dialog keeps the count it opened with (rows leave the list while it works).
  const [frozenN, setFrozenN] = useState(n);

  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setProgress(null);
    try {
      return await fn();
    } catch (e) {
      void logError(e, 'Library.bulk');
      toast({ title: t('library.bulk.failed'), tone: 'danger' });
      return undefined;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const onProgress = (done: number, total: number) => setProgress({ done, total });

  const suspend = async (on: boolean) => {
    const ids = chosen.map((r) => r.note.id);
    const count = ids.length;
    const changed = await run(() => bulkSetSuspended(ids, on, { onProgress }));
    if (changed)
      toast.undo({
        title: on
          ? t('library.bulk.suspended', { count })
          : t('library.bulk.unsuspended', { count }),
        undoLabel: t('ui.undo'),
        // Only the cards this changed: a word that already slept stays asleep.
        onUndo: () =>
          void setSuspended({ card_ids: changed }, !on).catch((e) =>
            logError(e, 'Library.bulkUndo'),
          ),
      });
  };

  const markKnown = async () => {
    const res = await run(() => markNotesKnown(chosen.map((r) => r.note.id)));
    if (!res) return;
    onClear();
    toast.undo({
      title: t('library.bulk.known', { count: res.ids.length }),
      undoLabel: t('ui.undo'),
      onUndo: () => void undoMarkNotesKnown(res).catch((e) => logError(e, 'Library.knownUndo')),
    });
  };

  // While the bar floats over the list, keyboard focus scrolls rows clear of it.
  const shown = selected.size > 0;
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!shown || !el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--floating-bar', `${el.offsetHeight + 16}px`);
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--floating-bar');
    };
  }, [shown]);

  // A sticky bar cannot rise above the panel's top, and on a short phone with large text there is
  // less room under that than the bar is high: its end stayed under the tab bar until the list was
  // scrolled. The empty margin and the negative one let it rise further; they add 1rem in all.
  return (
    <>
      <div aria-hidden="true" className="mb-52" />
      <div className="pointer-events-none sticky bottom-[calc(var(--nav-height)+var(--nav-fab-rise)+env(safe-area-inset-bottom)+0.5rem)] z-20 -mt-48 flex justify-center md:bottom-4">
        <div
          ref={bar}
          role="region"
          aria-label={t('library.bulk.label')}
          aria-busy={busy}
          aria-hidden={!shown || undefined}
          className={cn(
            'flex w-full max-w-xl flex-wrap items-center gap-1 rounded-4xl bg-surface-raised py-1.5 pr-2 pl-1.5 shadow-overlay',
            shown ? 'pointer-events-auto animate-pop-in' : 'invisible',
          )}
        >
          {/* One line at normal text size; larger text puts what does not fit on a second one. */}
          <div className="flex flex-auto items-center">
            <IconButton
              icon="x"
              label={t('library.bulk.clear')}
              onClick={onClear}
              disabled={busy}
            />
            <p
              className="tabular text-ui font-semibold whitespace-nowrap text-fg"
              aria-live="polite"
            >
              {progress ? (
                t('library.bulk.progress', { done: progress.done, total: progress.total })
              ) : (
                <>
                  {/* Phones: "2 seçili" fits beside the actions; the full sentence is still read. */}
                  <span aria-hidden="true" className="sm:hidden">
                    {t('library.bulk.countShort', { count: n })}
                  </span>
                  <span className="max-sm:sr-only">{t('library.bulk.count', { count: n })}</span>
                </>
              )}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || n === 0}
            onClick={() => setTagging(true)}
          >
            {t('library.bulk.tag')}
          </Button>
          <div className="ml-auto flex items-center">
            <IconButton
              icon="check"
              label={t('library.bulk.markKnown')}
              disabled={busy || n === 0}
              onClick={() => void markKnown()}
            />
            <IconButton
              icon={allSuspended ? 'refresh' : 'pause'}
              label={allSuspended ? t('library.bulk.unsuspend') : t('common.suspend')}
              disabled={busy || n === 0}
              onClick={() => void suspend(!allSuspended)}
            />
            <IconButton
              icon="trash"
              label={t('library.bulk.delete', { count: n })}
              onClick={() => {
                setFrozenN(n);
                setConfirm(true);
              }}
              disabled={busy || n === 0}
              className="hover:text-danger-text"
            />
          </div>
          {!progress && selected.size > n && (
            <p className="basis-full px-4 pb-1 text-caption font-normal text-fg-muted">
              {t('library.bulk.hidden', { count: selected.size - n })}
            </p>
          )}
        </div>
        <TagSheet open={tagging} onOpenChange={setTagging} notes={chosen.map((r) => r.note)} />
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title={t('library.bulk.confirmTitle', { count: frozenN })}
          description={
            progress
              ? t('library.bulk.progress', { done: progress.done, total: progress.total })
              : t('library.deleteBody')
          }
          confirmLabel={t('common.delete')}
          busy={busy}
          onConfirm={async () => {
            const ids = chosen.map((r) => r.note.id);
            const res = await run(() => bulkSoftDeleteNotes(ids, { onProgress }));
            setConfirm(false);
            if (!res) return;
            onClear();
            toast.undo({
              title: t('library.bulk.deleted', { count: res.ids.length }),
              undoLabel: t('ui.undo'),
              onUndo: () =>
                void restoreNotes(res.ids, res.at).catch((e) => logError(e, 'Library.deleteUndo')),
            });
          }}
        />
      </div>
    </>
  );
}
