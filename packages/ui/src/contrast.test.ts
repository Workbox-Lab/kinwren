import { describe, expect, it } from 'vitest';
import {
  MIN_RATIO,
  PAIRS,
  THEME_COMBOS,
  contrastRatio,
  decorationRatios,
  resolvedPairs,
} from './contrast';
import { DECORATION, paletteFor } from './tokens';

const pairs = resolvedPairs();

describe('contrast: every listed pair passes in every theme', () => {
  it('lists pairs in all four scheme and personality combinations', () => {
    expect(THEME_COMBOS).toHaveLength(4);
    expect(pairs).toHaveLength(PAIRS.length * 4);
    expect(PAIRS.length).toBeGreaterThanOrEqual(40);
  });

  it.each(pairs.map((p) => [`${p.scheme}/${p.personality}: ${p.use}`, p] as const))(
    '%s',
    (_name, p) => {
      expect(p.ratio, `${p.fg} ${p.fgHex} on ${p.bg} ${p.bgHex}`).toBeGreaterThanOrEqual(
        MIN_RATIO[p.kind],
      );
    },
  );
});

describe('contrast: the pairs the review found missing are in the list', () => {
  const has = (fg: string, bg: string) => PAIRS.some((p) => p.fg === fg && p.bg === bg);
  it('border on the screen background and on soft primary (needs 3:1)', () => {
    expect(has('border', 'bg')).toBe(true);
    expect(has('border', 'primarySoft')).toBe(true);
    const light = paletteFor('light', 'parent');
    expect(contrastRatio(light.border, light.bg)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(light.border, light.primarySoft)).toBeGreaterThanOrEqual(3);
    const child = paletteFor('light', 'child');
    expect(contrastRatio(child.border, child.primarySoft)).toBeGreaterThanOrEqual(3);
  });
  it('muted text on every soft status background, child primary on bg, SOS on bg', () => {
    for (const t of ['ok', 'info', 'warn', 'danger']) expect(has('muted', `${t}.bg`)).toBe(true);
    expect(has('primary', 'bg')).toBe(true);
    expect(has('sos', 'bg')).toBe(true);
  });
  it('every status tone has its own text-on-soft pair', () => {
    for (const t of ['ok', 'info', 'warn', 'danger']) expect(has(`${t}.fg`, `${t}.bg`)).toBe(true);
  });
});

describe('contrast: sun is decoration only', () => {
  it('fails 3:1 on the light surfaces, so it cannot carry text or meaning', () => {
    for (const d of decorationRatios()) expect(d.ratio).toBeLessThan(3);
  });
  it('is not part of the palette that components read colours from', () => {
    for (const [s, p] of THEME_COMBOS) {
      expect(Object.values(paletteFor(s, p))).not.toContain(DECORATION.sun);
    }
  });
});
