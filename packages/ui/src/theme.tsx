import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import {
  RADII,
  SPACING,
  TARGETS,
  TYPE,
  paletteFor,
  type Palette,
  type Personality,
  type Scheme,
} from './tokens';

export interface Theme {
  scheme: Scheme;
  personality: Personality;
  colors: Palette;
  type: (typeof TYPE)[Personality];
  radii: (typeof RADII)[Personality];
  targets: (typeof TARGETS)[Personality];
  spacing: typeof SPACING;
}

export function buildTheme(scheme: Scheme, personality: Personality): Theme {
  return {
    scheme,
    personality,
    colors: paletteFor(scheme, personality),
    type: TYPE[personality],
    radii: RADII[personality],
    targets: TARGETS[personality],
    spacing: SPACING,
  };
}

const ThemeContext = createContext<Theme | null>(null);

/**
 * Supplies tokens to every component. `scheme` defaults to the phone's setting; the apps start
 * using this provider in a later change, the gallery passes it explicitly.
 */
export function ThemeProvider(props: {
  personality: Personality;
  scheme?: Scheme;
  children: ReactNode;
}) {
  const system = useColorScheme();
  const scheme: Scheme = props.scheme ?? (system === 'dark' ? 'dark' : 'light');
  const theme = useMemo(() => buildTheme(scheme, props.personality), [scheme, props.personality]);
  return <ThemeContext.Provider value={theme}>{props.children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme needs a ThemeProvider above it');
  return t;
}
