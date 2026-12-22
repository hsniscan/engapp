import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from './cn';
import { Icon } from './Icon';

interface ListRowBase {
  title: ReactNode;
  description?: ReactNode;
  /** A node before the title (avatar, checkbox). Not an icon: lists are words (ADR 0092). */
  leading?: ReactNode;
  /** Right-side value text (e.g. "12", "Açık"). */
  meta?: ReactNode;
  /** Right-side control (Switch, Badge, IconButton). Replaces the chevron. */
  trailing?: ReactNode;
  /** Title in the serif with lang="en" (rows that show an English word). */
  term?: boolean;
  destructive?: boolean;
  className?: string;
  /** Side padding: 20 px on a card (default), 8 px for rows straight on the page. */
  gutter?: 'card' | 'page';
  /** data-testid of the row. */
  testId?: string;
}

type ListRowAs =
  | ({ to: string; onClick?: never; /** Router state of the link. */ state?: unknown } & ListRowBase)
  | ({ onClick: () => void; to?: never; disabled?: boolean } & ListRowBase)
  | ({ to?: never; onClick?: never } & ListRowBase);

export type ListRowProps = ListRowAs;

/**
 * One row of a list: min 64 px, 20 px gutters, leading · title/description · meta · trailing.
 * A `to` makes it a Link and an `onClick` a button (both get a chevron unless `trailing`).
 */
export function ListRow(props: ListRowProps) {
  const {
    title,
    description,
    leading,
    meta,
    trailing,
    term,
    destructive,
    className,
    gutter = 'card',
    testId,
  } = props;
  const interactive =
    'to' in props && props.to ? 'link' : 'onClick' in props && props.onClick ? 'button' : null;
  const body = (
    <>
      {leading}
      {/* Under 16 rem the value goes under the title, so neither is cut. */}
      <span className="flex min-w-0 flex-1 items-center gap-3 @max-[16rem]:flex-col @max-[16rem]:items-start @max-[16rem]:gap-0 @max-[16rem]:py-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-3 @max-[16rem]:py-0">
          <span
            lang={term ? 'en' : undefined}
            className={cn(
              // A long name goes on a second line instead of ending in "…".
              'line-clamp-2 wrap-break-word @max-[16rem]:line-clamp-none',
              term ? 'font-serif text-word font-normal' : 'text-body font-medium',
              destructive ? 'text-danger-text' : term ? 'text-ink' : 'text-fg',
            )}
          >
            {title}
          </span>
          {description && (
            <span className="text-meta text-fg-muted">{description}</span>
          )}
        </span>
        {meta != null && (
          <span className="tabular shrink-0 text-ui text-fg-muted @max-[16rem]:shrink">{meta}</span>
        )}
      </span>
      {trailing ??
        (interactive && (
          <Icon name="chevron-right" size={18} className="shrink-0 text-fg-subtle" />
        ))}
    </>
  );
  const rowClass = cn(
    '@container flex min-h-16 w-full items-center gap-3 text-left',
    gutter === 'card' ? 'px-5' : 'px-2',
    interactive &&
      'transition-colors duration-(--duration-micro) hover:bg-hover focus-visible:outline-offset-[-2px]',
    className,
  );
  if (interactive === 'link') {
    return (
      <Link
        to={(props as { to: string }).to}
        state={(props as { state?: unknown }).state}
        className={rowClass}
        data-testid={testId}
      >
        {body}
      </Link>
    );
  }
  if (interactive === 'button') {
    const p = props as { onClick: () => void; disabled?: boolean };
    return (
      <button
        type="button"
        onClick={p.onClick}
        disabled={p.disabled}
        className={cn(rowClass, 'disabled:opacity-45')}
        data-testid={testId}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={rowClass} data-testid={testId}>
      {body}
    </div>
  );
}

export interface ListGroupProps extends Omit<ComponentPropsWithRef<'ul'>, 'title'> {
  /** Optional small heading above the card (an Eyebrow-style label). */
  label?: ReactNode;
  /** Footnote under the card. */
  footer?: ReactNode;
  /** No pale card behind the rows: words and decks sit straight on the page or sheet. */
  plain?: boolean;
  /** Hairlines between the rows (default). Settings leave them out. */
  lines?: boolean;
}

/**
 * Rows grouped on one card with hairline dividers (settings, word lists, deck lists).
 * Children are ListRows; each is wrapped in an <li>.
 */
export function ListGroup({
  label,
  footer,
  plain,
  lines = true,
  className,
  children,
  ...rest
}: ListGroupProps) {
  const items = Array.isArray(children) ? children.flat() : [children];
  return (
    <div className="flex flex-col gap-2">
      {label && <p className="px-2 text-ui text-fg-muted">{label}</p>}
      <ul
        className={cn(
          lines ? 'divide-y divide-border' : 'py-2',
          !plain && 'overflow-hidden rounded-card bg-surface',
          className,
        )}
        {...rest}
      >
        {items.filter(Boolean).map((child, i) => (
          <li key={i}>{child}</li>
        ))}
      </ul>
      {footer && <p className="px-2 text-meta text-fg-muted">{footer}</p>}
    </div>
  );
}
