// One section of "Biraz daha çalış": straight on the page, a serif title and one line (ADR 0092).
import type { ReactNode } from 'react';

export function MoreSection({
  id,
  title,
  body,
  children,
}: {
  id: string;
  title: string;
  body: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="px-2 font-serif text-heading text-ink">
        {title}
      </h2>
      <div className="mt-1 px-2 text-ui text-fg-muted">{body}</div>
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
}
