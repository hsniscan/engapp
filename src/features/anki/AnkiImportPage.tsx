// /import/anki — "Anki dosyası (.apkg)": pick a file → summary, SM-2 warning and field mapping
// with a 3-note preview → import with progress → result and the optional "Sözlükle eşleştir".
// All rules live in src/domain/anki.ts and src/data/anki.ts; this screen only collects the
// user's choices.
import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { importAnkiPlan, listAnkiImports, logError, startAnkiEnrich } from '@/data';
import {
  isValidMapping,
  planAnkiImport,
  previewNote,
  summarizeAnki,
  type AnkiCollection,
  type AnkiFieldMapping,
  type AnkiMappings,
  type AnkiNoteTypeSummary,
  type AnkiSummary,
} from '@/domain/anki';
import type { AnkiImportCounts, AnkiImportRecord } from '@/domain/types';
import { useAuth } from '@/features/auth/session';
import { SignInNeeded } from '@/features/add/SignInNeeded';
import { AddFlowPage } from '@/features/add/ui';
import {
  Button,
  Card,
  Checkbox,
  ProgressBar,
  Select,
  Spinner,
  Term,
  buttonClasses,
  cn,
  toast,
} from '@/ui';
import { kickAnkiEnrich } from './enrichQueue';
import { AnkiReadFailure, MAX_APKG_BYTES, parseApkgFile, type AnkiReadError } from './parseApkg';

type State =
  | { phase: 'pick'; error?: { name: string; code: AnkiReadError | 'empty' } }
  | { phase: 'reading'; name: string }
  | { phase: 'review'; name: string; col: AnkiCollection; summary: AnkiSummary }
  | { phase: 'importing'; name: string; done: number; total: number }
  | { phase: 'done'; name: string; id: string; counts: AnkiImportCounts };

const MB = Math.round(MAX_APKG_BYTES / 1024 / 1024);
const n = (x: number) => x.toLocaleString('tr');

export function AnkiImportPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ phase: 'pick' });

  const read = async (file: File) => {
    setState({ phase: 'reading', name: file.name });
    try {
      const col = await parseApkgFile(file);
      const summary = summarizeAnki(col);
      if (summary.notes === 0)
        return setState({ phase: 'pick', error: { name: file.name, code: 'empty' } });
      setState({ phase: 'review', name: file.name, col, summary });
    } catch (e) {
      const code = e instanceof AnkiReadFailure ? e.code : 'unreadable';
      if (!(e instanceof AnkiReadFailure)) void logError(e, 'anki.read');
      setState({ phase: 'pick', error: { name: file.name, code } });
    }
  };

  const run = async (name: string, col: AnkiCollection, mappings: AnkiMappings) => {
    const plan = planAnkiImport(col, mappings, Date.now());
    setState({ phase: 'importing', name, done: 0, total: plan.notes.length });
    try {
      const res = await importAnkiPlan(plan, name, {
        onProgress: ({ done, total }) => setState({ phase: 'importing', name, done, total }),
      });
      setState({ phase: 'done', name, id: res.source_id, counts: res.counts });
    } catch (e) {
      void logError(e, 'anki.import');
      toast({ title: t('anki.errors.importFailed'), tone: 'danger' });
      setState({ phase: 'pick' });
    }
  };

  return (
    <AddFlowPage title={t('anki.title')} description={t('anki.description')}>
      <div className="flex flex-col gap-6">
        {state.phase === 'pick' && <PickStep error={state.error} onFile={(f) => void read(f)} />}
        {state.phase === 'reading' && (
          <div role="status" className="flex items-center gap-3 px-2">
            <Spinner size={20} />
            <p className="min-w-0 flex-1 truncate text-ui font-medium text-fg">
              {t('anki.reading', { name: state.name })}
            </p>
          </div>
        )}
        {state.phase === 'review' && (
          <ReviewStep
            name={state.name}
            summary={state.summary}
            onCancel={() => setState({ phase: 'pick' })}
            onImport={(m) => void run(state.name, state.col, m)}
          />
        )}
        {state.phase === 'importing' && (
          <div role="status" className="flex flex-col gap-3 px-2">
            <p className="truncate text-lead font-semibold text-fg">{state.name}</p>
            <ProgressBar
              value={state.done}
              max={Math.max(1, state.total)}
              label={t('a11y.progress')}
              valueText={t('anki.importing', { done: n(state.done), total: n(state.total) })}
            />
            <p className="tabular text-meta text-fg-muted">
              {t('anki.importing', { done: n(state.done), total: n(state.total) })}
            </p>
          </div>
        )}
        {state.phase === 'done' && (
          <DoneStep
            id={state.id}
            counts={state.counts}
            onAnother={() => setState({ phase: 'pick' })}
          />
        )}
        {(state.phase === 'pick' || state.phase === 'done') && (
          <PastImports hideId={state.phase === 'done' ? state.id : null} />
        )}
      </div>
    </AddFlowPage>
  );
}

