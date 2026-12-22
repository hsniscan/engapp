import { useId, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { logError } from '@/data';
import { chunkText } from '@/domain/chunking';
import { CaptureActions } from '@/features/add/CaptureActions';
import { Button, ProgressBar, TextField, cn } from '@/ui';
import { ActiveJobs } from './JobCard';
import { MAX_PDF_BYTES, PdfError, extractPdfText, type PdfErrorCode } from './pdf';
import { MAX_IMPORT_CHARS } from './shared';
import type { ImportPanelProps } from './TextImportPanel';

type PdfState =
  | { phase: 'empty' }
  | { phase: 'reading'; name: string; done: number; total: number }
  | { phase: 'ready'; name: string; pages: number; text: string; chunks: string[] }
  | { phase: 'error'; name: string; code: PdfErrorCode | 'too_long' };

const MB = Math.round(MAX_PDF_BYTES / 1024 / 1024);

/**
 * "PDF" (v0.5.1, decision 0056): pick a PDF, its text is read on this device (a worker), then
 * the capture's two ways on: the reader (anyone) or word extraction (signed in).
 */
export function PdfImportPanel(_props: ImportPanelProps) {
  return (
    <>
      <PdfImportForm />
      <ActiveJobs />
    </>
  );
}

function PdfImportForm() {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<PdfState>({ phase: 'empty' });
  const [title, setTitle] = useState('');
  const [dragging, setDragging] = useState(false);
  const readId = useRef(0);

  const read = async (file: File) => {
    const id = ++readId.current;
    const name = file.name;
    setTitle(name.replace(/\.pdf$/i, ''));
    if (file.size > MAX_PDF_BYTES) return setState({ phase: 'error', name, code: 'too_big' });
    setState({ phase: 'reading', name, done: 0, total: 0 });
    try {
      const res = await extractPdfText(await file.arrayBuffer(), {
        onProgress: (done, total) => {
          if (id === readId.current) setState({ phase: 'reading', name, done, total });
        },
      });
      if (id !== readId.current) return;
      if (res.text.length > MAX_IMPORT_CHARS)
        return setState({ phase: 'error', name, code: 'too_long' });
      setState({
        phase: 'ready',
        name,
        pages: res.pageCount,
        text: res.text,
        chunks: chunkText(res.text),
      });
    } catch (e) {
      if (id !== readId.current) return;
      const code = e instanceof PdfError ? e.code : 'failed';
      if (code === 'failed') void logError(e, 'import.pdf.read');
      setState({ phase: 'error', name, code });
    }
  };

  const onPick = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void read(f);
    if (inputRef.current) inputRef.current.value = '';
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    onPick(e.dataTransfer.files);
  };

  const errorText = (code: PdfErrorCode | 'too_long') =>
    code === 'no_text'
      ? null
      : code === 'too_big'
        ? t('importer.pdf.tooBig', { mb: MB })
        : code === 'too_long'
          ? t('importer.paste.tooLong', { max: MAX_IMPORT_CHARS.toLocaleString('tr') })
          : code === 'encrypted'
            ? t('importer.pdf.encrypted')
            : code === 'not_pdf'
              ? t('importer.pdf.notPdf')
              : code === 'reader_unavailable'
                ? t('importer.pdf.readerUnavailable')
                : t('importer.pdf.failed');

  const fileInput = (
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      accept="application/pdf,.pdf"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => onPick(e.target.files)}
    />
  );

  if (state.phase === 'empty' || state.phase === 'error') {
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
            {t('importer.pdf.drop')}
          </p>
          {fileInput}
          <Button size="lg" onClick={() => inputRef.current?.click()}>
            {t('importer.pdf.pick')}
          </Button>
          <p className="max-w-prose text-ui text-fg-muted">{t('importer.pdf.hint', { mb: MB })}</p>
        </div>
        {state.phase === 'error' &&
          (state.code === 'no_text' ? (
            <div role="alert" className="flex flex-col gap-1 px-2">
              <p className="text-body font-semibold text-fg">{t('importer.pdf.noText')}</p>
              <p className="text-ui wrap-anywhere text-fg-muted">
                {state.name}: {t('importer.pdf.noTextBody')}
              </p>
            </div>
          ) : (
            <p role="alert" className="px-2 text-ui wrap-anywhere text-danger-text">
              {state.name}: {errorText(state.code)}
            </p>
          ))}
      </div>
    );
  }

  if (state.phase === 'reading') {
    return (
      <div role="status" className="flex flex-col gap-3 px-2">
        <p className="truncate text-lead font-semibold text-fg">{state.name}</p>
        <ProgressBar
          value={state.done}
          max={Math.max(1, state.total)}
          size="md"
          label={t('a11y.progress')}
          valueText={
            state.total
              ? t('importer.pdf.reading', { done: state.done, total: state.total })
              : t('importer.pdf.readingStart')
          }
        />
        <p className="tabular text-ui text-fg-muted">
          {state.total
            ? t('importer.pdf.reading', { done: state.done, total: state.total })
            : t('importer.pdf.readingStart')}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 px-2">
        <div className="flex min-w-40 flex-1 basis-40 flex-col gap-0.5">
          <p className="truncate text-lead font-semibold text-fg">{state.name}</p>
          <p className="tabular text-ui text-fg-muted">
            {t('importer.pdf.summary', {
              pages: state.pages,
              chars: state.text.length.toLocaleString('tr'),
              chunks: state.chunks.length,
            })}
          </p>
        </div>
        {fileInput}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => inputRef.current?.click()}
          className="-mx-4 shrink-0"
        >
          {t('importer.pdf.change')}
        </Button>
      </div>
      <TextField
        label={t('importer.paste.titleLabel')}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={120}
      />
      <CaptureActions
        input={() => ({
          kind: 'pdf',
          title: title.trim() || state.name.replace(/\.pdf$/i, ''),
          body: state.text,
          sourceUrl: state.name,
          pageCount: state.pages,
        })}
      />
    </div>
  );
}
