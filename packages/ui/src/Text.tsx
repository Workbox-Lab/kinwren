import type { ReactNode } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { useTheme } from './theme';
import { CHROME_FONT_CAP, type TypeVariant } from './tokens';

export type TextTone =
  'default' | 'muted' | 'primary' | 'onPrimary' | 'danger' | 'ok' | 'info' | 'warn';

/**
 * Themed text. Body text grows with the phone's font size without limit. Only fixed-size chrome
 * (chips, tab labels, the word inside the SOS circle) passes `chrome` to stop at CHROME_FONT_CAP.
 */
export function Text(
  props: Omit<RNTextProps, 'children'> & {
    variant?: TypeVariant;
    tone?: TextTone;
    chrome?: boolean;
    header?: boolean;
    children: ReactNode;
  },
) {
  const { variant = 'body', tone = 'default', chrome, header, style, children, ...rest } = props;
  const theme = useTheme();
  const c = theme.colors;
  const color = {
    default: c.ink,
    muted: c.muted,
    primary: c.primary,
    onPrimary: c.onPrimary,
    danger: c.danger.fg,
    ok: c.ok.fg,
    info: c.info.fg,
    warn: c.warn.fg,
  }[tone];
  return (
    <RNText
      accessibilityRole={header ? 'header' : undefined}
      maxFontSizeMultiplier={chrome ? CHROME_FONT_CAP : undefined}
      {...rest}
      style={[theme.type[variant], { color }, style]}
    >
      {children}
    </RNText>
  );
}
