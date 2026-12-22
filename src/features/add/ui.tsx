// Small building blocks shared by the Ekle screens (v0.5.2 "Çam", ADR 0068): a choice with
// its hint, a quiet notice, and the sticky bottom bar of capture/preview screens. Built only from
// design tokens and `@/ui`, so every Ekle screen looks the same.
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { Button, cn, Icon, TabHeader, type IconName } from '@/ui';
import { openAddSheet } from './addSheetStore';

/**
 * The frame of every screen behind the (+) sheet (docs/design.md §4.11): `PageFrame reading`
 * with the source as title and a back link "‹ Ekle" that returns to where the sheet was opened
 * and opens it again (on a cold start, e.g. a PWA shortcut, it opens the sheet over Bugün).
 * Pass `back` for a sub-step whose parent is a page (a job preview → the jobs list).
 */
export function AddFlowPage({
  title,
  description,
  actions,
  back,
  width = 'reading',
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  width?: 'reading' | 'wide';
  children?: ReactNode;
}) {
  return (
    <div
      className="mx-auto w-full max-w-(--page-wide) px-4 pt-8 pb-10 sm:px-6 md:pt-10 lg:px-10"
    >
      {/* The same left edge as every other page (ui/PageFrame). */}
      <div className={width === 'reading' ? 'max-w-(--page-reading)' : undefined}>
        {back ? null : <BackToAdd />}
        <TabHeader title={title} description={description} actions={actions} back={back} />
        {children}
      </div>
    </div>
  );
}

/** "‹ Ekle": back to the previous screen with the Add sheet open again. */
export function BackToAdd() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const back = () => {
    // 'default' = the first entry of this session: nothing in the app to go back to.
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/', { replace: true });
    // After the route change has rendered, so the sheet opens over the page it came from.
    window.setTimeout(() => openAddSheet(), 0);
  };
  return (
    <button
      type="button"
      onClick={back}
      data-testid="add-back"
      className="mb-2 inline-flex h-11 w-fit items-center gap-1 rounded-full pr-3 pl-1 text-ui font-medium text-fg-muted hover:bg-hover hover:text-fg"
    >
      <Icon name="chevron-left" size={20} />
      {t('add.backToSheet')}
    </button>
  );
}

/**
 * One way on: a wide pill and, under it, its hint as one quiet line. `primary` is the screen's
 * one night-blue action; the others are pale.
 */
export function ChoiceButton({
  primary,
  title,
  hint,
  loading,
  disabled,
  onClick,
  testId,
}: {
  primary?: boolean;
  /** @deprecated Choices are words only (ADR 0092). Accepted, never drawn. */
  icon?: IconName;
  title: string;
  hint?: string;
  loading?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  testId?: string;
}) {
  const hintId = useId();
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={primary ? 'primary' : 'secondary'}
        size="lg"
        fullWidth
        wrap
        loading={loading}
        disabled={disabled}
        onClick={onClick}
        data-testid={testId}
        aria-describedby={hint ? hintId : undefined}
      >
        {title}
      </Button>
      {hint && (
        <p id={hintId} className="px-2 text-ui text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** One quiet line: "not on this device", "nothing found", an error. */
export function Notice({
  children,
  tone = 'muted',
  className,
  testId,
}: {
  children: ReactNode;
  tone?: 'muted' | 'danger';
  className?: string;
  testId?: string;
}) {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      data-testid={testId}
      className={cn(
        'px-2 text-ui',
        tone === 'danger' ? 'text-danger-text' : 'text-fg-muted',
        className,
      )}
    >
      {children}
    </p>
  );
}

/**
 * The sticky bottom bar of a capture/preview screen: on the page colour, no line, above the tab bar
 * on phones, at the bottom of the page from 768 px. Bleeds to the page gutters.
 */
export function StickyBar({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'sticky bottom-[calc(var(--nav-height)+var(--nav-fab-rise)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 bg-canvas px-4 pt-3 pb-6 sm:-mx-6 sm:px-6 md:bottom-0 md:pb-3 lg:-mx-10 lg:px-10',
        // The page does not show again between this bar and the floating tab bar.
        "after:absolute after:inset-x-0 after:top-full after:h-(--nav-height) after:bg-canvas after:content-[''] md:after:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
