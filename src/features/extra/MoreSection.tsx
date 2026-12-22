// One section of "Biraz daha çalış": straight on the page, a title and one line (ADR 0092).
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
      <h2 id={id} className="px-2 text-body font-semibold text-fg">
        {title}
      </h2>
      <div className="mt-1 px-2 text-ui text-fg-muted">{body}</div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}
