import type { ReactNode } from 'react';
import { cn } from './cn';

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  /** One primary action (and at most one secondary). */
  action?: ReactNode;
  /**
   * plain: on the page (default) · card / placeholder: on a pale field, for an empty section
   * inside a page · error: same as plain.
   */
  tone?: 'plain' | 'card' | 'placeholder' | 'error';
  /** The title is the only visible title of the screen (a missing page, an error): serif, large. */
  pageTitle?: boolean;
  /** Smaller padding, for an empty section inside a page. */
  compact?: boolean;
  className?: string;
}

/** Empty, offline and error states: a short headline, one line, one button. Nothing else. */
export function EmptyState({
  title,
  description,
  action,
  tone = 'plain',
  pageTitle,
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
          pageTitle ? 'font-serif text-sheet font-normal text-ink' : 'text-body font-semibold text-fg',
        )}
      >
        {title}
      </h2>
      {description && (
        <p className={cn('max-w-prose text-body text-fg-muted', pageTitle ? 'mt-2' : 'mt-1')}>
          {description}
        </p>
      )}
      {action && (
        <div className={cn('flex flex-wrap items-center gap-2', pageTitle ? 'mt-6' : 'mt-4')}>
          {action}
        </div>
      )}
    </div>
  );
}
