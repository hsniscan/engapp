import * as RadixToast from '@radix-ui/react-toast';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';
import { getToasts, subscribeToasts, toast, type ToastTone } from './toast-store';

const toneIcon: Record<ToastTone, IconName | null> = {
  neutral: null,
  success: 'check',
  warn: 'alert',
  danger: 'alert',
};
const toneColor: Record<ToastTone, string> = {
  neutral: '',
  success: 'text-success-text',
  warn: 'text-warn-text',
  danger: 'text-danger-text',
};

/** Mount once near the root. Renders toasts queued with `toast()`. */
export function Toaster() {
  const { t } = useTranslation();
  const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  return (
    <RadixToast.Provider swipeDirection="down" label={t('a11y.notifications')}>
      {items.map((item) => {
        const tone = item.tone ?? 'neutral';
        const icon = toneIcon[tone];
        return (
          <RadixToast.Root
            key={item.id}
            open={item.open}
            duration={item.duration ?? 5000}
            onOpenChange={(open) => {
              if (!open) toast.dismiss(item.id);
            }}
            type={tone === 'danger' ? 'foreground' : 'background'}
            className={cn(
              'pointer-events-auto flex w-full items-center gap-3 rounded-lg bg-fg py-2.5 pr-2 pl-4 text-fg-inverse shadow-overlay',
              'data-[state=open]:animate-toast-in data-[state=closed]:animate-fade-out',
              'data-[swipe=move]:translate-y-(--radix-toast-swipe-move-y) data-[swipe=end]:animate-fade-out',
            )}
          >
            {icon && (
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full bg-fg-inverse',
                  toneColor[tone],
                )}
              >
                <Icon name={icon} size={16} strokeWidth={2} />
              </span>
            )}
            {/* Large text: the action goes under the words when both do not fit on a line. */}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
              <div className="flex min-w-[min(100%,8rem)] flex-1 flex-col gap-0.5 py-0.5">
                <RadixToast.Title className="text-ui font-medium wrap-break-word">{item.title}</RadixToast.Title>
                {item.description && (
                  <RadixToast.Description className="max-h-[40dvh] overflow-y-auto text-meta wrap-break-word opacity-80">
                    {item.description}
                  </RadixToast.Description>
                )}
              </div>
              {item.action && (
                <RadixToast.Action
                  altText={item.action.altText ?? item.action.label}
                  onClick={item.action.onClick}
                  className="hit-44 -ml-3 min-h-9 rounded-full px-3 text-left text-ui font-semibold text-accent-on-inverse hover:bg-fg-inverse/10 focus-visible:outline-fg-inverse"
                >
                  {item.action.label}
                </RadixToast.Action>
              )}
            </div>
            <RadixToast.Close
              aria-label={t('a11y.dismiss')}
              className="hit-44 flex size-9 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100 focus-visible:outline-fg-inverse"
            >
              <Icon name="x" size={18} />
            </RadixToast.Close>
          </RadixToast.Root>
        );
      })}
      <RadixToast.Viewport
        className={cn(
          'fixed inset-x-0 z-50 mx-auto flex w-full max-w-md flex-col gap-2 px-4 outline-none',
          // --toast-bottom: a screen with its own bottom bar (the study session) lifts toasts above it.
          'bottom-[var(--toast-bottom,calc(var(--nav-height)+var(--nav-fab-rise)+env(safe-area-inset-bottom)+12px))] md:right-6 md:bottom-[var(--toast-bottom,1.5rem)] md:left-auto md:mx-0 md:px-0',
        )}
      />
    </RadixToast.Provider>
  );
}
