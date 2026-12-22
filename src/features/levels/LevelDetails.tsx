import { useTranslation } from 'react-i18next';
import type { WordLevel } from '@/domain/level';
import { useCorrectionLine } from './levelText';

/** Where a level comes from, in a sentence or two, with the Turkish-learner correction. */
export function LevelExplanation({ level }: { level: WordLevel }) {
  const { t } = useTranslation();
  const auto = level.auto;
  const correction = useCorrectionLine(level.source === 'user' ? null : level);
  const autoCorrection = useCorrectionLine(level.source === 'user' ? auto : null);
  return (
    <div className="flex flex-col gap-2 text-ui text-fg-muted" data-testid="level-explanation">
      <p>
        <span className="font-medium text-fg">{t(`wordLevel.source.${level.source}`)}</span>
        {': '}
        {t(`wordLevel.sourceHint.${level.source}`)}
      </p>
      {correction && <p className="text-fg">{correction}</p>}
      {level.source === 'user' && (
        <p>
          {auto
            ? t('wordLevel.autoWas', {
                level: auto.cefr,
                source: t(`wordLevel.source.${auto.source}`),
              })
            : t('wordLevel.autoUnknown')}
          {autoCorrection && <> {autoCorrection}</>}
        </p>
      )}
    </div>
  );
}
