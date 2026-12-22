import { cn } from '@/ui';

/**
 * The views of a screen as pills (ADR 0092): the chosen one is night blue. Buttons with
 * aria-pressed, so each stays in the Tab order and keeps the focus when the view changes.
 */
export function ViewPills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** Accessible name of the group. */
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'tabular min-h-11 rounded-full px-[min(1rem,18px)] py-1 text-[min(0.9375rem,20px)] leading-tight font-semibold sm:px-5',
            'transition-colors duration-(--duration-micro)',
            o.value === value
              ? 'bg-accent text-accent-fg'
              : 'bg-field text-fg hover:bg-field-hover',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
