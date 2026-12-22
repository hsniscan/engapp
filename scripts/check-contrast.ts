/**
 * WCAG 2.2 contrast check for the colour tokens in src/ui/tokens/tokens.css, both themes.
 *   node scripts/check-contrast.ts          → table + exit 1 on failure
 *   node scripts/check-contrast.ts --md     → markdown table (pasted into docs/design.md)
 * reading = 7:1 (AAA, text on the sentence-part colours) · text = 4.5:1 (AA normal text) · ui = 3:1 (non-text: focus ring, input borders, graphic bars).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/ui/tokens/tokens.css'),
  'utf8',
);
const tokens = new Map<string, { light: string; dark: string }>();
for (const m of css.matchAll(/--([\w-]+):\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/gi)) {
  tokens.set(m[1]!, { light: m[2]!.toLowerCase(), dark: m[3]!.toLowerCase() });
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

type Kind = 'reading' | 'text' | 'ui';
const NEED: Record<Kind, number> = { reading: 7, text: 4.5, ui: 3 };
const pairs: [fg: string, bg: string, kind: Kind, note: string][] = [
  ['fg', 'canvas', 'text', 'body text'],
  ['fg', 'surface', 'text', 'text on cards'],
  ['fg', 'surface-raised', 'text', 'text in dialogs/menus'],
  ['fg-muted', 'canvas', 'text', 'secondary text'],
  ['fg-muted', 'surface', 'text', 'secondary text on cards'],
  ['fg-muted', 'surface-sunken', 'text', 'badge / segmented control'],
  ['fg-subtle', 'canvas', 'text', 'placeholders, quiet sync status'],
  ['fg-subtle', 'surface', 'text', 'quiet text on cards'],
  ['fg-subtle', 'field', 'text', 'input placeholder'],
  ['fg-muted', 'field', 'text', 'icon and count in a field / chip'],
  ['fg', 'field', 'text', 'text in inputs, chips, quiet buttons'],
  ['accent-text', 'field', 'text', 'accent icon in a field'],
  ['fg', 'tab-current', 'text', 'the current tab, a chosen segment'],
  ['focus', 'field', 'ui', 'focus border of an input'],
  ['danger-text', 'field', 'ui', 'border of an invalid input'],
  ['fg-inverse', 'fg', 'text', 'toast, tooltip'],
  ['accent-fg', 'accent', 'text', 'primary button'],
  ['accent-fg', 'accent-hover', 'text', 'primary button hover'],
  ['ink', 'canvas', 'text', 'headlines and English words'],
  ['ink', 'surface', 'text', 'words and meanings on cards'],
  ['ink', 'surface-raised', 'text', 'headline of a dialog'],
  ['ink', 'field', 'text', 'close button'],
  ['ink', 'accent-soft', 'text', 'headline on the tinted card'],
  ['accent-text', 'canvas', 'text', 'links'],
  ['accent-text', 'surface', 'text', 'links on cards'],
  ['accent-text', 'accent-soft', 'text', 'accent badge'],
  ['danger-fg', 'danger', 'text', 'danger button'],
  ['danger-fg', 'danger-hover', 'text', 'danger button hover'],
  ['danger-text', 'surface', 'text', 'field error'],
  ['danger-text', 'surface-raised', 'text', 'danger menu item'],
  ['danger-text', 'danger-soft', 'text', 'danger badge / highlighted item'],
  ['success-text', 'success-soft', 'text', 'success badge'],
  ['warn-text', 'warn-soft', 'text', 'warning badge'],
  ['focus', 'canvas', 'ui', 'focus ring'],
  ['focus', 'surface', 'ui', 'focus ring on cards'],
  ['border-strong', 'surface', 'ui', 'input / checkbox border'],
  ['accent', 'surface-sunken', 'ui', 'progress fill, switch on'],
  ['heat-completed', 'canvas', 'ui', 'heatmap: completed day'],
  ['heat-completed', 'heat-active', 'ui', 'heatmap: completed vs active'],
  ['hero-fg', 'hero', 'text', 'night block: title'],
  ['hero-muted', 'hero', 'text', 'night block: secondary text'],
  ['hero-fg', 'hero-raised', 'text', 'night block: inner panel'],
  ['hero-muted', 'hero-raised', 'text', 'night block: inner panel, secondary'],
  ['hero-action-fg', 'hero-action', 'text', 'night block: main button'],
  ['hero-line', 'hero', 'ui', 'night block: progress'],
  ['stage-learned', 'surface', 'ui', 'stage bar: Öğrenildi'],
  ['stage-mastered', 'surface', 'ui', 'stage bar: Kalıcı'],
  ['stage-consolidating', 'stage-mastered', 'ui', 'stage bar: Pekişiyor vs Kalıcı'],
  ['accent-text', 'surface-raised', 'text', 'links in dialogs'],
  ['accent-text', 'surface-sunken', 'text', 'selected segment / chip text'],
  ['fg-muted', 'surface-raised', 'text', 'secondary text in sheets'],
  ['fg-muted', 'accent-soft', 'text', 'meta on tonal chip'],
  ['accent-fg', 'accent', 'text', 'İyi: filled answer button (bg-accent)'],
  ['chart-bar', 'surface', 'ui', 'chart bars'],
  ['heat-completed', 'surface', 'ui', 'studied day on cards'],
  ['border-strong', 'surface-raised', 'ui', 'input border in sheets'],
  ['success-text', 'surface', 'text', 'success text'],
  ['warn-text', 'surface', 'text', 'warning text'],
  ['fg', 'part-s', 'reading', 'sentence part: özne'],
  ['fg', 'part-v', 'reading', 'sentence part: yüklem'],
  ['fg', 'part-o', 'reading', 'sentence part: nesne'],
  ['fg', 'part-y', 'reading', 'sentence part: yer ve yön'],
  ['fg', 'part-z', 'reading', 'sentence part: zaman ve durum'],
  ['accent-on-inverse', 'fg', 'text', 'toast action (Geri al)'],
];

const md = process.argv.includes('--md');
let failures = 0;
const rows: string[] = [];
if (md) {
  rows.push('| Foreground | Background | Use | Need | Light | Dark |');
  rows.push('| --- | --- | --- | --- | --- | --- |');
}
for (const [f, b, kind, note] of pairs) {
  const ft = tokens.get(f);
  const bt = tokens.get(b);
  if (!ft || !bt) throw new Error(`Unknown token ${!ft ? f : b}`);
  const need = NEED[kind];
  const l = ratio(ft.light, bt.light);
  const d = ratio(ft.dark, bt.dark);
  const ok = (r: number) => r >= need;
  if (!ok(l) || !ok(d)) failures++;
  const cell = (r: number) => `${r.toFixed(2)}${ok(r) ? '' : ' ✗'}`;
  rows.push(
    md
      ? `| \`${f}\` | \`${b}\` | ${note} | ${need}:1 | ${cell(l)} | ${cell(d)} |`
      : `${(f + ' / ' + b).padEnd(44)} ${String(need).padEnd(4)} light ${cell(l).padEnd(8)} dark ${cell(d)}`,
  );
}
console.log(rows.join('\n'));

/*
 * The sentence parts are told apart by colour alone, so every two of them have to differ for every
 * kind of sight: ΔE (CIE76) ≥ 8 with normal, protan, deutan and tritan sight (full dichromacy,
 * Machado, Oliveira & Fernandes 2009).
 */
