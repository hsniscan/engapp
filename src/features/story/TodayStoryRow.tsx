// "Bugünün hikâyesi" (v0.5 İP8, decision 0050): a section of its own on Oku (ADR 0092). Today's
// story when there is one; otherwise, with at least five words to practise, an invitation to
// have it written (guests: to sign in first). Hidden when there are not enough words, so a new
// user's screen stays calm. Nothing is drawn until it knows its state (no empty card, B11).
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { logError } from '@/data';
import { createTodayStory, storyInputs, todayStory } from '@/data/story';
import { MIN_STORY_TARGETS } from '@/domain/story';
import { readerPath } from '@/domain/texts';
import type { Id } from '@/domain/types';
import { useAuth } from '@/features/auth/session';
import { isOnline, useOnline } from '@/lib/online';
import { Button, buttonClasses, Spinner, Term } from '@/ui';
import { storyError, type StoryError } from './storyError';

type RunState = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: StoryError };

function StoryCard({
  sub,
  action,
  title,
}: {
  sub: ReactNode;
  action?: ReactNode;
  /** The story's own title (once it exists). */
  title?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="today-story-title"
      className="flex flex-col gap-1 px-2"
      data-testid="today-story"
    >
      <h2 id="today-story-title" className="text-body font-semibold text-fg">
        {t('story.title')}
      </h2>
      {title}
      <p className="max-w-prose text-ui text-fg-muted" aria-live="polite">
        {sub}
      </p>
      {action && <div className="flex pt-2">{action}</div>}
    </section>
  );
}

/** `hideTextId`: the text the page already shows as "continue" (a story left unfinished). */
export function TodayStoryRow({
  hideTextId = null,
  onKnown,
}: {
  hideTextId?: Id | null;
  /** Called once it is known whether there is something to show. */
  onKnown?: () => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const online = useOnline();
  const navigate = useNavigate();
  const story = useLiveQuery(() => todayStory(), []);
  const inputs = useLiveQuery(() => storyInputs(), []);
  const [run, setRun] = useState<RunState>({ status: 'idle' });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const known =
    auth.status === 'unavailable' ||
    (auth.status !== 'loading' && story !== undefined && (story !== null || inputs !== undefined));
  const report = useRef(onKnown);
  useEffect(() => {
    if (known) report.current?.();
  }, [known]);

  if (auth.status === 'unavailable' || auth.status === 'loading' || story === undefined) return null;

  if (story) {
    if (story.id === hideTextId) return null;
    return (
      <StoryCard
        title={
          <Term as="p" size="title" className="text-ink">
            {story.title}
          </Term>
        }
        sub={t('story.about')}
        action={
          <Link
            to={readerPath(story.id)}
            className={buttonClasses({ variant: 'secondary', size: 'md' })}
            data-testid="today-story-open"
          >
            {story.finished_at !== null ? t('story.again') : t('story.open')}
          </Link>
        }
      />
    );
  }

  if (inputs === undefined || inputs.targets.length < MIN_STORY_TARGETS) return null;
  const count = inputs.targets.length;

  if (auth.status === 'guest') {
    return (
      <StoryCard
        sub={t('story.guest')}
        action={
          <Button variant="secondary" leadingIcon="google" onClick={() => void auth.signIn()}>
            {t('story.signIn')}
          </Button>
        }
      />
    );
  }

  if (run.status === 'loading') {
    return (
      <StoryCard
        sub={t('story.loading')}
        action={
          <span role="status" className="flex items-center gap-2 text-meta text-fg-muted">
            <Spinner size={16} />
            <span className="sr-only">{t('story.loading')}</span>
          </span>
        }
      />
    );
  }

  const start = () => {
    if (!isOnline()) {
      setRun({ status: 'error', error: 'offline' });
      return;
    }
    setRun({ status: 'loading' });
    createTodayStory().then(
      (id) => {
        if (live.current) void navigate(readerPath(id));
      },
      (e: unknown) => {
        const error = storyError(e);
        if (error === 'generic') void logError(e, 'story.create');
        if (live.current) setRun({ status: 'error', error });
      },
    );
  };

  const error = run.status === 'error' ? run.error : !online ? 'offline' : null;
  const retryable = error === null || error === 'offline' || error === 'generic';
  return (
    <StoryCard
      sub={error ? t(`story.errors.${error}`) : t('story.ready', { count })}
      action={
        retryable ? (
          <Button
            variant="secondary"
            onClick={start}
            disabled={!online}
            data-testid="today-story-make"
          >
            {error === 'generic' ? t('story.retry') : t('story.make')}
          </Button>
        ) : undefined
      }
    />
  );
}
