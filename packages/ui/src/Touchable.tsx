import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { MIN_TARGET } from './tokens';

/**
 * The size rule lives here so no component can skip it. Every touch target is at least 48 dp tall
 * and wide, whatever `minSize` the caller asks for. The test checks these style props. It does not
 * measure layout: a parent that squeezes the target is not caught (nothing was measured on a phone).
 */
export function touchableStyle(minSize: number = MIN_TARGET): ViewStyle {
  const size = Math.max(MIN_TARGET, minSize);
  return { minHeight: size, minWidth: size, justifyContent: 'center' };
}

export function Touchable(
  props: Omit<PressableProps, 'style' | 'children'> & {
    /** What a screen reader says. Required: a target with no name is not accepted. */
    label: string;
    minSize?: number;
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    children: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  },
) {
  const { label, minSize, style, children, accessibilityRole = 'button', ...rest } = props;
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={label}
      {...rest}
      style={(state) => [
        touchableStyle(minSize),
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      {children}
    </Pressable>
  );
}
