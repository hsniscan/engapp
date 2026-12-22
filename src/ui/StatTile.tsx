import type { ReactNode } from 'react';
import { cn } from './cn';

export interface StatTileProps {
  value: ReactNode;
  label: ReactNode;
  /** Small unit after the value ("gün", "%"). */
  unit?: ReactNode;
  /** One line under the label: a delta or hint ("Bu hafta +12"). */
  hint?: ReactNode;
  /** Card around the tile (default) or bare (inside another card). */
  bare?: boolean;
  className?: string;
}

/**
 * One number with its label. Value on top (26 px serif, tabular), label under it, so a
 * row of tiles keeps the values on one baseline even when a label wraps (review O-7).
 */
export function StatTile({ value, label, unit, hint, bare, className }: StatTileProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1',
        !bare && 'rounded-card bg-surface p-4',
        className,
      )}
    >
      <p className="tabular flex flex-wrap items-baseline gap-x-1 font-serif text-heading font-normal text-ink">
        {value}
        {unit && <span className="font-sans text-meta tracking-normal text-fg-muted">{unit}</span>}
      </p>
      <p className="text-meta text-fg-muted">{label}</p>
      {hint && <p className="text-caption font-semibold text-accent-text">{hint}</p>}
    </div>
  );
}
