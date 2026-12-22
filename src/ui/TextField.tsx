import type { ComponentPropsWithRef } from 'react';
import { cn } from './cn';
import { Field, controlClasses, type FieldOwnProps } from './Field';
import { Icon, type IconName } from './Icon';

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
              size === 'lg' ? 'h-14' : 'h-12',
              leadingIcon ? (size === 'lg' ? 'pr-4 pl-13' : 'pr-4 pl-11') : 'px-4.5',
              className,
            )}
            {...rest}
          />
        </div>
      )}
    </Field>
  );
}
