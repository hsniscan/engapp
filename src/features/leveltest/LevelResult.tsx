// Result of a level test: the level, how near the next one is, the per-level
// ladder, and a warning (with "use it anyway" / "take it again") when the answers to
// the made-up words or the meaning questions make the result unreliable.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { applyTestLevel, logError } from '@/data';
import { LEVELS, levelIndex, type TestResult } from '@/domain/levelTest';
import type { CefrLevel } from '@/domain/types';
import { formatDuration, formatPercent } from '@/features/stats/format';
import { requestSync } from '@/sync';
import { Button, buttonClasses, cn, toast } from '@/ui';
import { levelDative, pct } from './levelText';
import { LevelLadder } from './LevelTile';

export interface LevelTestOutcome {
  result: TestResult;
  /** The user's level before the test. */
  from: CefrLevel;
  /** The level before was only the default (no test, not chosen): "kaldı" / "→" would mislead. */
  firstTest?: boolean;
  /** "Biliyorum" words now in the known words. */
  marked: number;
  questions: number;
  durationMs: number;
}

export function LevelResult({ outcome }: { outcome: LevelTestOutcome }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Inside the onboarding the button goes on to its next step, not "home" (v0.5.3 A7).
  const [params] = useSearchParams();
  const fromOnboarding = params.get('from') === 'onboarding';
  const { result, from } = outcome;
  const [applied, setApplied] = useState(result.reliable);
  const next = LEVELS[levelIndex(result.level) + 1] ?? null;

  const useAnyway = () => {
    applyTestLevel(result.level)
      .then(() => {
        setApplied(true);
        requestSync(0);
        toast({ title: t('levelTest.usedAnyway', { level: result.level }), tone: 'success' });
      })
      .catch((e: unknown) => {
        void logError(e, 'levelTest.apply');
        toast({ title: t('levelTest.saveFailed'), tone: 'danger' });
      });
  };
  const retake = () =>
    void navigate(fromOnboarding ? '/level-test?from=onboarding' : '/level-test', {
      replace: true,
    });

  return (
    <div
      className="flex flex-1 flex-col gap-8 pt-10 md:pt-16"
      data-testid="level-result"
      data-reliable={result.reliable}
    >
      <div className="flex flex-col gap-2 px-2">
        <p className="text-ui text-fg-muted">
          {result.reliable ? t('levelTest.resultLevel') : t('levelTest.unreliableLevel')}
        </p>
        <p className="flex flex-wrap items-baseline gap-x-4 font-serif font-normal">
          <span
            className={cn('text-7xl', result.reliable ? 'text-ink' : 'text-fg-muted')}
            data-testid="result-level"
          >
            {result.level}
          </span>
          <span className="text-heading text-fg-muted">{t(`settings.levels.${result.level}`)}</span>
        </p>
        {applied && (
          <p className="mt-2 text-lead text-fg" role="status">
            {outcome.firstTest
              ? t('levelTest.resultFirst', { level: result.level })
              : from === result.level
                ? t('levelTest.resultSame', { level: result.level })
                : t('levelTest.resultChanged', { from, to: result.level })}
          </p>
        )}
        {result.reliable && (
          <p className="text-body text-fg-muted">
            {next === null
              ? t('levelTest.atTop')
              : t(
                  result.nearNext
                    ? 'levelTest.nearNext'
                    : pct(result.nextRatio ?? 0) < 10
                      ? 'levelTest.towardNextNone'
                      : 'levelTest.towardNext',
                  { next, nextTo: levelDative(next), pct: pct(result.nextRatio ?? 0) },
                )}
          </p>
        )}
      </div>

      {!result.reliable && result.unreliableReason && (
        <section
          aria-labelledby="unreliable-title"
          className="flex flex-col gap-3 rounded-card bg-field p-6"
          data-testid="result-unreliable"
        >
          <h2 id="unreliable-title" className="font-serif text-word font-normal text-ink">
            {t('levelTest.unreliableTitle')}
          </h2>
          <p className="text-body text-fg">
            {t(`levelTest.unreliable.${result.unreliableReason}`, {
              pct: formatPercent(result.falseAlarm),
            })}
          </p>
          {!applied && (
            <>
              <p className="text-ui text-fg-muted">
                {t('levelTest.unreliableKept', { level: from })}
              </p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Button wrap onClick={retake}>
                  {t('levelTest.retake')}
                </Button>
                <Button variant="ghost" wrap onClick={useAnyway}>
                  {t('levelTest.useAnyway')}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {(result.reliable || applied) && (
        <section className="flex flex-col gap-4 px-2">
          <h2 className="font-serif text-word font-normal text-ink">{t('levelTest.ladder')}</h2>
          <LevelLadder level={result.level} ratios={result.ratios} />
        </section>
      )}

      <div className="flex flex-col gap-1 px-2 text-ui text-fg-muted">
        {result.reliable && outcome.marked > 0 && (
          <p>{t('levelTest.markedKnown', { count: outcome.marked })}</p>
        )}
        <p>
          {t('levelTest.duration', {
            count: outcome.questions,
            time: formatDuration(outcome.durationMs),
          })}
        </p>
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-4 md:mt-0">
        <Link
          to="/"
          replace
          className={buttonClasses({
            // While the result waits for a decision, "take it again" is the main action.
            variant: result.reliable || applied ? 'primary' : 'secondary',
            size: 'lg',
            fullWidth: true,
          })}
        >
          {fromOnboarding ? t('levelTest.continue') : t('levelTest.home')}
        </Link>
        {(result.reliable || applied) && (
          <Button variant="ghost" fullWidth onClick={retake}>
            {t('levelTest.retake')}
          </Button>
        )}
      </div>
    </div>
  );
}
