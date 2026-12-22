import type { ReactNode } from 'react';
import { cn } from './cn';
import type { IconName } from './Icon';

export interface EmptyStateProps {
  /** @deprecated ADR 0092: empty states are words only. Accepted, never drawn. */
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  /** One primary action (and at most one secondary). */
  action?: ReactNode;
  /**
   * plain: on the page (default) · card / placeholder: on a pale field, for an empty section
   * inside a page · error: same as plain.
   */
  tone?: 'plain' | 'card' | 'placeholder' | 'error';
  /** Smaller padding/title, for an empty section inside a page. */
  compact?: boolean;
  className?: string;
}

/** Empty, offline and error states: a short headline, one line, one button. Nothing else. */
export function EmptyState({
  title,
  description,
  action,
  tone = 'plain',
  compact,
  className,
}: EmptyStateProps) {
  const field = tone === 'card' || tone === 'placeholder';
  return (
    <div
      className={cn(
        'flex flex-col items-start',
        field && 'rounded-card bg-surface',
        compact ? 'px-5 py-5' : field ? 'px-6 py-7' : 'px-2 py-6',
        className,
      )}
    >
      <h2
        className={cn(
          'font-serif font-normal text-ink',
          compact ? 'text-word' : 'text-sheet',
        )}
      >
        {title}
      </h2>
      {description && (
        <p className={cn('max-w-prose text-body text-fg-muted', compact ? 'mt-1' : 'mt-2')}>
          {description}
        </p>
      )}
      {action && (
        <div className={cn('flex flex-wrap items-center gap-2', compact ? 'mt-4' : 'mt-6')}>
          {action}
        </div>
      )}
    </div>
  );
}