const SIGHT: Record<string, number[][]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const PART_DELTA = 8;
function labSeenBy(hex: string, sight: number[][]): [number, number, number] {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const mix = (m: number[]) => m.reduce((sum, w, i) => sum + w * c[i]!, 0);
  const [r, g, b] = sight.map((m) => Math.min(1, Math.max(0, mix(m)))) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const parts = ['part-s', 'part-v', 'part-o', 'part-y', 'part-z'];
const closest: string[] = [];
for (const theme of ['light', 'dark'] as const) {
  for (const [name, sight] of Object.entries(SIGHT)) {
    const seen = parts.map((p) => labSeenBy(tokens.get(p)![theme], sight));
    let least = { delta: Infinity, pair: '' };
    parts.forEach((p, i) => {
      for (let j = i + 1; j < parts.length; j++) {
        const delta = Math.hypot(...seen[i]!.map((v, k) => v - seen[j]![k]!));
        if (delta < PART_DELTA) failures++;
        if (delta < least.delta) least = { delta, pair: `${p} / ${parts[j]!}` };
      }
    });
    closest.push(
      `${theme.padEnd(6)} ${name.padEnd(7)} ΔE ${least.delta.toFixed(1)}  ${least.pair}${least.delta < PART_DELTA ? ' ✗' : ''}`,
    );
  }
}
if (!md) console.log(`\nSentence parts, the closest two (need ΔE ${PART_DELTA})\n${closest.join('\n')}`);

if (failures) {
  console.error(`\n${failures} pair(s) below target`);
  process.exit(1);
}
