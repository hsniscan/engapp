// "Oku" (ADR 0092; was Keşfet → Okuma): the text left unfinished as the one large card, today's
// story, then the texts for the user's level, Metinlerim and the graded library (ReadingTab).
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { lastUnfinishedText } from '@/data';
import { readerPath, readingProgress, type ReaderText } from '@/domain/texts';
import { TodayStoryRow } from '@/features/story/TodayStoryRow';
import { buttonClasses, Card, PageFrame, ProfileButton } from '@/ui';
import { progressLabel } from './progressLabel';
import { ReadingTab } from './ReadingTab';

export function ReadPage() {
  const { t } = useTranslation();
  const last = useLiveQuery(() => lastUnfinishedText(), []);
  return (
    <PageFrame title={t('read.title')} actions={<ProfileButton />}>
      <div className="flex max-w-(--page-reading) flex-col gap-9">
        {last && <ContinueCard text={last} />}
        <ReadingTab>
          {last !== undefined && <TodayStoryRow hideTextId={last?.id ?? null} />}
        </ReadingTab>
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
  const words = text.body.split(/\s+/).filter(Boolean).length;
  return (
    <Card
      as="section"
      tone="accent"
      padding="lg"
      aria-labelledby="read-continue"
      className="flex flex-col gap-3"
      data-testid="read-continue"
    >
      <h2
        id="read-continue"
        lang="en"
        className="font-serif text-[clamp(1.5rem,8.5vw,2.125rem)] leading-[1.12] font-normal tracking-[-0.015em] text-ink [overflow-wrap:anywhere]"
      >
        {text.title}
      </h2>
      {opening(text) && (
        <p lang="en" className="line-clamp-2 font-serif text-title leading-[1.4] text-fg [overflow-wrap:anywhere]">
          {opening(text)}
        </p>
      )}
      <p className="text-ui text-fg-muted">
        {t('read.words', { count: words })},{' '}
        {p.state === 'unread' ? t('read.start') : progressLabel(t, text)}
      </p>
      <Link
        to={readerPath(text.id)}
        className={buttonClasses({ fullWidth: true, wrap: true, size: 'lg', className: 'mt-3 text-center' })}
      >
        {t(p.state === 'unread' ? 'read.begin' : 'read.continue')}
      </Link>
    </Card>
  );
}
