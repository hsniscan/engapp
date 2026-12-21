// Card content of the study session (ADR 0092): plain page, no framed card. The word stands large
// at the left in the same place on both faces, so nothing jumps when the answer shows: front the
// word and its sentence, back the meaning in one pale field and the sentence with its Turkish.
// The small top row holds the stage pill (tap: what the stages mean), the leech marker and the
// word level.
// Mnemonic, more example sentences and the word family follow under the card.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import { cardFormat } from '@/domain/formatLadder';
import { studyPosLabel } from './posText';
import { CardExamples } from '@/features/examples/ExamplesPanel';
import { CardBackExtras } from '@/features/family/CardBackExtras';
import { ContrastBack, ContrastFront, LeechBadge, LeechHint, RescuePath } from '@/features/leech';
import { LevelDialogButton } from '@/features/levels/LevelDetails';
import { useCardLevel } from '@/features/levels/useWordLevel';
import { useMnemonic } from '@/features/mnemonics';
import { Badge, Card, cn, Eyebrow, Icon } from '@/ui';
import { BackSentence, Ipa, OwnSentence, SenseList, Sentence, SpeakButton, type SpeakProps } from './CardFaces';
import { meaningOf } from './study';
import { StageChip } from './StageChip';

export interface StudyCardProps {
  view: CardView;
  speech: SpeakProps;
}

/**
 * The card's top row: stage (and leech marker) on the left; level and the speaker on the right.
 * `speak` false hides the speaker (affixes, or a face that has its own).
 */
export function CardHeader({
  view,
  speech,
  speak = true,
}: {
  view: CardView;
  speech?: SpeakProps;
  speak?: boolean;
}) {
  const level = useCardLevel(view);
  const canSpeak = speak && !!speech && view.note.term_type !== 'affix';
  return (
    <div className="flex min-h-11 items-center justify-between gap-2">
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <StageChip card={view.card} />
        <LeechBadge lapses={view.card.lapses} />
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {level && <LevelDialogButton level={level} term={view.note.term} />}
        {canSpeak && <PrimarySpeak speech={speech} />}
      </span>
    </div>
  );
}

/** One face of the card: plain page, no frame (ADR 0092). */
export function CardSurface({
  children,
  className,
  onClick,
  testId,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  testId?: 'study-front' | 'study-back';
}) {
  const { t } = useTranslation();
  return (
    <Card
      as="section"
      tone="plain"
      padding="none"
      data-testid={testId}
      // The front is a region ("Ön yüz"); the answer side's wrapper is "Arka yüz" (BackRegion).
      aria-label={testId === 'study-front' ? t('review.front') : undefined}
      onClick={onClick}
      className={cn(
        'flex flex-col px-2 pt-2 pb-4',
        onClick && 'cursor-pointer',
        className,
      )}
    >
      {children}
    </Card>
  );
}

/** The answer side: the card and what follows it, one region ("Arka yüz"). */
export function BackRegion({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('review.back')} className="flex min-h-full flex-1 flex-col gap-3">
      {children}
    </section>
  );
}

/** A small titled card under the study card (mnemonic, the picked word of a cloze). */
export function ExtraCard({
  label,
  icon,
  children,
  testId,
}: {
  label: string;
  icon?: 'bulb' | 'info';
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Card as="section" aria-label={label} data-testid={testId} className="flex flex-col gap-1.5">
      <Eyebrow className="flex items-center gap-1.5">
        {icon && <Icon name={icon} size={16} />}
        {label}
      </Eyebrow>
      <div className="text-ui text-fg">{children}</div>
    </Card>
  );
}

/** Mnemonic of a sense as its own small card ("Anımsatıcı"). */
export function MnemonicCard({ senseId }: { senseId: string | null | undefined }) {
  const { t } = useTranslation();
  const text = useMnemonic(senseId);
  if (!text) return null;
  return (
    <ExtraCard label={t('mnemonic.cardLabel')} icon="bulb" testId="card-mnemonic">
      <p lang="tr">{text}</p>
    </ExtraCard>
  );
}

/** "Örnek cümleler" (collapsible, from the shared lexicon) as its own card. */
export function ExamplesCard({ view, speech }: StudyCardProps) {
  if (!view.senses.some((s) => s.lexicon_sense_id)) return null;
  return (
    // empty:hidden: CardExamples renders nothing when no sense has a sentence (2026-11-26 #9).
    <Card padding="sm" className="px-3 empty:hidden">
      <CardExamples
        term={view.note.term}
        senses={view.senses}
        initialSenseId={view.sense?.id ?? null}
        speech={
          speech.speakText ? { available: speech.available, speak: speech.speakText } : undefined
        }
      />
    </Card>
  );
}

/** "Örnek": the card's sentence with its Turkish translation and a speaker. */
export function SentencePanel({ view, speech }: StudyCardProps) {
  const { t } = useTranslation();
  if (!view.sentence) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Eyebrow>{t('study.example')}</Eyebrow>
      <BackSentence
        key={view.sentence.text}
        sentence={view.sentence}
        term={view.note.term}
        speech={speech}
        align="start"
      />
      <OwnSentence view={view} speech={speech} align="start" />
    </div>
  );
}

