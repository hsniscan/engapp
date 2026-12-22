import type { ElementType, ReactNode } from 'react';
import { cn } from './cn';

/** The look of a section title, for a heading that cannot use SectionHeader itself. */
export const sectionTitleClass = 'text-body font-semibold text-fg';

export interface EyebrowProps {
  children: ReactNode;
  className?: string;
  as?: ElementType;
}

/** The one small label above a title or a group (13 px, sentence case, muted). */
export function Eyebrow({ children, className, as: Comp = 'p' }: EyebrowProps) {
  return (
    <Comp
      className={cn(
        'text-meta text-fg-muted',
        className,
      )}
    >
      {children}
    </Comp>
  );
}

export interface SectionHeaderProps {
  title: ReactNode;
  /** Heading level; sections of a page are h2. */
  as?: 'h2' | 'h3';
  id?: string;
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** One quiet action on the right, e.g. a "Tümü" link (use buttonClasses ghost sm). */
  action?: ReactNode;
  className?: string;
}

/**
 * Title of a section inside a page or a sheet: 16 px semibold sans, as in the "Oku" sample. The
 * serif is for page, sheet and dialog titles only (ADR 0092).
 */
export function SectionHeader({
  title,
  as: H = 'h2',
  id,
  eyebrow,
  description,
  action,
  className,
}: SectionHeaderProps) {
  return (
    <div className={cn('mb-3 flex flex-wrap items-center justify-between gap-x-3 px-2', className)}>
      {/* With large text the action goes under the title instead of squeezing it. */}
      <div className="flex min-w-0 flex-[1_1_7rem] flex-col gap-1">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <H id={id} className={sectionTitleClass}>
          {title}
        </H>
        {description && <p className="text-meta text-fg-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center">{action}</div>}
    </div>
  );
}
