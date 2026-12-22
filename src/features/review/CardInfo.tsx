// "Kelime bilgisi" in the card's menu (ADR 0092): what used to stand above the word as pills. The
// stage and what the stages mean, how often the card was forgotten, and the word's level.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { CardView } from '@/data';
import { isStruggling } from '@/domain/leech';
import { LeechBadge } from '@/features/leech';
import { LevelBadge } from '@/features/levels/LevelBadge';
import { LevelExplanation } from '@/features/levels/LevelDetails';
import { useCardLevel } from '@/features/levels/useWordLevel';
import { Dialog } from '@/ui';
import { stageChipLabel, wordShows } from './study';

export interface CardInfoProps {
  view: CardView;
  /** The answer shows: the title may name the word (before, it would give the answer away). */
  revealed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CardInfoDialog({ view, revealed, open, onOpenChange }: CardInfoProps) {
  const { t } = useTranslation();
  const level = useCardLevel(view);
  const { card, note } = view;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={wordShows(view, revealed) ? <span lang="en">{note.term}</span> : t('study.info.menu')}
    >
      <div className="flex flex-col gap-5 pt-1 pl-1" data-testid="card-info">
        <div className="flex flex-col items-start gap-1.5">
          <p className="text-lead font-semibold text-fg" data-testid="card-stage">
            {stageChipLabel(card, t)}
          </p>
          <p className="text-ui text-fg-muted">{t('study.stage.explain')}</p>
          {isStruggling(card.lapses) && <LeechBadge lapses={card.lapses} />}
        </div>
        {level && (
          <div className="flex flex-col items-start gap-1.5">
            <p className="flex items-center gap-2 text-lead font-semibold text-fg">
              {t('study.info.level')}
              <LevelBadge level={level} />
            </p>
            <LevelExplanation level={level} />
            <p className="text-ui text-fg-muted">{t('wordLevel.changeHint')}</p>
            {/* The level lists ask for credit (CC BY-SA): one tap from every level shown. */}
            <Link
              to="/settings/kaynaklar"
              className="flex min-h-11 items-center rounded-full text-ui text-accent-text underline underline-offset-4"
            >
              {t('sources.title')}
            </Link>
          </div>
        )}
      </div>
    </Dialog>
  );
}
