// End of a "Cümle yapısı" round: the night end screen of a study session. Nothing about the day:
// the round changes neither the schedule nor the streak.
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { type PartsQuiz, summarizeParts } from '@/domain/partsQuiz';
import { possessiveAccusativeSuffix } from '@/domain/trSuffix';
import { EndScreen, endPrimaryButton, endTextButton } from '@/features/review/EndScreen';
import { PART_KEY } from '@/features/sentence';
import { PARTS_HREF } from './links';

export function PartsSummary({ done }: { done: readonly PartsQuiz[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { sentences: count, firstTry, skipped, hardest } = summarizeParts(done);
  return (
    <EndScreen
      testId="parts-summary"
      title={t('partsStudy.summary.title')}
      lines={
        <>
          <p data-testid="summary-words">
            {firstTry === count
              ? t('partsStudy.summary.all', { count })
              : firstTry > 0
                ? t('partsStudy.summary.firstTry', {
                    count,
                    known: firstTry,
                    suffix: possessiveAccusativeSuffix(firstTry),
                  })
                : t(skipped === count ? 'partsStudy.summary.looked' : 'partsStudy.summary.studied', {
                    count,
                  })}
          </p>
          {hardest && (
            <p className="mt-1" data-testid="summary-hardest">
              {t(`partsStudy.summary.hardest.${PART_KEY[hardest]}`)}
            </p>
          )}
        </>
      }
      quiet={t('practice.summary.scheduleSame')}
      hardTitle=""
      hard={[]}
    >
      <Link to="/" className={endPrimaryButton}>
        {t('review.summary.finish')}
      </Link>
      <div className="flex flex-wrap">
        <div className="flex flex-auto">
          <button type="button" onClick={() => void navigate(PARTS_HREF)} className={endTextButton}>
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
