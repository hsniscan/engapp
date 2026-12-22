// The night block of Bugün, for every state of the day and for the first visit.
import type { ReactNode } from 'react';

/** The night block: one layout for every state, so nothing jumps when the day moves on. */
export function TodayFrame({
  testId,
  title,
  meta,
  children,
}: {
  testId: string;
  title: string;
  meta: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="today-hero-title"
      data-testid={testId}
      className="flex min-h-[min(24rem,52dvh)] flex-col gap-4 rounded-4xl bg-hero px-6 pt-8 pb-5 text-hero-fg sm:px-9 sm:pt-10 sm:pb-8"
    >
      <h1
        id="today-hero-title"
        className="font-serif text-[min(3.625rem,14vw)] leading-[1.03] tracking-[-0.025em] whitespace-pre-line"
      >
        {title}
      </h1>
      <div className="flex flex-col gap-3 text-lead text-hero-muted">{meta}</div>
      {children && <div className="mt-auto flex flex-col gap-2 pt-4">{children}</div>}
    </section>
  );
}
