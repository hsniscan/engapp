import type { ElementType, ReactNode } from 'react';
import { cn } from './cn';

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

/** Title of a section inside a page: 23 px serif, optional eyebrow/description/action. */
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
    <div className={cn('mb-3 flex items-center justify-between gap-3 px-2', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <H id={id} className="font-serif text-word font-normal text-ink">
          {title}
        </H>
        {description && <p className="text-meta text-fg-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center">{action}</div>}
    </div>
  );
}
