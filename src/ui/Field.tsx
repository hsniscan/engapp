import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { Icon } from './Icon';

export interface FieldOwnProps {
  label: ReactNode;
  /** Helper text under the control. */
  hint?: ReactNode;
  /** Error message; marks the control invalid. */
  error?: ReactNode;
  /** Shows "İsteğe bağlı" next to the label. Required is the norm, optional is marked. */
  optional?: boolean;
  /** Visually hide the label (it stays for screen readers). */
  hideLabel?: boolean;
}

export interface FieldIds {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

/** Label + hint + error frame shared by text inputs, select and textarea. */
export function Field({
  id: idProp,
  label,
  hint,
  error,
  optional,
  hideLabel,
  className,
  children,
}: FieldOwnProps & {
  id?: string;
  className?: string;
  children: (ids: FieldIds) => ReactNode;
}) {
  const { t } = useTranslation();
  const autoId = useId();
  const id = idProp ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={id}
        className={cn(
          'flex items-baseline justify-between gap-2 px-2 text-ui text-fg-muted',
          hideLabel && 'sr-only',
        )}
      >
        <span>{label}</span>
        {optional && (
          <span className="text-meta text-fg-subtle">{t('common.optional')}</span>
        )}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 px-2 text-meta text-danger-text">
          <Icon name="alert" size={16} className="mt-0.5" />
          <span>{error}</span>
        </p>
      ) : (
        hint && (
          <p id={hintId} className="px-2 text-meta text-fg-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/**
 * A pale field without a line (ADR 0092). Its 2 px border is transparent until it says something:
 * focus (the --focus blue, at least 3:1 on every surface) or an error. In forced-colours mode the
 * browser draws the transparent border, so the field never loses its edge there.
 */
export const controlClasses =
  'w-full rounded-control border-2 border-transparent bg-field text-base text-fg ' +
  'placeholder:text-fg-subtle transition-[background-color,border-color] duration-(--duration-micro) ' +
  'hover:bg-field-hover focus-visible:border-focus focus-visible:bg-field focus-visible:outline-none ' +
  'aria-invalid:border-danger-text disabled:opacity-50 disabled:cursor-not-allowed';
