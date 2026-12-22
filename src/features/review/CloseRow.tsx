// The top row of the study, practice and level test screens: they draw it themselves, so the end
// screen can be the night block from edge to edge.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Icon, Tooltip } from '@/ui';

/** "Oturumu bitir" (×). */
export function StudyClose() {
  const { t } = useTranslation();
  return (
    <Tooltip content={t('review.endSession')}>
      <Link
        to="/"
        aria-label={t('review.endSession')}
        data-testid="study-close"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-field text-ink transition-colors duration-(--duration-micro) hover:bg-field-hover"
      >
        <Icon name="x" size={22} />
      </Link>
    </Tooltip>
  );
}

/** The × on a row of its own (`end`: at its right); stays in reach while a long card scrolls. */
export function CloseRow({ end }: { end?: ReactNode }) {
  return (
    <div className="safe-top sticky top-0 z-20 bg-canvas">
      <div className="mx-auto flex h-14 w-full max-w-(--page-reading) items-center justify-between gap-3 px-4 sm:px-6">
        <StudyClose />
        {end}
      </div>
    </div>
  );
}
