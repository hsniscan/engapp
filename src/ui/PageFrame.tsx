import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTabTitle } from '@/lib/tabTitle';
import { cn } from './cn';
import { Icon } from './Icon';
import { Eyebrow } from './SectionHeader';

export interface TabHeaderProps {
  title: ReactNode;
  /** Small label above the title (e.g. the date on Bugün). */
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** Up to two IconButtons / one small Button, right-aligned on the title row. */
  actions?: ReactNode;
  /** Sub-pages: a back link above the title ("‹ Ayarlar"). Tabs have none. */
  back?: { to: string; label: string };
  /** Keep the h1 for screen readers but do not show it (immersive or self-titled screens). */
  hideTitle?: boolean;
  /** h1 on a page (default); h2 only for previews/galleries that already have an h1. */
  headingLevel?: 'h1' | 'h2';
  /** The browser tab's title where it is not the heading (Profil, whose h1 is a name). */
  tabTitle?: string;
  className?: string;
}

/**
 * The ONE page header: 40 px (48 px ≥768) serif h1, same left edge on every tab. Text sits 8 px
 * inside the edge of the rounded fields below it, and so does the last action on the right.
 */
export function TabHeader({
  title,
  eyebrow,
  description,
  actions,
  back,
  hideTitle,
  headingLevel: H = 'h1',
  tabTitle,
  className,
}: TabHeaderProps) {
  useTabTitle(tabTitle ?? (H === 'h1' && typeof title === 'string' ? title : null));
  return (
    <header
      className={cn('mb-6 flex flex-col gap-2 px-2 md:mb-8', hideTitle && 'sr-only', className)}
    >
      {back && (
        <Link
          to={back.to}
          className="-ml-2 inline-flex h-11 w-fit items-center gap-1 rounded-full pr-3 pl-1 text-ui font-medium text-fg-muted hover:bg-hover hover:text-fg"
        >
          <Icon name="chevron-left" size={20} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-[min(100%,7rem)] flex-1 flex-col gap-1">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <H className="font-serif text-page font-normal text-ink wrap-break-word md:text-page-lg">
            {title}
          </H>
          {description && <p className="max-w-prose text-ui text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export interface PageFrameProps extends TabHeaderProps {
  /**
   * Every page has the same left edge on a wide screen; only how far the content runs differs.
   * wide: lists and grids fill the frame (64rem). reading (40rem): everything else.
   */
  width?: 'wide' | 'reading';
  children?: ReactNode;
  /** Extra classes on the outer frame. */
  frameClassName?: string;
}

/** Standard page frame inside the AppShell: gutters 16/24/40, top 24/40, one header, content. */
export function PageFrame({
  width = 'wide',
  children,
  frameClassName,
  className,
  ...header
}: PageFrameProps) {
  return (
    <div
      className={cn(
        'mx-auto w-full max-w-(--page-wide) px-4 pt-8 pb-10 sm:px-6 md:pt-10 lg:px-10',
        frameClassName,
      )}
    >
      <div className={width === 'reading' ? 'max-w-(--page-reading)' : undefined}>
        <TabHeader {...header} className={className} />
        {children}
      </div>
    </div>
  );
}
