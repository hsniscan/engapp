import type { WordLevel } from '@/domain/level';
import { cn } from '@/ui';
import { useLevelLabel } from './levelText';

// The same height and full radius as StagePill: one badge shape on a row (tasarım M4).
const base =
  'tabular font-sans inline-flex h-6 shrink-0 items-center rounded-full px-2 text-caption leading-none font-semibold tracking-[0.04em] whitespace-nowrap';

/** Solid for a list, frequency or the user's own level; dashed for an AI guess (it says "not sure"). */
function tone(level: WordLevel): string {
  if (level.source === 'user') return 'bg-accent-soft text-accent-text';
  if (level.source === 'ai') return 'border border-dashed border-border-strong text-fg-muted';
  return 'bg-surface-sunken text-fg-muted';
}

/** A small A1–C2 badge. Not interactive. */
export function LevelBadge({ level, className }: { level: WordLevel; className?: string }) {
  const label = useLevelLabel(level);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-level={level.cefr}
      data-level-source={level.source}
      className={cn(base, tone(level), className)}
    >
      {level.cefr}
    </span>
  );
}
