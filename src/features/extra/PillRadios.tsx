// One choice among a few short words, as pills that wrap (the "Fotoğraf / PDF / Link" row of the
// approved look). Native radio inputs: arrow keys and screen readers work for free.
import { useId } from 'react';
import { cn } from '@/ui';

export interface PillRadiosProps<V extends string> {
  legend: string;
  options: readonly { value: V; label: string; disabled?: boolean }[];
  value: V;
  onValueChange: (value: V) => void;
}

export function PillRadios<V extends string>({
  legend,
  options,
  value,
  onValueChange,
}: PillRadiosProps<V>) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2.5 px-2 text-ui text-fg-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'relative flex min-h-11 items-center rounded-full px-4 py-2 text-ui font-semibold',
              'transition-colors duration-(--duration-micro) ease-standard',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
              o.disabled
                ? 'cursor-not-allowed bg-field text-fg opacity-45'
                : o.value === value
                  ? 'cursor-pointer bg-accent text-accent-fg'
                  : 'cursor-pointer bg-field text-fg hover:bg-field-hover',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              disabled={o.disabled}
              onChange={() => onValueChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
