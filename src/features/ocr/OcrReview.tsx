// "Okunan metni kontrol et" (docs/decisions/0045-ocr.md): the recognised lines, each a toggle
// (tap to take it out of the text or back in) with a pencil to fix a misread word. Lines the
// engine was unsure of are marked, and the whole photo gets a warning when it read poorly. The
// text that leaves this screen is rebuilt by the pure `rebuildText` (src/domain/ocr.ts).
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isLowConfidence, ocrQuality, rebuildText, type ReviewLine } from '@/domain/ocr';
import { Button, Icon, IconButton, cn } from '@/ui';
import { countWords } from '@/features/share/route';
import { ExtractSignIn } from '@/features/add/CaptureActions';
import { AddFlowPage, StickyBar } from '@/features/add/ui';
import { useAuth } from '@/features/auth/session';

/** A printed line is far shorter; the cap only stops a runaway paste. */
const MAX_LINE_CHARS = 500;

export interface OcrReviewProps {
  initialLines: ReviewLine[];
  /** Object URL of the photo, shown on demand to compare against. */
  photoUrl?: string | null;
  onOpenReader: (text: string) => Promise<void> | void;
  /** Absent for guests: word extraction needs an account (the screen says so instead). */
  onExtract?: (text: string) => Promise<void> | void;
  onRetake: () => void;
}

function LineRow({
  line,
  index,
  editing,
  onToggle,
  onEdit,
  onChange,
  onDone,
}: {
  line: ReviewLine;
  index: number;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const low = isLowConfidence(line);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (editing) {
    const key = (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        onDone();
      }
    };
    return (
      <div className="flex items-center gap-2 py-1">
        <label htmlFor={inputId} className="sr-only">
          {t('ocr.editLabel')} {index + 1}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          lang="en"
          value={line.text}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={key}
          onBlur={onDone}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={MAX_LINE_CHARS}
          className="h-12 min-w-0 flex-1 rounded-control bg-field px-5 font-serif text-lead text-fg"
        />
        <Button
          size="sm"
          variant="secondary"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onDone}
        >
          {t('ocr.doneEdit')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-1 pr-1">
      <button
        type="button"
        aria-pressed={line.included}
        onClick={onToggle}
        data-testid="ocr-line"
        className="flex min-h-12 min-w-0 flex-1 items-start gap-3 rounded-md px-2 py-2.5 text-left transition-colors duration-(--duration-micro) hover:bg-hover"
      >
        <span
          aria-hidden="true"
          className={cn(
            'mt-1 flex size-5 shrink-0 items-center justify-center rounded-xs border',
            line.included
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border-strong bg-surface',
          )}
        >
          {line.included && <Icon name="check" size={14} strokeWidth={2.6} />}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span
            lang="en"
            className={cn(
              'font-serif text-lead break-words',
              line.included ? 'text-fg' : 'text-fg-subtle line-through decoration-1',
            )}
          >
            {line.text}
          </span>
          {low && (
            <span className="text-meta text-fg-muted" data-testid="ocr-low">
              {t('ocr.lowLine')}
            </span>
          )}
        </span>
      </button>
      <IconButton
        icon="pencil"
        label={t('ocr.editLine')}
        size="sm"
        tooltip={false}
        onClick={onEdit}
      />
    </div>
  );
}

export function OcrReview({
  initialLines,
  photoUrl,
  onOpenReader,
  onExtract,
  onRetake,
}: OcrReviewProps) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [lines, setLines] = useState(initialLines);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [extracting, setExtracting] = useState(false);

  const text = useMemo(() => rebuildText(lines), [lines]);
  const quality = useMemo(() => ocrQuality(initialLines), [initialLines]);
  const selected = lines.filter((l) => l.included && l.text.trim()).length;
  const words = text ? countWords(text) : 0;

  const update = (id: string, patch: Partial<ReviewLine>) =>
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const setAll = (included: boolean) => setLines((ls) => ls.map((l) => ({ ...l, included })));

  const openReader = async () => {
    if (!text || busy) return;
    setBusy(true);
    try {
      await onOpenReader(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AddFlowPage title={t('ocr.reviewTitle')} description={t('ocr.reviewLead')}>
      {quality.low && (
        <p role="status" data-testid="ocr-low-warning" className="mb-4 px-2 text-ui text-fg">
          {t('ocr.lowWarning')}
        </p>
      )}

      {photoUrl && (
        <details className="group mb-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full px-2 text-ui font-semibold text-accent-text">
            {t('ocr.showPhoto')}
            <Icon
              name="chevron-down"
              size={16}
              className="transition-transform group-open:rotate-180"
            />
          </summary>
          <img src={photoUrl} alt={t('ocr.photoAlt')} className="mt-2 block w-full rounded-card" />
        </details>
      )}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
        <p className="text-ui text-fg-muted" aria-live="polite" data-testid="ocr-count">
          {t('ocr.selected', { count: selected, total: lines.length })} ·{' '}
          {t('ocr.words', { count: words })}
        </p>
        <div className="-mx-4 flex flex-wrap">
          <Button size="sm" variant="ghost" onClick={() => setAll(true)}>
            {t('ocr.selectAll')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAll(false)}>
            {t('ocr.selectNone')}
          </Button>
        </div>
      </div>

      <ul aria-label={t('ocr.lines')} className="mb-4 flex flex-col">
        {lines.map((l, i) => (
          <li
            key={l.id}
            // A new paragraph of the photo starts with a little air above it.
            className={cn(i > 0 && lines[i - 1]!.block !== l.block && 'mt-4')}
          >
            <LineRow
              line={l}
              index={i}
              editing={editing === l.id}
              onToggle={() => update(l.id, { included: !l.included })}
              onEdit={() => {
                update(l.id, { included: true });
                setEditing(l.id);
              }}
              onChange={(v) => update(l.id, { text: v })}
              onDone={() => setEditing((cur) => (cur === l.id ? null : cur))}
            />
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3">
        <Button variant="ghost" onClick={onRetake} className="-ml-3 self-start">
          {t('ocr.retake')}
        </Button>
        {onExtract ? (
          <p className="px-2 text-ui text-fg-muted">
            <span>{t('importer.privacy')}</span> {t('importer.privacyWhy')}
          </p>
        ) : auth.status === 'guest' ? (
          // The same sign-in line with its Google button as the other capture screens (B10).
          <div data-testid="ocr-extract-signin">
            <ExtractSignIn />
          </div>
        ) : auth.status === 'unavailable' ? (
          <p className="px-2 text-ui text-fg-muted" data-testid="ocr-extract-off">
            {t('capture.extractUnavailable')}
          </p>
        ) : null}
      </div>

      <StickyBar className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {!text && (
          <p role="status" className="text-ui text-fg-muted sm:mr-auto">
            {t('ocr.nothingSelected')}
          </p>
        )}
        <Button
          size="lg"
          disabled={!text}
          loading={busy}
          onClick={() => void openReader()}
          data-testid="ocr-open-reader"
        >
          {t('ocr.openReader')}
        </Button>
        {onExtract && (
          <Button
            size="lg"
            variant="secondary"
            wrap
            disabled={!text || extracting}
            loading={extracting}
            onClick={() => {
              setExtracting(true);
              void Promise.resolve(onExtract(text)).finally(() => setExtracting(false));
            }}
            data-testid="ocr-extract"
          >
            {t('capture.extract')}
          </Button>
        )}
      </StickyBar>
    </AddFlowPage>
  );
}
