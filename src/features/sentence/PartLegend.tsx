// What the five colours mean, in words (decision 0095).
import { useTranslation } from 'react-i18next';
import { PART_ROLES } from '@/domain/sentenceParts';
import { cn } from '@/ui';
import { PART_FILL, PART_KEY } from './parts';

export function PartLegend({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <ul className={cn('flex flex-col gap-2', className)} data-testid="part-legend">
      {PART_ROLES.map((r) => (
        <li key={r} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ui">
          <span className={cn('rounded-sm px-2 py-1 font-semibold text-fg', PART_FILL[r])}>
            {t(`sentence.role.${PART_KEY[r]}.name`)}
          </span>
          <span className="text-fg-muted">{t(`sentence.role.${PART_KEY[r]}.ask`)}</span>
        </li>
      ))}
    </ul>
  );
}