// ------------------------------------------------------------------ pick

function PickStep({
  error,
  onFile,
}: {
  error?: { name: string; code: AnkiReadError | 'empty' };
  onFile: (f: File) => void;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const pick = (files: FileList | null) => {
    const f = files?.[0];
    if (f) onFile(f);
    if (inputRef.current) inputRef.current.value = '';
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files);
  };
  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-start gap-5 rounded-card px-6 py-7 transition-colors duration-(--duration-micro)',
          dragging ? 'bg-accent-soft' : 'bg-surface',
        )}
      >
        <p className="hidden font-serif text-word font-normal text-ink pointer-fine:block">
          {t('anki.pick.drop')}
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".apkg,.colpkg,application/octet-stream,application/zip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="anki-file"
          onChange={(e) => pick(e.target.files)}
        />
        <Button size="lg" wrap onClick={() => inputRef.current?.click()}>
          {t('anki.pick.button')}
        </Button>
        <p className="max-w-prose text-ui text-fg-muted">{t('anki.pick.hint', { mb: MB })}</p>
      </div>
      {error && (
        <p role="alert" className="px-2 text-ui wrap-anywhere text-danger-text">
          {error.name}: {t(`anki.errors.${error.code}`, { mb: MB })}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ review

function ReviewStep({
  name,
  summary,
  onCancel,
  onImport,
}: {
  name: string;
  summary: AnkiSummary;
  onCancel: () => void;
  onImport: (m: AnkiMappings) => void;
}) {
  const { t } = useTranslation();
  const importable = summary.noteTypes.filter((nt) => nt.mapping);
  const cloze = summary.noteTypes
    .filter((nt) => !nt.mapping)
    .reduce((s, nt) => s + nt.noteCount, 0);
  const [mappings, setMappings] = useState<AnkiMappings>(() =>
    Object.fromEntries(importable.map((nt) => [nt.id, nt.mapping])),
  );
  const [off, setOff] = useState<Set<string>>(new Set());
  const valid = (nt: AnkiNoteTypeSummary) => {
    const m = mappings[nt.id];
    return (
      !!m &&
      isValidMapping(
        { id: nt.id, name: nt.name, kind: nt.kind, fields: nt.fields, templates: [] },
        m,
      )
    );
  };
  const chosen = importable.filter((nt) => !off.has(nt.id));
  const total = chosen.reduce((s, nt) => s + nt.noteCount, 0);
  const ok = chosen.length > 0 && chosen.every(valid);

  const submit = () => {
    const out: AnkiMappings = {};
    for (const nt of summary.noteTypes)
      out[nt.id] = off.has(nt.id) ? null : (mappings[nt.id] ?? null);
    onImport(out);
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1 px-2">
        <p className="min-w-0 truncate text-meta text-fg-muted">{name}</p>
        <p className="text-lead font-semibold text-fg" data-testid="anki-summary">
          {t('anki.summary', {
            notes: n(summary.notes),
            cards: n(summary.cards),
            reviews: n(summary.reviews),
          })}
        </p>
        {summary.mediaFiles > 0 && (
          <p className="text-meta text-fg-muted">
            {t('anki.media', { count: summary.mediaFiles, n: n(summary.mediaFiles) })}
          </p>
        )}
      </div>

      <div role="note" className="flex flex-col gap-1 px-2">
        <p className="font-serif text-word font-normal text-ink">{t('anki.fsrs.title')}</p>
        <p className="text-ui text-fg-muted">{t('anki.fsrs.body')}</p>
      </div>

      <section aria-labelledby="anki-mapping" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 px-2">
          <h2 id="anki-mapping" className="font-serif text-word font-normal text-ink">
            {t('anki.mapping.title')}
          </h2>
          <p className="text-ui text-fg-muted">{t('anki.mapping.intro')}</p>
        </div>
        {importable.map((nt) => (
          <NoteTypeMapping
            key={nt.id}
            nt={nt}
            showToggle={importable.length > 1}
            included={!off.has(nt.id)}
            onIncluded={(v) =>
              setOff((s) => {
                const next = new Set(s);
                if (v) next.delete(nt.id);
                else next.add(nt.id);
                return next;
              })
            }
            mapping={mappings[nt.id]!}
            valid={valid(nt)}
            onMapping={(m) => setMappings((s) => ({ ...s, [nt.id]: m }))}
          />
        ))}
        {cloze > 0 && (
          <p className="px-2 text-ui text-fg-muted">
            {t('anki.mapping.cloze', { count: cloze, n: n(cloze) })}
          </p>
        )}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button size="lg" wrap disabled={!ok} onClick={submit}>
          {t('anki.submit', { count: total, n: n(total) })}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('anki.cancel')}
        </Button>
      </div>
    </div>
  );
}

function NoteTypeMapping({
  nt,
  showToggle,
  included,
  onIncluded,
  mapping,
  valid,
  onMapping,
}: {
  nt: AnkiNoteTypeSummary;
  showToggle: boolean;
  included: boolean;
  onIncluded: (v: boolean) => void;
  mapping: AnkiFieldMapping;
  valid: boolean;
  onMapping: (m: AnkiFieldMapping) => void;
}) {
  const { t } = useTranslation();
  const fieldOptions = nt.fields.map((f, i) => ({
    value: String(i),
    label: f || t('anki.mapping.unnamed', { n: i + 1 }),
  }));
  const previews = useMemo(
    () => (valid ? nt.samples.map((s) => previewNote(s, mapping)) : []),
    [nt.samples, mapping, valid],
  );
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-lead font-semibold break-words text-fg">{nt.name}</h3>
        <p className="text-meta text-fg-muted">
          {t('anki.mapping.notes', { count: nt.noteCount, n: n(nt.noteCount) })}
        </p>
      </div>
      {showToggle && (
        <Checkbox
          label={t('anki.mapping.include')}
          checked={included}
          onCheckedChange={(v) => onIncluded(v === true)}
        />
      )}
      {included && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label={t('anki.mapping.term')}
              options={fieldOptions}
              value={String(mapping.term)}
              onValueChange={(v) => onMapping({ ...mapping, term: Number(v) })}
            />
            <Select
              label={t('anki.mapping.meaning')}
              options={fieldOptions}
              value={String(mapping.meaning)}
              onValueChange={(v) => onMapping({ ...mapping, meaning: Number(v) })}
            />
            <Select
              label={t('anki.mapping.sentence')}
              optional
              options={[{ value: 'none', label: t('anki.mapping.none') }, ...fieldOptions]}
              value={mapping.sentence === null ? 'none' : String(mapping.sentence)}
              onValueChange={(v) =>
                onMapping({ ...mapping, sentence: v === 'none' ? null : Number(v) })
              }
            />
          </div>
          {!valid && (
            <p role="alert" className="text-meta text-danger-text">
              {t('anki.mapping.invalid')}
            </p>
          )}
          {previews.length > 0 && (
            <div className="flex flex-col gap-2">
              <h4 className="text-ui text-fg-muted">{t('anki.mapping.preview')}</h4>
              <ul className="flex flex-col divide-y divide-border" data-testid="anki-preview">
                {previews.map((p, i) => (
                  <li key={i} className="flex flex-col gap-0.5 py-3">
                    <p className="flex flex-wrap items-baseline gap-x-2 wrap-anywhere">
                      <Term>{p.term || t('anki.mapping.empty')}</Term>
                      <span className="text-ui text-fg">
                        {p.meaning || t('anki.mapping.empty')}
                      </span>
                    </p>
                    {p.sentence && (
                      <p lang="en" className="font-serif text-ui break-words text-fg-muted">
                        {p.sentence}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ result

function DoneStep({
  id,
  counts,
  onAnother,
}: {
  id: string;
  counts: AnkiImportCounts;
  onAnother: () => void;
}) {
  const { t } = useTranslation();
  const skipped = counts.skippedNoteType + counts.skippedEmpty;
  type Line =
    | 'created'
    | 'sensesAdded'
    | 'alreadyHad'
    | 'logs'
    | 'suspended'
    | 'sameInFile'
    | 'skipped'
    | 'ignored'
    | 'media';
  const lines: [Line, number][] = [
    ['created', counts.created],
    ['sensesAdded', counts.sensesAdded],
    ['alreadyHad', counts.alreadyHad],
    ['logs', counts.logs],
    ['suspended', counts.suspended],
    ['sameInFile', counts.sameInFile],
    ['skipped', skipped],
    ['ignored', counts.cardsIgnored + counts.cardsMerged],
    ['media', counts.media],
  ];
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3 px-2" role="status">
        <h2 className="font-serif text-sheet font-normal text-ink">{t('anki.done.title')}</h2>
        <ul className="flex flex-col gap-1 text-body text-fg" data-testid="anki-result">
          {lines
            .filter(([key, v]) => v > 0 || key === 'created')
            .map(([key, v]) => (
              <li key={key}>{t(`anki.done.${key}`, { count: v, n: n(v) })}</li>
            ))}
        </ul>
        <div className="-mx-2 flex flex-wrap gap-2 pt-4">
          <Link to="/library" className={buttonClasses({ variant: 'primary' })}>
            {t('anki.done.toLibrary')}
          </Link>
          <Button variant="secondary" onClick={onAnother}>
            {t('anki.done.another')}
          </Button>
        </div>
      </div>
      <EnrichCard id={id} />
    </div>
  );
}

function EnrichCard({ id }: { id: string }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const rec = useLiveQuery(
    () => listAnkiImports().then((all) => all.find((r) => r.id === id) ?? null),
    [id],
  );
  const [busy, setBusy] = useState(false);
  if (!rec || rec.note_ids.length === 0) return null;
  const start = async () => {
    setBusy(true);
    try {
      await startAnkiEnrich(id);
      kickAnkiEnrich();
    } catch (e) {
      void logError(e, 'anki.enrich.start');
      toast({ title: t('anki.errors.importFailed'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="flex flex-col gap-3" aria-labelledby="anki-enrich">
      <h2 id="anki-enrich" className="font-serif text-word font-normal text-ink">
        {t('anki.enrich.title')}
      </h2>
      <p className="text-ui text-fg-muted">{t('anki.enrich.body')}</p>
      {rec.enrich.status === 'off' ? (
        auth.status === 'signed_in' ? (
          <>
            <p className="text-meta text-fg-muted">{t('anki.enrich.quota')}</p>
            <Button
              variant="tonal"
              className="self-start"
              loading={busy}
              onClick={() => void start()}
            >
              {t('anki.enrich.start')}
            </Button>
          </>
        ) : (
          <SignInNeeded title={t('anki.enrich.signIn')} testId="anki-enrich-signin" />
        )
      ) : (
        <EnrichStatus rec={rec} />
      )}
    </Card>
  );
}

function EnrichStatus({ rec }: { rec: AnkiImportRecord }) {
  const { t } = useTranslation();
  const e = rec.enrich;
  const done = e.matched + e.term_only + e.unmatched;
  const total = done + e.pending.length;
  if (e.status === 'done')
    return (
      <p role="status" className="text-meta text-fg">
        {t('anki.enrich.done', {
          matched: n(e.matched),
          termOnly: n(e.term_only),
          unmatched: n(e.unmatched),
        })}
      </p>
    );
  const text =
    e.status === 'paused'
      ? e.error === 'daily_limit'
        ? t('anki.enrich.paused', { done: n(done), total: n(total) })
        : t('anki.enrich.pausedRetry', { done: n(done), total: n(total) })
      : t('anki.enrich.running', { done: n(done), total: n(total) });
  return (
    <div role="status" className="flex flex-col gap-2">
      <ProgressBar
        value={done}
        max={Math.max(1, total)}
        label={t('anki.enrich.title')}
        valueText={text}
      />
      <p className="tabular text-meta text-fg-muted">{text}</p>
    </div>
  );
}

function PastImports({ hideId }: { hideId: string | null }) {
  const { t } = useTranslation();
  const all = useLiveQuery(() => listAnkiImports(), []) ?? [];
  const rows = all.filter((r) => r.id !== hideId);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="anki-history" className="flex flex-col gap-3">
      <h2 id="anki-history" className="px-2 font-serif text-word font-normal text-ink">
        {t('anki.history.title')}
      </h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.id} className="px-2">
            <div className="flex flex-col gap-1">
              <p className="min-w-0 text-body font-semibold wrap-anywhere text-fg">{r.file_name}</p>
              <p className="text-meta text-fg-muted">
                {t('anki.history.words', { count: r.note_ids.length, n: n(r.note_ids.length) })}
              </p>
              {r.enrich.status !== 'off' && <EnrichStatus rec={r} />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
