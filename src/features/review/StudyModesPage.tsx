// "Çalış" (ADR 0092): the daily study, Kelime çalışma, on one pale field with the one button;
// Üretim, Boşluk doldurma and Dikte follow under "Ekstra çalışma" as plain rows (ADR 0079). The
// numbers are Bugün's (ADR 0055). "Dikte" is listed only when this device can read the example
// sentences. A new user with no words gets an empty state instead of a start button.
import { useLiveQuery } from 'dexie-react-hooks';
import type { TFunction } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { db } from '@/data';
import type { StudyMode } from '@/domain/studyMode';
import { openAddSheet } from '@/features/add/addSheetStore';
import { READY_DECKS_HREF } from '@/features/decks/deckUi';
import {
  Button,
  buttonClasses,
  Card,
  EmptyState,
  ListGroup,
  ListRow,
  PageFrame,
  Skeleton,
} from '@/ui';
import { reconcileDictationCards } from '@/data/dictation';
import { modeText } from './modeText';
import { type StudyModeCount, useTodayStudy } from './studyModes';

const left = (c: StudyModeCount) => c.due + c.newCount;

/**
 * "12 tekrar, 8 yeni, 3 öğrenme adımı", only what there is, in Bugün's words. Learning steps are
 * not called "tekrar" (ADR 0055).
 */
function splitText(t: TFunction, count: StudyModeCount): string {
  const { review, learning } = count.left;
  return [
    review > 0 ? t('today.countReview', { count: review }) : null,
    count.newCount > 0 ? t('today.countNew', { count: count.newCount }) : null,
    learning > 0 ? t('today.splitSteps', { count: learning }) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** An optional mode: its name, what it asks, how many cards wait. */
function ModeRow({ mode, count }: { mode: StudyMode; count: StudyModeCount }) {
  const { t } = useTranslation();
  const n = left(count);
  return (
    <ListRow
      to={`/study?mode=${mode}`}
      gutter="page"
      testId={`study-mode-${mode}`}
      title={modeText(t, mode, 'name')}
      // A mode with nothing today says when its cards come instead.
      description={modeText(t, mode, n > 0 ? 'desc' : 'note')}
      meta={
        n > 0 ? (
          <>
            {n} <span className="sr-only">{t('study.cardsUnit')}</span>
          </>
        ) : undefined
      }
    />
  );
}

export function StudyModesPage() {
  const { t } = useTranslation();
  const study = useTodayStudy();
  const hasWords = useLiveQuery(
    async () => (await db.notes.filter((n) => n.deleted_at === null).first()) !== undefined,
    [],
  );
  // Dictation cards of words whose example sentences arrived since the last visit (cheap
  // when nothing changed; the counts follow through the live query).
  useEffect(() => {
    void reconcileDictationCards().catch(() => {});
  }, []);

  if (hasWords === false) return <StudyWelcome />;
  const counts = study?.counts;
  const total = study?.left ?? 0;
  const minutes = study?.minutes ?? 0;
  const main: StudyMode = 'word';
  const done = !!study && total === 0;

  return (
    <PageFrame
      width="reading"
      back={{ to: '/', label: t('nav.home') }}
      title={t('study.pickerTitle')}
      description={
        <span aria-live="polite">
          {!counts
            ? '\u00a0'
            : total > 0
              ? t('study.leftToday', { count: total, min: minutes })
              : t('study.allDone')}
        </span>
      }
    >
      {study && counts ? (
        <div className="flex flex-col gap-9">
          <Card
            as="section"
            padding="lg"
            aria-labelledby="study-main-title"
            data-testid={`study-mode-${main}`}
          >
            <h2 id="study-main-title" className="font-serif text-sheet text-ink">
              {modeText(t, main, 'name')}
            </h2>
            <p className="mt-2 text-body text-fg-muted">{modeText(t, main, 'desc')}</p>
            {!done && (
              <p className="tabular mt-3 text-ui text-fg-muted">{splitText(t, counts[main])}</p>
            )}
            {done ? (
              <Link
                to="/study/more"
                data-testid="study-more"
                className={buttonClasses({ size: 'lg', fullWidth: true, wrap: true, className: 'mt-6' })}
              >
                {t('review.moreStudy')}
              </Link>
            ) : (
              <Link
                to={`/study?mode=${main}`}
                data-testid="study-start"
                className={buttonClasses({ size: 'lg', fullWidth: true, wrap: true, className: 'mt-6' })}
              >
                {t('today.start')}
              </Link>
            )}
          </Card>
          {study.extraModes.length > 0 && (
            <section aria-labelledby="study-extra-title">
              <h2 id="study-extra-title" className="px-2 text-body font-semibold text-fg">
                {t('extraStudy.title')}
              </h2>
              <p className="mt-0.5 px-2 text-ui text-fg-muted">{t('extraStudy.body')}</p>
              <ListGroup plain aria-labelledby="study-extra-title" className="mt-2">
                {study.extraModes.map((m) => (
                  <ModeRow key={m} mode={m} count={counts[m]} />
                ))}
              </ListGroup>
            </section>
          )}
        </div>
      ) : (
        <Card aria-busy="true" padding="lg">
          <Skeleton lines={4} />
        </Card>
      )}
    </PageFrame>
  );
}

/** No words yet: the first steps instead of "Bugünlük bitti" and a start button with 0 cards. */
function StudyWelcome() {
  const { t } = useTranslation();
  return (
    <PageFrame width="reading" back={{ to: '/', label: t('nav.home') }} title={t('study.pickerTitle')}>
      <div data-testid="study-welcome">
        <EmptyState
          title={t('study.welcomeTitle')}
          description={t('study.welcomeBody')}
          action={
            <>
              <Button size="lg" onClick={() => openAddSheet()} aria-haspopup="dialog">
                {t('home.emptyAction')}
              </Button>
              <Link to={READY_DECKS_HREF} className={buttonClasses({ variant: 'secondary' })}>
                {t('study.welcomeDecks')}
              </Link>
            </>
          }
        />
      </div>
    </PageFrame>
  );
}
