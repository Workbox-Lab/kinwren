// Design tokens for the Kinwren apps. Pure data, no React, so tests and the gallery can read it.
// Values and the rules behind them are in docs/DESIGN.md. Every text and non-text pair is listed
// as data in contrast.ts and checked by a test; change a colour and that test tells you.

export type Scheme = 'light' | 'dark';
export type Personality = 'parent' | 'child';

export interface StatusTone {
  /** Text and icon colour. */
  fg: string;
  /** Soft background behind it. */
  bg: string;
}

export interface Palette {
  bg: string;
  surface: string;
  /** Raised surface (dark theme uses it instead of shadows). */
  surfaceRaised: string;
  ink: string;
  muted: string;
  /** Decorative dividers only. Nothing relies on seeing it. */
  line: string;
  /** Borders of inputs, chips and controls. Non-text, needs 3:1 on every surface it touches. */
  border: string;
  focus: string;
  primary: string;
  onPrimary: string;
  primaryPressed: string;
  primarySoft: string;
  /** Filled SOS control. */
  sos: string;
  onSos: string;
  sosPressed: string;
  ok: StatusTone;
  info: StatusTone;
  warn: StatusTone;
  /** The soft red used for urgent alerts and banners (not the filled SOS control). */
  danger: StatusTone;
}

const lightShared = {
  bg: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  ink: '#1B2430',
  muted: '#4B5563',
  line: '#D9DEE5',
  // Darker than the spec's first value (#8A95A3 was 2.81:1 on bg and 2.61:1 on primarySoft).
  border: '#7C8796',
  focus: '#1D5FD0',
  sos: '#B42318',
  onSos: '#FFFFFF',
  sosPressed: '#8F1D14',
  ok: { fg: '#17603F', bg: '#E4F4EB' },
  info: { fg: '#1E4E8C', bg: '#E6EFFA' },
  warn: { fg: '#7A4300', bg: '#FFF3DC' },
  danger: { fg: '#8F1D14', bg: '#FDECEA' },
} as const;

const darkShared = {
  bg: '#10161C',
  surface: '#18212A',
  surfaceRaised: '#1F2A35',
  ink: '#E8EDF2',
  muted: '#A3AFBC',
  line: '#2B3844',
  border: '#6B7C8F',
  focus: '#7FB0F5',
  sos: '#C23A2E',
  onSos: '#FFFFFF',
  sosPressed: '#A52E24',
  ok: { fg: '#8FDDB5', bg: '#12301F' },
  info: { fg: '#9CC3F5', bg: '#12263D' },
  warn: { fg: '#F5C77A', bg: '#33270F' },
  danger: { fg: '#FFB4AB', bg: '#3A1A18' },
} as const;

const personalities = {
  light: {
    parent: {
      primary: '#1C5A44',
      onPrimary: '#FFFFFF',
      primaryPressed: '#1C4D3A',
      primarySoft: '#E3F1EA',
    },
    child: {
      primary: '#0F6B73',
      onPrimary: '#FFFFFF',
      primaryPressed: '#0B565D',
      primarySoft: '#E0F2F3',
    },
  },
  dark: {
    parent: {
      primary: '#6FCBA3',
      onPrimary: '#06241A',
      primaryPressed: '#58B58C',
      primarySoft: '#17372B',
    },
    child: {
      primary: '#5FD0D8',
      onPrimary: '#04262A',
      primaryPressed: '#47BAC3',
      primarySoft: '#0F3034',
    },
  },
} as const;

export function paletteFor(scheme: Scheme, personality: Personality): Palette {
  return {
    ...(scheme === 'light' ? lightShared : darkShared),
    ...personalities[scheme][personality],
  };
}

/**
 * Decoration only: illustration shapes and badges. Never text, never an icon that carries meaning,
 * never a border someone needs to see (1.79:1 on white). Kept out of `Palette` on purpose so a
 * component cannot pick it up by accident. A test scans the source for any other use.
 */
export const DECORATION = { sun: '#F2B84B' } as const;

// Type scale (sp). The child personality is one step larger for body text.
export type TypeVariant = 'display' | 'h1' | 'h2' | 'body' | 'bodyStrong' | 'small' | 'caption';
export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600' | '700';
}

export const TYPE: Record<Personality, Record<TypeVariant, TypeStyle>> = {
  parent: {
    display: { fontSize: 32, lineHeight: 40, fontWeight: '700' },
    h1: { fontSize: 24, lineHeight: 32, fontWeight: '700' },
    h2: { fontSize: 20, lineHeight: 28, fontWeight: '600' },
    body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
    bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
    small: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
    caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  },
  child: {
    display: { fontSize: 40, lineHeight: 48, fontWeight: '700' },
    h1: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
    h2: { fontSize: 22, lineHeight: 30, fontWeight: '600' },
    body: { fontSize: 18, lineHeight: 26, fontWeight: '400' },
    bodyStrong: { fontSize: 18, lineHeight: 26, fontWeight: '600' },
    small: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
    caption: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  },
};

/** Text on fixed-size chrome (chips, tab labels, the SOS word) stops growing here. Body text never does. */
export const CHROME_FONT_CAP = 1.3;

export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const RADII: Record<
  Personality,
  { sm: number; md: number; lg: number; xl: number; pill: number }
> = {
  parent: { sm: 8, md: 12, lg: 16, xl: 28, pill: 999 },
  child: { sm: 12, md: 16, lg: 20, xl: 32, pill: 999 },
};

/** Minimum touch target in dp. The parent app uses 48, the child app 56 for buttons and 64 for the main ones. */
export const TARGETS: Record<Personality, { min: number; button: number; primary: number }> = {
  parent: { min: 48, button: 48, primary: 56 },
  child: { min: 48, button: 56, primary: 64 },
};

export const MIN_TARGET = 48;

export const BORDER_WIDTH = 1;