/** What the back shows under the card: mnemonic, more sentences, word family / false friends. */
export function BackExtras({ view, speech }: StudyCardProps) {
  const senses = view.sense ? [view.sense] : view.senses;
  return (
    <>
      {/* v0.5.3 B5: one recommended way to look at a word forgotten 3+ times. */}
      <RescuePath view={view} />
      {senses.map((s) => (
        <MnemonicCard key={s.id} senseId={s.id} />
      ))}
      <ExamplesCard view={view} speech={speech} />
      <div className="empty:hidden">
        <CardBackExtras note={view.note} />
      </div>
    </>
  );
}

/** The speaker of the card (tonal round IconButton, 44 px). */
export function PrimarySpeak({ speech, label }: { speech: SpeakProps; label?: string }) {
  return (
    <SpeakButton
      available={speech.available}
      onSpeak={speech.onSpeak}
      label={label}
      variant="tonal"
    />
  );
}

/** "isim" / "fiil": the part of speech of the sense asked, in the UI language. */
export function PosBadge({ view }: { view: CardView }) {
  const { t } = useTranslation();
  const pos = (view.sense ?? view.senses[0])?.pos;
  if (!pos) return null;
  return <span className="text-ui text-fg-muted">{studyPosLabel(t, pos)}</span>;
}

/** The word large on the left, its speaker on the right, IPA and part of speech under it. */
export function TermHead({ view, speech }: { view: CardView; speech?: SpeakProps }) {
  const { note } = view;
  // A long word or phrase steps down so it stays on the screen.
  const size =
    note.term.length > 22 ? 'text-heading' : note.term.length > 11 ? 'text-page' : 'text-display';
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p lang="en" className={cn('font-serif text-balance break-words text-accent-text', size)}>
          {note.term}
        </p>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          <Ipa ipa={note.ipa} />
          <PosBadge view={view} />
        </div>
      </div>
      {speech && note.term_type !== 'affix' && (
        <span className="pt-2">
          <PrimarySpeak speech={speech} />
        </span>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Kelime çalışma

export function RecognitionFront({
  view,
  speech,
  onFlip,
}: StudyCardProps & { onFlip: () => void }) {
  const { note } = view;
  if (note.term_type === 'contrast') {
    return (
      <CardSurface onClick={onFlip} className="min-h-full flex-1" testId="study-front">
        <CardHeader view={view} speak={false} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <ContrastFront view={view} />
        </div>
      </CardSurface>
    );
  }
  return (
    <CardSurface onClick={onFlip} className="min-h-full flex-1" testId="study-front">
      <CardHeader view={view} />
      <div className="flex flex-col gap-6 pt-[clamp(1rem,8vh,5rem)] pb-6">
        <TermHead view={view} speech={speech} />
        {/* B2 format ladder (ADR 0071): from Öğrenildi the term alone; the sentence is on the back. */}
        {view.sentence && cardFormat(view.card).sentenceOnFront && (
          <Sentence
            sentence={view.sentence.text}
            span={view.sentence.span}
            term={note.term}
            size="text-title"
            className="leading-[1.4]"
          />
        )}
        <LeechHint view={view} />
      </div>
    </CardSurface>
  );
}

export function RecognitionBack({ view, speech }: StudyCardProps) {
  const { t } = useTranslation();
  const { note } = view;
  if (note.term_type === 'contrast') {
    return (
      <CardSurface testId="study-back" className="min-h-full flex-1">
        <CardHeader view={view} speak={false} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center">
          <ContrastBack view={view} />
        </div>
      </CardSurface>
    );
  }
  return (
    <>
      <CardSurface className="min-h-full flex-1" testId="study-back">
        <CardHeader view={view} />
        <div className="flex flex-col gap-6 pt-[clamp(0.5rem,8vh,5rem)]">
          <TermHead view={view} speech={speech} />
          <Card className="flex flex-col gap-1.5" padding="lg">
            <h2 className="sr-only">{t('study.meaning')}</h2>
            <SenseList view={view} align="start" />
          </Card>
          <SentencePanel view={view} speech={speech} />
        </div>
      </CardSurface>
      <BackExtras view={view} speech={speech} />
    </>
  );
}

/**
 * Part of speech and the Turkish meaning (Üretim's question; the answer side). The English
 * gloss is for the answer side only: on the question it gives the answer away (2026-11-26 #12).
 */
export function MeaningBlock({
  view,
  size = 'lg',
  gloss = true,
}: {
  view: CardView;
  size?: 'lg' | 'md';
  gloss?: boolean;
}) {
  const { t } = useTranslation();
  const sense = view.sense;
  if (!sense) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {sense.pos && (
        <span>
          <Badge tone="outline">{studyPosLabel(t, sense.pos)}</Badge>
        </span>
      )}
      <p
        className={cn(
          'font-semibold break-words text-fg',
          size === 'lg' ? 'text-page leading-tight' : 'text-heading',
        )}
      >
        {meaningOf(sense)}
      </p>
      {gloss && sense.gloss_en && (
        <p lang="en" className="font-serif text-ui text-fg-muted">
          {sense.gloss_en}
        </p>
      )}
    </div>
  );
}
