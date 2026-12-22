import * as RadixDialog from '@radix-ui/react-dialog';
import { useRef, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { IconButton } from './IconButton';

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Element that opens the dialog (rendered with asChild). */
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Action row, right-aligned on wide screens, stacked full-width on phones. */
  footer?: ReactNode;
  /**
   * 'responsive' (default): bottom sheet below 640 px, centred dialog above.
   * 'sheet': always a bottom sheet. 'dialog': always centred.
   */
  variant?: 'responsive' | 'sheet' | 'dialog';
  hideClose?: boolean;
  /** Centre the title and description (the reader's word sheet). */
  centerTitle?: boolean;
  /**
   * false: no scrim and the page stays usable behind (the reader's word sheet: tap the next
   * word while it is open). Default true.
   */
  modal?: boolean;
  /**
   * A press or a focus change outside, before it closes the dialog; `preventDefault()` keeps it
   * open. `e.type` ends in 'pointerDownOutside' or 'focusOutside'.
   */
  onInteractOutside?: ComponentProps<typeof RadixDialog.Content>['onInteractOutside'];
  className?: string;
}

const placement = {
  responsive:
    'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-sheet pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out ' +
    'sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-[min(calc(100vw-2rem),30rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:pb-6 sm:[--sheet-offset:12px] sm:data-[state=open]:animate-pop-in sm:data-[state=closed]:animate-pop-out',
  sheet:
    'inset-x-0 bottom-0 mx-auto max-h-[92dvh] w-full max-w-xl rounded-t-sheet pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out',
  dialog:
    'top-1/2 left-1/2 w-[min(calc(100vw-2rem),30rem)] -translate-x-1/2 -translate-y-1/2 rounded-sheet pb-6 data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out',
} as const;

export function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  variant = 'responsive',
  hideClose,
  centerTitle = false,
  modal = true,
  onInteractOutside,
  className,
}: DialogProps) {
  const { t } = useTranslation();
  const isSheetish = variant !== 'dialog';
  // Radix only gives the focus back to a `trigger`. A dialog opened from state (a tapped row)
  // remembers what had the focus, so closing it leaves keyboard users where they were.
  const opener = useRef<Element | null>(null);
  return (
    <RadixDialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      modal={modal}
    >
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        {modal && (
          <RadixDialog.Overlay className="fixed inset-0 z-40 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
        )}
        <RadixDialog.Content
          onInteractOutside={onInteractOutside}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(e) => {
            if (!modal || trigger) return;
            e.preventDefault();
            const active = document.activeElement;
            if (active && active !== document.body && active.isConnected) return;
            if (opener.current instanceof HTMLElement) opener.current.focus();
          }}
          className={cn(
            'fixed z-50 flex flex-col overflow-y-auto bg-surface-raised px-5 pt-5 text-fg sm:px-6 sm:pt-6',
            'focus-visible:outline-none',
            placement[variant],
            variant === 'sheet'
              ? 'shadow-sheet'
              : variant === 'responsive'
                ? 'shadow-sheet sm:shadow-overlay'
                : 'shadow-overlay',
            className,
          )}
        >
          {isSheetish && (
            <div
              aria-hidden="true"
              className={cn(
                'mx-auto -mt-2 mb-3 h-1 w-10 shrink-0 rounded-full bg-border-strong/40',
                variant === 'responsive' && 'sm:hidden',
              )}
            />
          )}
          <div className="flex items-start gap-3">
            {/* Balances the close button so a centred title sits in the middle. */}
            {centerTitle && !hideClose && <span aria-hidden="true" className="size-11 shrink-0" />}
            <div
              className={cn(
                'flex min-w-0 flex-1 flex-col gap-1.5 pt-1 pl-1',
                centerTitle && 'items-center text-center',
              )}
            >
              <RadixDialog.Title
                className={cn(
                  'font-serif font-normal text-balance text-ink',
                  variant === 'sheet' ? 'text-sheet' : 'text-heading',
                )}
              >
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="text-ui text-fg-muted">
                  {description}
                </RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
              )}
            </div>
            {!hideClose && (
              <RadixDialog.Close asChild>
                <IconButton
                  icon="x"
                  label={t('common.close')}
                  variant="secondary"
                  tooltip={false}
                />
              </RadixDialog.Close>
            )}
          </div>
          {children && <div className="mt-5">{children}</div>}
          {footer && (
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** Wrap a footer button to close the dialog when clicked. */
export const DialogClose = RadixDialog.Close;
