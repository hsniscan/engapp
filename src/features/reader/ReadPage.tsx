// "Oku" (ADR 0092; was Keşfet → Okuma): the text left unfinished as the one large card, today's
// story, then Metinlerim and the graded library (ReadingTab).
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { lastUnfinishedText } from '@/data';
import { readerPath, readingProgress, type ReaderText } from '@/domain/texts';
import { TodayStoryRow } from '@/features/story/TodayStoryRow';
import { buttonClasses, Card, PageFrame, ProfileButton, ProgressBar, Term } from '@/ui';
import { progressLabel } from './progressLabel';
import { ReadingTab } from './ReadingTab';

export function ReadPage() {
  const { t } = useTranslation();
  const last = useLiveQuery(() => lastUnfinishedText(), []);
  return (
    <PageFrame title={t('read.title')} actions={<ProfileButton />}>
      <div className="flex flex-col gap-8">
        {last && <ContinueCard text={last} />}
        {last !== undefined && <TodayStoryRow hideTextId={last?.id ?? null} />}
        <ReadingTab />
      </div>
    </PageFrame>
  );
}

/** The first words of the text after its title, as a taste of it. */
function opening(text: ReaderText): string {
  const body = text.body.trim();
  return (body.startsWith(text.title) ? body.slice(text.title.length) : body).trim();
}

function ContinueCard({ text }: { text: ReaderText }) {
  const { t } = useTranslation();
  const p = readingProgress(text);
  return (
    <Card
      as="section"
      tone="accent"
      padding="lg"
      aria-labelledby="read-continue"
      className="flex flex-col gap-3"
      data-testid="read-continue"
    >
      <h2 id="read-continue">
        <Term size="title" className="text-page leading-[1.1] text-accent-text">
          {text.title}
        </Term>
      </h2>
      {opening(text) && (
        <p lang="en" className="line-clamp-2 font-serif text-lead text-fg-muted">
          {opening(text)}
        </p>
      )}
      <p className="text-ui text-fg-muted">
        {p.state === 'unread' ? t('read.start') : progressLabel(t, text)}
      </p>
      {p.pct > 0 && (
        <ProgressBar value={p.pct} label={t('read.continue')} valueText={progressLabel(t, text)} />
      )}
      <Link
        to={readerPath(text.id)}
        className={buttonClasses({ fullWidth: true, size: 'lg', className: 'mt-2' })}
      >
        {t(p.state === 'unread' ? 'read.begin' : 'read.continue')}
      </Link>
    </Card>
  );
}
