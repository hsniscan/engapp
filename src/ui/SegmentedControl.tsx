import { useId } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
}

export interface SegmentedControlProps<V extends string> {
  /** Accessible name of the group (a visible legend unless hideLegend). */
  legend: string;
  hideLegend?: boolean;
  /** The legend stands among settings rows and looks like their labels; default: a form label. */
  rowLabel?: boolean;
  options: SegmentedOption<V>[];
  value: V;
  onValueChange: (value: V) => void;
  className?: string;
  name?: string;
}

/**
 * A single choice among 2–4 options (e.g. theme: Sistem / Açık / Koyu), or switching between
 * 2–3 views of the same place (Destelerim / Kelime Bankası). 44 px segments.
 * Built on native radio inputs: arrow keys, form semantics and screen readers work for free.
 */
export function SegmentedControl<V extends string>({
  legend,
  hideLegend,
  rowLabel,
  options,
  value,
  onValueChange,
  className,
  name,
}: SegmentedControlProps<V>) {
  const autoName = useId();
  const groupName = name ?? autoName;
  return (
    <fieldset className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <legend
        className={cn(
          rowLabel ? 'mb-2 text-body font-medium text-fg' : 'mb-1.5 px-2 text-ui text-fg-muted',
          hideLegend && 'sr-only',
        )}
      >
        {legend}
      </legend>
      {/* Equal segments; with large text a segment keeps its words and the row wraps. */}
      <div className="flex flex-wrap gap-1 rounded-3xl bg-field p-1.5">
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <label
              key={opt.value}
              className={cn(
                'relative flex min-h-11 min-w-fit flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-control px-3 py-1 text-center text-ui leading-tight font-semibold',
                'transition-[background-color,color,box-shadow] duration-(--duration-micro) ease-standard',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
                selected ? 'bg-tab-current text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={opt.value}
                checked={selected}
                onChange={() => onValueChange(opt.value)}
                className="sr-only"
              />
              {opt.icon && <Icon name={opt.icon} size={16} />}
              {opt.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
