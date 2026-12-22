export { duration, ease, type MotionTier } from './motion';

/** Every semantic colour token. Use as Tailwind utilities (`bg-surface`, `text-fg-muted`)
 *  or as CSS variables (`var(--surface)`). */
export const colorTokens = [
  'canvas',
  'surface',
  'surface-raised',
  'surface-sunken',
  'border',
  'border-strong',
  'fg',
  'fg-muted',
  'fg-subtle',
  'fg-inverse',
  'accent',
  'accent-hover',
  'accent-fg',
  'accent-text',
  'accent-soft',
  'focus',
  'success',
  'success-text',
  'success-soft',
  'warn',
  'warn-text',
  'warn-soft',
  'danger',
  'danger-hover',
  'danger-fg',
  'danger-text',
  'danger-soft',
  'heat-empty',
  'heat-active',
  'heat-completed',
  'part-s',
  'part-v',
  'part-o',
  'part-y',
  'part-z',
  'stage-new',
  'stage-learning',
  'stage-consolidating',
  'stage-learned',
  'stage-mastered',
  'chart-bar',
  'chart-bar-muted',
  'accent-on-inverse',
] as const;

export type ColorToken = (typeof colorTokens)[number];

/** Browser chrome colour (meta theme-color) per resolved theme = the canvas colour. */
export const themeColor = {
  light: '#ffffff',
  dark: '#0f1424',
} as const;
