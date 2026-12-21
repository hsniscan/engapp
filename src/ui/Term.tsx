import type { ElementType, ReactNode } from 'react';
import { cn } from './cn';

export interface TermProps {
  children: ReactNode;
  /** display 56 (card) · title 26 (word detail header, sheet) · lead 20 (rows) */
  size?: 'display' | 'title' | 'lead';
  italic?: boolean;
  as?: ElementType;
  className?: string;
}

const sizes = {
  display: 'text-display font-normal',
  title: 'text-heading font-normal',
  lead: 'text-title font-normal',
} as const;

/**
 * An English word or sentence: Newsreader, lang="en". Everything the learner learns is set in
 * the serif; everything the app says is Instrument Sans (docs/design.md → Typography).
 */
export function Term({ children, size = 'lead', italic, as: Comp = 'span', className }: TermProps) {
  return (
    <Comp lang="en" className={cn('font-serif', sizes[size], italic && 'italic', className)}>
      {children}
    </Comp>
  );
}
