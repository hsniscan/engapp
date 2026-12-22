// The one note of Bugün (ADR 0092): load, streak protection, the counting rule, the FSRS offer,
// interests, the level test. A quiet pale field like the rows under it (PlaceRow): a title, a
// short body, and optional actions (tonal / secondary / ghost; the Today block keeps the only
// primary button) or a close button.
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, IconButton } from '@/ui';

export interface HomeNoteProps extends Omit<ComponentPropsWithRef<'section'>, 'title'> {
  /** Id of the title (the section is labelled by it). */
  titleId: string;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
}

export function HomeNote({
  titleId,
  title,
  children,
  actions,
  onClose,
  className,
  ...rest
}: HomeNoteProps) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex flex-col gap-3 rounded-3xl bg-surface px-6 py-5', className)}
      {...rest}
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={titleId} className="text-lead font-semibold text-fg">
            {title}
          </h2>
          {children && <div className="flex flex-col gap-1 text-ui text-fg-muted">{children}</div>}
        </div>
        {onClose && (
          <IconButton
            icon="x"
            label={t('common.close')}
            tooltip={false}
            size="sm"
            className="-mt-2 -mr-3 shrink-0"
            onClick={onClose}
          />
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </section>
  );
}
