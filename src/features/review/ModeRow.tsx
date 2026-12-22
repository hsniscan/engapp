import { useTranslation } from 'react-i18next';
import type { StudyMode } from '@/domain/studyMode';
import { ListRow } from '@/ui';
import { modeText } from './modeText';
import { modeLeft, type StudyModeCount } from './studyModes';

/** An optional mode as a plain row: its name, what it asks, how many words it has now. */
export function ModeRow({
  mode,
  count,
  testId,
}: {
  mode: StudyMode;
  count: StudyModeCount;
  testId: string;
}) {
  const { t } = useTranslation();
  const n = modeLeft(count);
  return (
    <ListRow
      to={`/study?mode=${mode}`}
      gutter="page"
      testId={testId}
      title={modeText(t, mode, 'name')}
      // A mode with nothing today says when its words come instead.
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
