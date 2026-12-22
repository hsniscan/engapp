// End of a practice round: the night end screen of the study session (decision 0092). It says
// nothing about the day: practice changes neither the schedule nor the streak.
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { CardView } from '@/data';
import { type PracticeRound, summarizeRound } from '@/domain/practice';
import { MAX_HARD_WORDS } from '@/domain/sessionResult';
import { possessiveAccusativeSuffix } from '@/domain/trSuffix';
import type { Id } from '@/domain/types';
import { type PracticeParams, practiceHref } from '@/features/extra/links';
import { EndScreen, endPrimaryButton, endTextButton } from '@/features/review/EndScreen';
import { formatDuration } from '@/features/stats/format';

export interface PracticeSummaryProps {
  round: PracticeRound;
  views: ReadonlyMap<Id, CardView>;
  timeMs: number;
  params: PracticeParams;
}

export function PracticeSummary({ round, views, timeMs, params }: PracticeSummaryProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { cards, knownFirstTry: known, hardest } = summarizeRound(round, Infinity);
  // Two cards of one word are one line.
  const hard = new Map(
    hardest.flatMap((id) => {
      const v = views.get(id);
      if (!v) return [];
      const senses = v.sense ? [v.sense] : v.senses;
      const meaning = senses.map((x) => x.meaning_tr_override?.trim() || x.meaning_tr).filter(Boolean).join(', ');
      return [[v.note.id, { id: v.note.id, term: v.note.term, meaning }] as const];
    }),
  );

  return (
    <EndScreen
      testId="practice-summary"
      title={t('practice.summary.title')}
      lines={
        <p data-testid="summary-words">
          {known === 0
            ? t('practice.summary.practised', { count: cards })
            : known === cards
              ? t('practice.summary.allKnown')
              : t('practice.summary.known', {
                  count: cards,
                  known,
                  suffix: possessiveAccusativeSuffix(known),
                })}
        </p>
      }
      quiet={`${formatDuration(timeMs)} · ${t('practice.summary.scheduleSame')}`}
      hardTitle={t('practice.summary.hardest')}
      hard={[...hard.values()].slice(0, MAX_HARD_WORDS)}
    >
      <Link to="/" className={endPrimaryButton}>
        {t('review.summary.finish')}
      </Link>
      <div className="flex flex-wrap">
        <div className="flex flex-auto">
          <button
            type="button"
            onClick={() => void navigate(practiceHref(params))}
            className={endTextButton}
          >
            {t('practice.summary.again')}
          </button>
        </div>
        <div className="flex flex-auto">
          <Link to="/study/more" className={endTextButton}>
            {t('practice.backToMore')}
          </Link>
        </div>
      </div>
    </EndScreen>
  );
}
