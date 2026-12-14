import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from './theme';

/** Share of the hold that has passed, 0 to 1. Pure, so the ring and its test use the same rule. */
export const holdProgress = (heldMs: number, holdMs: number): number =>
  holdMs <= 0 ? 0 : Math.min(1, Math.max(0, heldMs / holdMs));

/**
 * A ring around the SOS circle that fills while the button is held. Decoration only, and it keeps
 * no time of its own: the caller passes how long the button has been held (from the arm state the
 * screen already keeps) and the hold length. The hold timing is decided by armStep, never here, so
 * the ring cannot disagree with it. There is no animation, so reduced motion needs no special case.
 * Hidden from screen readers; the live region on the screen says what is happening.
 */
export function HoldRing(props: {
  heldMs: number;
  holdMs: number;
  size?: number;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const size = props.size ?? 224;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const progress = holdProgress(props.heldMs, props.holdMs);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ position: 'absolute' }}
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden
        data-progress={progress}
      >
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.colors.border}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.colors.sos}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={circumference * (1 - progress)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {props.children}
    </View>
  );
}
