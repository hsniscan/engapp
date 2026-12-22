// A sentence in English and Turkish, the same job in the same colour (decision 0095). Tapping a
// part keeps it and its partner coloured, lets the others rest, and says in words what it does.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnalysedSentence } from '@/domain/sentenceParts';
import { cn } from '@/ui';
import { ColouredSentence } from './ColouredSentence';
import { PART_KEY } from './parts';

export interface SentencePairProps {
  /** Give the element a `key` per sentence: the chosen part belongs to one sentence. */
  sentence: AnalysedSentence;
  /** False keeps the Turkish out until it is asked for. Default true. */
  showTr?: boolean;
  /** 'lg': the sentence is the whole screen. Default 'md' (a sheet, a card). */
  size?: 'md' | 'lg';
  className?: string;
}

export function SentencePair({ sentence, showTr = true, size = 'md', className }: SentencePairProps) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<number | null>(null);
  const { en, tr } = sentence;
  const parts = sentence.parts?.length ? sentence.parts : null;
  const part = chosen === null ? null : (parts?.[chosen] ?? null);
  const active = part ? chosen : null;
  const toggle = (i: number) => setChosen((c) => (c === i ? null : i));
  const partner = part?.tr.map(([a, b]) => tr.slice(a, b)).join(' … ');
  // Lines as high as a tap target where parts can be tapped, an ordinary measure otherwise.
  const line = parts ? 'leading-[3rem]' : 'leading-relaxed';
  return (
    <div className={cn('flex flex-col', className)} data-testid="sentence-pair">
      <p className={cn('font-serif text-fg [overflow-wrap:anywhere]', size === 'lg' ? 'text-heading' : 'text-word', line)}>
        <ColouredSentence text={en} lang="en" parts={parts} active={active} onPart={toggle} />
      </p>
      {showTr && (
        <p
          className={cn('mt-2 font-medium text-fg [overflow-wrap:anywhere]', size === 'lg' ? 'text-title' : 'text-lead', line)}
          data-testid="sentence-tr"
        >
          <ColouredSentence text={tr} lang="tr" parts={parts} active={active} onPart={toggle} />
        </p>
      )}
      {parts && (
        <p className="mt-2 min-h-11 text-ui text-fg-muted" aria-live="polite" data-testid="sentence-say">
          {part ? (
            <>
              <span className="font-semibold text-fg">{t(`sentence.role.${PART_KEY[part.r]}.name`)}:</span>{' '}
              {t(`sentence.role.${PART_KEY[part.r]}.ask`)}
              {showTr &&
                (partner ? (
                  <span className="sr-only"> {t('sentence.partner', { words: partner })}</span>
                ) : (
                  <> {t('sentence.unsaid')}</>
                ))}
            </>
          ) : (
            t('sentence.tapPart')
          )}
        </p>
      )}
    </div>
  );
}
