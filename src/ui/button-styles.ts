import { cn } from './cn';

/**
 * primary: the one main action of a screen (filled night blue). secondary: a pale field that shows on white and on cards, for a peer
 * action. tonal: soft blue, for a recommended-but-not-main action (e.g. "Ekle" in the rail).
 * ghost: text-only, toolbars and "Vazgeç". danger: destructive confirmation only.
 * Rule: at most ONE primary per screen region (docs/design.md → Buttons).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'relative inline-flex select-none items-center justify-center gap-2 rounded-full text-center font-semibold ' +
  'transition-[background-color,border-color,color,transform] duration-(--duration-micro) ease-standard ' +
  'motion-safe:active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 aria-busy:cursor-progress';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
  secondary:
    'bg-field text-fg hover:bg-field-hover',
  tonal: 'bg-accent-soft text-accent-text hover:bg-selected',
  ghost: 'text-fg hover:bg-hover',
  danger: 'bg-danger text-danger-fg hover:bg-danger-hover',
};

// sm is visually 36 px but its hit area is extended to 44 px. md = 48 px. lg = 60 px (sticky CTAs).
const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-meta after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
  md: 'h-12 px-5.5 text-ui',
  lg: 'h-15 px-7 text-lead',
};

// `wrap`: the same sizes as a minimum, so a long label can take a second line at large text
// sizes instead of pushing the page sideways (review 2026-11-26 #10).
const wrapSizes: Record<ButtonSize, string> = {
  sm: "min-h-9 py-1.5 px-3.5 text-meta after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
  md: 'min-h-12 py-2 px-5.5 text-ui',
  lg: 'min-h-15 py-2.5 px-7 text-lead',
};

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Let a long label wrap (max-w-full, min height) rather than stay on one line. */
  wrap?: boolean;
  className?: string;
}

/** Button classes, for links and router NavLinks that should look like buttons. */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth,
  wrap,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    base,
    wrap ? 'max-w-full whitespace-normal' : 'whitespace-nowrap',
    variants[variant],
    wrap ? wrapSizes[size] : sizes[size],
    fullWidth && 'w-full',
    className,
  );
}
