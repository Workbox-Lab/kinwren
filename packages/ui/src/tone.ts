import type { Palette } from './tokens';

export type Tone = 'default' | 'soft' | 'ok' | 'info' | 'warn' | 'urgent';

export interface ToneLook {
  bg: string;
  /** Title and icon colour. */
  fg: string;
  border: string;
}

/** One place that maps a tone to colours. Each pair here is in contrast.ts. */
export function toneLook(c: Palette, tone: Tone): ToneLook {
  switch (tone) {
    case 'default':
      return { bg: c.surface, fg: c.ink, border: c.line };
    case 'soft':
      return { bg: c.primarySoft, fg: c.primary, border: c.border };
    case 'ok':
      return { bg: c.ok.bg, fg: c.ok.fg, border: c.border };
    case 'info':
      return { bg: c.info.bg, fg: c.info.fg, border: c.border };
    case 'warn':
      return { bg: c.warn.bg, fg: c.warn.fg, border: c.border };
    case 'urgent':
      return { bg: c.danger.bg, fg: c.danger.fg, border: c.border };
  }
}
