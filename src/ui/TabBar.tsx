import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Logo } from './brand/Logo';
import { cn } from './cn';
import { Icon } from './Icon';
import { navItems, profileItem, type NavLinkItem } from './nav';
import type { ReactNode } from 'react';

export interface TabBarProps {
  isActive: (item: NavLinkItem) => boolean;
  onAdd?: () => void;
  addOpen?: boolean;
  addSection?: boolean;
}

/**
 * Phone navigation (< 768 px, ADR 0092): a floating pale pill with the three places as words
 * and, beside it, the round (+). No icons: three words are read faster than five symbols.
 * The labels grow with the user's text size up to 17 px, so they stay on one line at 160 %.
 */
export function TabBar({ isActive, onAdd, addOpen, addSection }: TabBarProps) {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-linear-to-t from-canvas from-60% to-transparent pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
      <nav
        aria-label={t('nav.primary')}
        className="pointer-events-auto mx-auto flex h-(--nav-height) max-w-md items-stretch gap-2.5 px-4"
      >
        <ul className="flex min-w-0 flex-1 rounded-full bg-accent-soft p-1.5">
          {navItems.map((item) =>
            item.kind === 'add' ? null : (
              <li key={item.to} className="flex min-w-0 flex-auto">
                <Link
                  to={item.to}
                  aria-current={isActive(item) ? 'page' : undefined}
                  className={cn(
                    'flex min-w-0 flex-1 items-center justify-center rounded-full px-2 text-[min(0.9375rem,17px)] font-semibold whitespace-nowrap',
                    'transition-colors duration-(--duration-micro)',
                    isActive(item)
                      ? 'bg-tab-current text-accent-text dark:text-fg shadow-sm'
                      : 'text-fg-muted hover:text-fg',
                  )}
                >
                  {t(item.labelKey)}
                </Link>
              </li>
            ),
          )}
        </ul>
        <button
          type="button"
          onClick={onAdd}
          aria-label={t('nav.addLong')}
          aria-haspopup="dialog"
          aria-expanded={addOpen ?? false}
          aria-current={addSection ? 'page' : undefined}
          data-testid="nav-add"
          data-add-opener
          className="flex aspect-square h-full shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition-[background-color,transform] duration-(--duration-micro) hover:bg-accent-hover motion-safe:active:scale-95"
        >
          <Icon name="plus" size={26} strokeWidth={1.8} />
        </button>
      </nav>
    </div>
  );
}

/** The way to Profil from the three places, on phones (the side rail has its own entry). */
export function ProfileButton() {
  const { t } = useTranslation();
  return (
    <Link
      to={profileItem.to}
      aria-label={t('nav.profile')}
      data-testid="nav-profile"
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-accent-text transition-colors duration-(--duration-micro) hover:bg-surface-hover md:hidden"
    >
      <Icon name="user" size={21} />
    </Link>
  );
}

export interface SideRailProps extends TabBarProps {
  syncSlot?: ReactNode;
}

/**
 * ≥768 px: an 88 px icon rail; ≥1024 px a 240 px labelled sidebar. "Ekle" is the first item,
 * then the three places and Profil.
 */
export function SideRail({ isActive, onAdd, addOpen, addSection, syncSlot }: SideRailProps) {
  const { t } = useTranslation();
  const add = navItems.find((i) => i.kind === 'add');
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-22 flex-col bg-surface md:flex lg:w-60">
      <Link
        to="/"
        className="mx-auto mt-5 mb-5 flex h-11 items-center rounded-control px-1 lg:mx-4 lg:px-2"
      >
        <span className="lg:hidden">
          <Logo size={32} wordmark={false} />
        </span>
        <span className="hidden lg:inline-flex">
          <Logo size={28} />
        </span>
      </Link>
      <nav aria-label={t('nav.primary')} className="flex-1">
        <ul className="flex flex-col gap-1 px-3">
          {add && (
            <li className="mb-3">
              <button
                type="button"
                onClick={onAdd}
                aria-haspopup="dialog"
                aria-expanded={addOpen ?? false}
                aria-current={addSection ? 'page' : undefined}
                data-add-opener
                className={cn(
                  'flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-card bg-accent px-2 text-caption font-semibold text-accent-fg',
                  'lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-ui',
                  'transition-colors duration-(--duration-micro) hover:bg-accent-hover',
                )}
              >
                <Icon name={add.icon} size={22} strokeWidth={2} />
                <span>{t(add.labelKey)}</span>
              </button>
            </li>
          )}
          {[...navItems, profileItem].map((item) =>
            item.kind === 'add' ? null : (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={isActive(item) ? 'page' : undefined}
                  className={cn(
                    'group flex min-h-14 flex-col items-center justify-center gap-1 rounded-card px-2 text-caption font-medium',
                    'lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-ui',
                    'transition-colors duration-(--duration-micro)',
                    isActive(item)
                      ? 'bg-accent-soft font-semibold text-accent-text'
                      : 'text-fg-muted hover:bg-hover hover:text-fg',
                  )}
                >
                  <Icon name={item.icon} size={22} strokeWidth={isActive(item) ? 2 : 1.6} />
                  <span>{t(item.labelKey)}</span>
                </Link>
              </li>
            ),
          )}
        </ul>
      </nav>
      {syncSlot && (
        <div className="flex justify-center px-3 pb-5 lg:justify-start lg:px-4">{syncSlot}</div>
      )}
    </aside>
  );
}
