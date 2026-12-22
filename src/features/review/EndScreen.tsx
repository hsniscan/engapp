// The end of a study session or a practice round (decision 0092, sample "Bitti"): the whole
// screen is the night block. A serif headline that takes the focus, a few plain lines, the
// words that were hard, and the buttons at the bottom.
import { motion, useReducedMotion } from 'motion/react';
import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { isStrayTap } from '@/domain/tapGuard';
import { cn, duration, ease } from '@/ui';
import { useToastsAbove } from './useToastsAbove';

export const endPrimaryButton =
  'inline-flex min-h-16 w-full items-center justify-center rounded-full bg-hero-action px-7 py-3 text-center text-lead font-semibold text-hero-action-fg transition-[filter,transform] duration-(--duration-micro) hover:brightness-95 motion-safe:active:scale-[0.98] focus-visible:outline-hero-action';
export const endTextButton =
  'inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-body font-semibold text-hero-fg transition-colors duration-(--duration-micro) hover:bg-hero-raised focus-visible:outline-hero-action';

export interface EndWord {
  id: string;
  term: string;
  meaning: string;
}

export interface EndScreenProps {
  testId: string;
  /** False while the result is still being read: the night block alone, without a headline. */
  ready?: boolean;
  /** "\n" breaks the line. */
  title: string;
  /** Above the headline, on the right (undo). */
  top?: ReactNode;
  notice?: ReactNode;
  /** Announced as the result. */
  lines: ReactNode;
  /** One small line under them. */
  quiet?: string | null;
  hardTitle: string;
  /** Hidden when empty. */
  hard: readonly EndWord[];
  /** The buttons (endPrimaryButton, endTextButton). */
  children: ReactNode;
}

export function EndScreen({
  testId,
  ready = true,
  title,
  top,
  notice,
  lines,
  quiet,
  hardTitle,
  hard,
  children,
}: EndScreenProps) {
  const reduce = useReducedMotion();
  // Focus starts at the headline, so a screen reader reads the result, not the page's top.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (ready) headingRef.current?.focus({ preventScroll: true });
  }, [ready]);
  const barRef = useRef<HTMLDivElement>(null);
  useToastsAbove(barRef, ready);
  // The buttons stand where "Bildim" was: the second tap of a double tap is not for them.
  const shownAt = useRef(-Infinity);
  useLayoutEffect(() => {
    shownAt.current = performance.now();
  }, [ready]);
  const dropStrayTap = (e: MouseEvent) => {
    if (!isStrayTap('tap', performance.now(), shownAt.current)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const item = (i: number) =>
    reduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
      : {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: duration.medium, ease: ease.standard, delay: 0.05 * i },
        };

  return (
    <section
      aria-labelledby={ready ? 'summary-title' : undefined}
      aria-busy={!ready || undefined}
      data-testid={testId}
      onClickCapture={dropStrayTap}
      className="flex min-h-dvh flex-col bg-hero text-hero-fg"
    >
      <div className="safe-top mx-auto flex w-full max-w-lg flex-1 flex-col px-7 md:justify-center">
        <div className="flex min-h-14 items-start justify-end pt-2">{top}</div>
        {notice}
        {ready && (
          <>
            <motion.div {...item(0)} className="pt-[min(3.5rem,7dvh)]">
              <h1
                ref={headingRef}
                id="summary-title"
                tabIndex={-1}
                className="font-serif text-[min(3.875rem,15.5vw)] leading-none tracking-[-0.025em] whitespace-pre-line outline-none"
              >
                {title}
              </h1>
              <div role="status" className="mt-5 text-lead text-hero-muted">
                {lines}
              </div>
              {quiet && (
                <p className="mt-3 text-ui text-hero-muted" data-testid="summary-quiet">
                  {quiet}
                </p>
              )}
            </motion.div>

            {hard.length > 0 && (
              <motion.section
                {...item(1)}
                aria-labelledby="summary-hard"
                className="-mx-3 mt-9 rounded-sheet bg-hero-raised px-6 pt-5 pb-2"
              >
                <h2 id="summary-hard" className="text-ui text-hero-muted">
                  {hardTitle}
                </h2>
                <ul className="divide-y divide-hero-line/30" data-testid="summary-hard-words">
                  {hard.map((w) => (
                    <li key={w.id} className="flex items-baseline justify-between gap-5 py-3.5">
                      <span lang="en" className="min-w-0 font-serif text-word break-words">
                        {w.term}
                      </span>
                      <span className="min-w-0 text-right text-ui text-hero-muted">{w.meaning}</span>
                    </li>
                  ))}
                </ul>
              </motion.section>
            )}

            <motion.div
              ref={barRef}
              {...item(2)}
              className={cn(
                '-mx-3 mt-auto flex flex-col gap-1.5 bg-hero pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:mt-0',
                // Always in reach where there is room for it; a very low screen scrolls instead.
                '[@media(min-height:40rem)]:sticky [@media(min-height:40rem)]:bottom-0',
              )}
            >
              {children}
            </motion.div>
          </>
        )}
      </div>
    </section>
  );
}
