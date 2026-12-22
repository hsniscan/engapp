// One quiet line of Bugün that leads somewhere (ADR 0092): a soft field, a title, a short line.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn, Icon, Skeleton } from '@/ui';

export function PlaceRow({
  to,
  title,
  body,
  term,
  testId,
}: {
  to: string;
  title: ReactNode;
  body?: ReactNode;
  /** The title is English (a text to read): serif, lang="en". */
  term?: boolean;
  testId?: string;
}) {
  return (
    <Link
      to={to}
      data-testid={testId}
      className="flex min-h-18 items-center gap-3 rounded-3xl bg-surface px-6 py-4 transition-colors duration-(--duration-micro) hover:bg-surface-hover"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          lang={term ? 'en' : undefined}
          className={cn(
            'line-clamp-2 wrap-break-word',
            term
              ? 'font-serif text-[1.375rem] leading-7 text-ink'
              : 'text-lead font-semibold text-fg',
          )}
        >
          {title}
        </span>
        {body && <span className="line-clamp-4 text-ui text-fg-muted">{body}</span>}
      </span>
      <Icon name="chevron-right" size={20} className="shrink-0 text-fg-subtle" />
    </Link>
  );
}

/** Keeps the place of a row that is still being read (a title and one line). */
export function PlaceRowSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-testid="place-row-skeleton"
      className="flex min-h-[5.25rem] flex-col justify-center gap-2.5 rounded-3xl bg-surface px-6 py-4"
    >
      <Skeleton className="h-5 w-3/5" />
      <Skeleton className="w-2/5" />
    </div>
  );
}
