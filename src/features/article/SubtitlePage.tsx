// /altyazi — "Dosyadan metin": a subtitle file (.srt / .vtt, v0.5 İP2, decision 0044) or, since
// the Ekle sheet's "Dosya" leads here (decision 0092), a plain .txt file. The file is read and
// parsed on the device (domain/subtitles.ts); nothing is uploaded. The result opens in the
// reader, or goes to word extraction.
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { logError } from '@/data';
import { detectSubtitleFormat, parseSubtitles } from '@/domain/subtitles';
import { decodeTextBytes } from '@/domain/textEncoding';
import { MAX_TEXT_CHARS } from '@/domain/texts';
import { AddFlowPage } from '@/features/add/ui';
import { Button } from '@/ui';
import { TextResult } from './TextResult';

/** Subtitle files are small; anything larger is not one. */
const MAX_SUBTITLE_BYTES = 5 * 1024 * 1024;

type Problem = 'tooBig' | 'tooLong' | 'notSubtitle' | 'empty' | 'readFailed';

interface FileText {
  kind: 'subtitle' | 'paste';
  title: string;
  body: string;
  /** Subtitle lines; null for a plain text. */
  cues: number | null;
  fileName: string;
}

export function SubtitlePage() {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<FileText | null>(null);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProblem(null);
    setResult(null);
    if (file.size > MAX_SUBTITLE_BYTES) {
      setProblem('tooBig');
      return;
    }
    setBusy(true);
    try {
      const text = decodeTextBytes(new Uint8Array(await file.arrayBuffer()));
      if (/\.txt$/i.test(file.name) && !detectSubtitleFormat(text, file.name)) {
        const body = text.replace(/\r\n?/g, '\n').trim();
        if (!/\p{L}/u.test(body)) setProblem('empty');
        else if (body.length > MAX_TEXT_CHARS) setProblem('tooLong');
        else
          setResult({
            kind: 'paste',
            title: file.name.replace(/\.txt$/i, ''),
            body,
            cues: null,
            fileName: file.name,
          });
        return;
      }
      try {
        setResult({ kind: 'subtitle', ...parseSubtitles(text, file.name), fileName: file.name });
      } catch (err) {
        setProblem(/not a subtitle/.test(String(err)) ? 'notSubtitle' : 'empty');
      }
    } catch (err) {
      void logError(err, 'subtitle.read');
      setProblem('readFailed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AddFlowPage title={t('article.subtitles.title')} description={t('article.subtitles.lead')}>
      <div className="mb-6 flex flex-col gap-3">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".srt,.vtt,.txt,text/plain,text/vtt,application/x-subrip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onFile(e)}
          data-testid="subtitle-file"
        />
        <div>
          <Button
            size="lg"
            fullWidth
            variant={result ? 'secondary' : 'primary'}
            loading={busy}
            onClick={() => inputRef.current?.click()}
          >
            {result ? t('article.subtitles.chooseOther') : t('article.subtitles.choose')}
          </Button>
        </div>
        {problem && (
          <p role="alert" className="px-2 text-ui text-danger-text" data-testid="subtitle-problem">
            {problem === 'tooLong'
              ? t('importer.paste.tooLong', { max: MAX_TEXT_CHARS.toLocaleString('tr') })
              : t(`article.subtitles.${problem}`)}
          </p>
        )}
      </div>
      {result && (
        <TextResult
          key={result.fileName + result.body.length}
          kind={result.kind}
          title={result.title || t('article.subtitles.defaultTitle')}
          meta={
            result.cues === null
              ? result.fileName
              : t('article.subtitles.cues', { count: result.cues })
          }
          paragraphs={result.body.split(/\n{2,}/)}
          sourceUrl={result.fileName}
        />
      )}
    </AddFlowPage>
  );
}
