// One section of İlerleme (ADR 0092): straight on the page, a short title, one key number in the
// serif and one quiet line; the chart or rows follow. No card around it.
import type { ReactNode } from 'react';
import { cn } from '@/ui';

export interface KeySectionProps {
  id: string;
  title: ReactNode;
  /** The key number ("80", "%92"). Without one the section starts with its text. */
  value?: ReactNode;
  /** Small unit after the number ("gün"). */
  unit?: ReactNode;
  /** One line under the number. */
  note?: ReactNode;
  /** One quiet action beside the title. */
  action?: ReactNode;
  valueTestId?: string;
  testId?: string;
  className?: string;
  children?: ReactNode;
}

export function KeySection({
  id,
  title,
  value,
  unit,
  note,
  action,
  valueTestId,
  testId,
  className,
  children,
}: KeySectionProps) {
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className={cn('flex min-w-0 flex-col gap-5 px-2', className)}
    >
      <div className="flex flex-col gap-1">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h2 id={id} className="text-body font-semibold text-fg">
            {title}
          </h2>
          {action}
        </div>
        {value != null && (
          <p className="tabular flex flex-wrap items-baseline gap-x-2 font-serif text-display text-ink">
            <span data-testid={valueTestId}>{value}</span>
            {unit && (
              <span className="font-sans text-ui tracking-normal text-fg-muted">{unit}</span>
            )}
          </p>
        )}
        {note && <p className="text-ui text-fg-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** A small "why / how is this counted" line that opens on demand. */
export function QuietDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group text-meta text-fg-muted">
      <summary className="flex min-h-11 w-fit items-center rounded-full text-ui font-medium text-accent-text underline-offset-4 hover:underline">
        {label}
      </summary>
      <div className="flex flex-col gap-2 pb-1">{children}</div>
    </details>
  );
}
