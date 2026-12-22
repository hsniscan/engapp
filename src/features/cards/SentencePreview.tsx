import { useTranslation } from 'react-i18next';
import type { Span } from './locateTerm';

/** Shows the example sentence with the located term highlighted, or why no cloze card will be made. */
export function SentencePreview({
  sentence,
  span,
  id,
}: {
  sentence: string;
  span: Span | null;
  id?: string;
}) {
  const { t } = useTranslation();
  if (!sentence.trim()) return null;
  if (!span) {
    return (
      <p id={id} className="px-2 text-meta text-fg-muted" aria-live="polite">
        {t('cards.sentence.notFound')}
      </p>
    );
  }
  return (
    <p id={id} className="px-2 text-meta text-fg-muted" aria-live="polite">
      {t('cards.sentence.found')}{' '}
      <span lang="en" className="font-serif text-ui text-fg italic">
        {sentence.slice(0, span[0])}
        <mark className="rounded-xs bg-accent-soft px-1 font-semibold text-fg not-italic">
          {sentence.slice(span[0], span[1])}
        </mark>
        {sentence.slice(span[1])}
      </span>
    </p>
  );
}
