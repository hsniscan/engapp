// "Çalış" (ADR 0092): the daily study, Kelime çalışma, on one pale field with the one button;
// Üretim, Boşluk doldurma, Dikte and Cümle yapısı (ADR 0095) follow under "Ekstra çalışma" as
// plain rows (ADR 0079). The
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
import { Button, buttonClasses, Card, EmptyState, ListGroup, PageFrame, Skeleton } from '@/ui';
import { reconcileDictationCards } from '@/data/dictation';
import { PartsRow } from '@/features/parts/PartsRow';
import { useAppSettings } from '@/features/settings/useAppSettings';
import { useNow } from '@/features/settings/useNow';
import { formatClock } from '@/features/stats/format';
import { ModeRow } from './ModeRow';
import { modeText } from './modeText';
import { type StudyModeCount, useTodayStudy } from './studyModes';
import { waitingTitle } from './waitingText';

/**
 * "12 tekrar, 8 yeni, 3 öğrenme adımı": what can be studied now, only what there is, in Bugün's
 * words. Learning steps are not called "tekrar" (ADR 0055).
 */
function splitText(t: TFunction, count: StudyModeCount): string {
  const { review, learning } = count.left;
  const steps = learning - count.later;
  return [
    review > 0 ? t('today.countReview', { count: review }) : null,
    count.newCount > 0 ? t('today.countNew', { count: count.newCount }) : null,
    steps > 0 ? t('today.splitSteps', { count: steps }) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

export function StudyModesPage() {
  const { t } = useTranslation();
  const study = useTodayStudy();
  const now = useNow();
  const { settings } = useAppSettings();
  const timezone = settings?.timezone;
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
  const main: StudyMode = 'word';
  // What can be studied now decides the button; learning steps that wait only say when.
  const ready = study?.ready ?? 0;
  const later = study?.later ?? 0;

  return (
    <PageFrame
      width="reading"
      back={{ to: '/', label: t('nav.home') }}
      title={t('study.pickerTitle')}
      description={
        <span aria-live="polite">
          {!study
            ? '\u00a0'
            : ready > 0
              ? t('study.leftToday', {
                  count: ready,
                  min: study.session.rest > 0 ? study.minutes : study.session.minutes,
                })
              : later > 0
                ? // One line here: the break of the large title is only white space.
                  waitingTitle(t, later, study.nextLearningDue, now)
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
            <h2 id="study-main-title" className="text-body font-semibold text-fg">
              {modeText(t, main, 'name')}
            </h2>
            {ready > 0 ? (
              <>
                <p className="mt-1 text-body text-fg-muted">{modeText(t, main, 'desc')}</p>
                <p className="tabular mt-3 text-ui text-fg-muted">{splitText(t, counts[main])}</p>
                {later > 0 && (
                  <p className="text-ui text-fg-muted">{t('today.stepsLater', { count: later })}</p>
                )}
                <Link
                  to={`/study?mode=${main}`}
                  data-testid="study-start"
                  className={buttonClasses({
                    size: 'lg',
                    fullWidth: true,
                    wrap: true,
                    className: 'mt-6',
                  })}
                >
                  {t('today.start')}
                </Link>
              </>
            ) : (
              <>
                <p
                  className="mt-1 text-body text-fg-muted"
                  data-testid={later > 0 ? 'study-waiting' : undefined}
                >
                  {later === 0
                    ? modeText(t, main, 'desc')
                    : study.nextLearningDue === null
                      ? t('today.waitingBodyNoClock')
                      : t('today.waitingBody', {
                          clock: formatClock(study.nextLearningDue, timezone),
                        })}
                </p>
                <Link
                  to="/study/more"
                  data-testid="study-more"
                  className={buttonClasses({
                    variant: later > 0 ? 'tonal' : 'primary',
                    size: 'lg',
                    fullWidth: true,
                    wrap: true,
                    className: 'mt-6',
                  })}
                >
                  {t('review.moreStudy')}
                </Link>
              </>
            )}
          </Card>
          <section aria-labelledby="study-extra-title">
            <h2 id="study-extra-title" className="px-2 text-body font-semibold text-fg">
              {t('extraStudy.title')}
            </h2>
            <p className="mt-0.5 px-2 text-ui text-fg-muted">{t('extraStudy.body')}</p>
            <ListGroup plain aria-labelledby="study-extra-title" className="mt-2">
              {[
                ...study.extraModes.map((m) => (
                  <ModeRow key={m} mode={m} count={counts[m]} testId={`study-mode-${m}`} />
                )),
                <PartsRow key="parts" />,
              ]}
            </ListGroup>
          </section>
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
    <PageFrame
      width="reading"
      back={{ to: '/', label: t('nav.home') }}
      title={t('study.pickerTitle')}
    >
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
