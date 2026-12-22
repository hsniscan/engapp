// Small shared pieces of the Kelimeler screens.
import type { ReactNode } from 'react';
import { cn } from '@/ui';

/**
 * A chip label with its count ("Yeni 12"). The count is muted, and a real space separates it
 * from the label so screen readers say "Yeni 12" rather than "Yeni12".
 */
export function ChipCount({
  label,
  count,
  selected,
}: {
  label: ReactNode;
  count: number;
  selected?: boolean;
}) {
  return (
    <>
      {label}{' '}
      <span className={cn(selected ? 'font-normal' : 'text-fg-muted')}>
        {count.toLocaleString('tr-TR')}
      </span>
    </>
  );
}
