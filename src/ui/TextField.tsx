import type { ComponentPropsWithRef, MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { Field, controlClasses, type FieldOwnProps } from './Field';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';

export interface TextFieldProps
  extends FieldOwnProps, Omit<ComponentPropsWithRef<'input'>, 'size'> {
  leadingIcon?: IconName;
  /** lg: the 56 px search field at the top of a screen. */
  size?: 'md' | 'lg';
  fieldClassName?: string;
}

export function TextField({
  label,
  hint,
  error,
  optional,
  hideLabel,
  leadingIcon,
  size = 'md',
  id,
  className,
  fieldClassName,
  ...rest
}: TextFieldProps) {
  const { t } = useTranslation();
  // Our own × for a search field; the browser's (blue, tiny) is hidden in index.css.
  const clearable = rest.type === 'search' && typeof rest.value === 'string' && rest.value !== '';
  const lg = size === 'lg';
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      className={fieldClassName}
    >
      {({ id: inputId, describedBy, invalid }) => (
        <div className="relative">
          {leadingIcon && (
            <Icon
              name={leadingIcon}
              size={size === 'lg' ? 22 : 20}
              className={cn(
                'pointer-events-none absolute top-1/2 -translate-y-1/2 text-fg-muted',
                size === 'lg' ? 'left-5' : 'left-4',
              )}
            />
          )}
          <input
            id={inputId}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn(
              controlClasses,
              lg ? 'h-14' : 'h-12',
              leadingIcon ? (lg ? 'pl-13' : 'pl-11') : 'pl-4.5',
              rest.type === 'search' ? 'pr-13' : leadingIcon ? 'pr-4' : 'pr-4.5',
              className,
            )}
            {...rest}
          />
          {clearable && (
            <IconButton
              icon="x"
              label={t('common.clearSearch')}
              tooltip={false}
              onClick={clearField}
              className={cn('absolute! top-1/2 -translate-y-1/2', lg ? 'right-2' : 'right-1')}
            />
          )}
        </div>
      )}
    </Field>
  );
}

/** Empties the field as if it were typed (its own onChange runs) and keeps the focus in it. */
function clearField(e: MouseEvent<HTMLButtonElement>) {
  const input = e.currentTarget.parentElement?.querySelector('input');
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
}
