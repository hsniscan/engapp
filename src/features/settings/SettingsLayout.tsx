import { useContext, useId, type ReactNode } from 'react';
import { cn } from '@/ui';
import { SoloSectionContext } from './soloSection';

/** A titled group of rows: a serif title and one pale field, without lines (ADR 0092). */
export function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  /** Anchor id: old deep links (/settings#veri) and in-page links land here. */
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  const solo = useContext(SoloSectionContext);
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-20">
      <div className={cn('flex flex-col gap-1 px-2', !(solo && !description) && 'mb-3')}>
        <h2
          id={headingId}
          className={solo ? 'sr-only' : 'font-serif text-word font-normal text-ink'}
        >
          {title}
        </h2>
        {description && <p className="text-ui text-fg-muted">{description}</p>}
      </div>
      {/* Buttons and fields on the pale field are the page's white, so they stand out. */}
      <div className="overflow-hidden rounded-card bg-surface py-2 [--field:var(--canvas)] [--tab-current:var(--accent-soft)]">
        {children}
      </div>
    </section>
  );
}

/** One settings row: text on the left, control on the right (stacked on phones when `stack`). */
export function SettingsRow({
  label,
  description,
  children,
  stack,
  className,
}: {
  label?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  stack?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-14 gap-x-6 gap-y-3 px-5 py-3.5',
        stack ? 'flex-col' : 'flex-col max-sm:[&>a]:self-start max-sm:[&>button]:self-start sm:flex-row sm:items-center',
        className,
      )}
    >
      {(label || description) && (
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {label && <div className="text-body font-medium text-fg">{label}</div>}
          {description && <div className="text-meta text-fg-muted">{description}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
