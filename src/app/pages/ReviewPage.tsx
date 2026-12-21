// Sample card faces for the /dev/ui gallery.
import { useTranslation } from 'react-i18next';
import { Badge, CardFace, IconButton } from '@/ui';
import type { SampleCard } from './sampleCards';

export function CardFront({ card }: { card: SampleCard }) {
  const { t } = useTranslation();
  return (
    <CardFace>
      <Badge tone="outline">{card.pos}</Badge>
      <p
        lang="en"
        className="font-serif text-4xl leading-tight font-semibold tracking-[-0.01em] text-fg sm:text-display"
      >
        {card.term}
      </p>
      <p lang="en" className="font-serif text-lg text-fg-muted">
        {card.ipa}
      </p>
      <IconButton
        icon="speaker"
        label={t('common.listen')}
        variant="ghost"
        className="mt-1"
        onClick={(e) => e.stopPropagation()}
      />
    </CardFace>
  );
}

export function CardBack({ card }: { card: SampleCard }) {
  return (
    <CardFace className="gap-5">
      <p lang="en" className="font-serif text-xl text-fg-muted">
        {card.term}
      </p>
      <p className="font-serif text-3xl leading-snug font-semibold text-fg">{card.meaning}</p>
      <div className="mt-2 flex max-w-sm flex-col gap-1.5 border-t border-border pt-5">
        <p lang="en" className="font-serif text-lg text-fg italic">
          {card.example}
        </p>
        <p className="text-[0.9375rem] text-fg-muted">{card.exampleTr}</p>
      </div>
    </CardFace>
  );
}
