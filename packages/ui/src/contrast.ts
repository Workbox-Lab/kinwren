import { DECORATION, paletteFor, type Palette, type Personality, type Scheme } from './tokens';

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #RRGGBB colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Token paths a pair can name, for example `ink` or `ok.fg`. */
export type ColorPath =
  | Exclude<keyof Palette, 'ok' | 'info' | 'warn' | 'danger'>
  | `${'ok' | 'info' | 'warn' | 'danger'}.${'fg' | 'bg'}`;

export function resolve(p: Palette, path: ColorPath): string {
  const [a, b] = path.split('.') as [string, string | undefined];
  const v = (p as unknown as Record<string, unknown>)[a];
  return (b ? (v as Record<string, string>)[b] : v) as string;
}

/**
 * Minimum ratios (WCAG 2.2): 4.5 for body text, 3 for large text, icons and the edges of controls
 * (non-text). The decoration-only colour `sun` is not in this list on purpose; see decorationRatios.
 */
export type PairKind = 'text' | 'nontext';

export interface PairSpec {
  /** Why this pair exists. Shown in a failing test. */
  use: string;
  fg: ColorPath;
  bg: ColorPath;
  kind: PairKind;
}

export const MIN_RATIO: Record<PairKind, number> = { text: 4.5, nontext: 3 };

const t = (use: string, fg: ColorPath, bg: ColorPath): PairSpec => ({ use, fg, bg, kind: 'text' });
const n = (use: string, fg: ColorPath, bg: ColorPath): PairSpec => ({
  use,
  fg,
  bg,
  kind: 'nontext',
});

/**
 * Every pair the components draw, as data. It is checked in all four combinations of scheme and
 * personality. A new component that puts a colour on another surface adds its pair here first.
 */
export const PAIRS: readonly PairSpec[] = [
  // Body text on every surface.
  t('ink on screen background', 'ink', 'bg'),
  t('ink on card', 'ink', 'surface'),
  t('ink on raised surface', 'ink', 'surfaceRaised'),
  t('ink on soft primary', 'ink', 'primarySoft'),
  t('muted text on screen background', 'muted', 'bg'),
  t('muted text on card', 'muted', 'surface'),
  t('muted text on raised surface', 'muted', 'surfaceRaised'),
  t('muted text on soft primary', 'muted', 'primarySoft'),
  t('muted text on soft ok', 'muted', 'ok.bg'),
  t('muted text on soft info', 'muted', 'info.bg'),
  t('muted text on soft warn', 'muted', 'warn.bg'),
  t('muted text on soft danger', 'muted', 'danger.bg'),
  t('ink on soft ok', 'ink', 'ok.bg'),
  t('ink on soft info', 'ink', 'info.bg'),
  t('ink on soft warn', 'ink', 'warn.bg'),
  t('ink on soft danger', 'ink', 'danger.bg'),
  // Primary.
  t('label on primary button', 'onPrimary', 'primary'),
  t('label on pressed primary button', 'onPrimary', 'primaryPressed'),
  t('primary text on screen background', 'primary', 'bg'),
  t('primary text on card', 'primary', 'surface'),
  t('primary text on soft primary', 'primary', 'primarySoft'),
  // SOS and status tones. A status is always icon, word and colour; the colour pair is still checked.
  t('label on SOS button', 'onSos', 'sos'),
  t('label on pressed SOS button', 'onSos', 'sosPressed'),
  t('ok text and icon on soft ok', 'ok.fg', 'ok.bg'),
  t('info text and icon on soft info', 'info.fg', 'info.bg'),
  t('warn text and icon on soft warn', 'warn.fg', 'warn.bg'),
  t('danger text and icon on soft danger', 'danger.fg', 'danger.bg'),
  // Non-text: edges of controls, focus ring, the SOS fill against its surroundings.
  n('focus ring on screen background', 'focus', 'bg'),
  n('focus ring on card', 'focus', 'surface'),
  n('input and chip border on screen background', 'border', 'bg'),
  n('input and chip border on card', 'border', 'surface'),
  n('border on raised surface', 'border', 'surfaceRaised'),
  n('border on soft primary', 'border', 'primarySoft'),
  n('border on soft ok', 'border', 'ok.bg'),
  n('border on soft info', 'border', 'info.bg'),
  n('border on soft warn', 'border', 'warn.bg'),
  n('border on soft danger', 'border', 'danger.bg'),
  n(
    'tab dot: white ring (onSos) against the SOS-red dot, so it shows on the active tab pill',
    'onSos',
    'sos',
  ),
  n('SOS fill on screen background', 'sos', 'bg'),
  n('SOS fill on card', 'sos', 'surface'),
  n('primary fill on screen background', 'primary', 'bg'),
  n('hold ring track (border) on screen background', 'border', 'bg'),
];

export interface ResolvedPair extends PairSpec {
  scheme: Scheme;
  personality: Personality;
  fgHex: string;
  bgHex: string;
  ratio: number;
}

export const THEME_COMBOS: readonly [Scheme, Personality][] = [
  ['light', 'parent'],
  ['light', 'child'],
  ['dark', 'parent'],
  ['dark', 'child'],
];

export function resolvedPairs(): ResolvedPair[] {
  return THEME_COMBOS.flatMap(([scheme, personality]) => {
    const p = paletteFor(scheme, personality);
    return PAIRS.map((s) => {
      const fgHex = resolve(p, s.fg);
      const bgHex = resolve(p, s.bg);
      return { ...s, scheme, personality, fgHex, bgHex, ratio: contrastRatio(fgHex, bgHex) };
    });
  });
}

/**
 * `sun` against the light surfaces it can sit on (1.66 and 1.79), so the "decoration only" rule has
 * numbers behind it. It would pass on the dark theme, but one colour cannot be text in one theme only.
 */
export function decorationRatios(): { surface: 'bg' | 'surface'; ratio: number }[] {
  const p = paletteFor('light', 'parent');
  return (['bg', 'surface'] as const).map((surface) => ({
    surface,
    ratio: contrastRatio(DECORATION.sun, p[surface]),
  }));
}
