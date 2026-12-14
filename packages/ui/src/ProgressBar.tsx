import { View } from 'react-native';
import { useTheme } from './theme';

/** Share of `total` that is left, 0 to 1. Pure, so the bar and its test use the same rule. */
export const shareLeft = (leftMs: number, totalMs: number): number =>
  totalMs <= 0 ? 0 : Math.min(1, Math.max(0, leftMs / totalMs));

/**
 * A bar that shrinks as time runs out. Decoration: the numbers and words beside it carry the
 * meaning, so it is hidden from screen readers. It keeps no clock; the caller passes what is left.
 */
export function ProgressBar(props: { fraction: number }) {
  const theme = useTheme();
  const f = Math.min(1, Math.max(0, props.fraction));
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        height: 10,
        borderRadius: 5,
        backgroundColor: theme.colors.line,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          height: 10,
          width: `${f * 100}%`,
          borderRadius: 5,
          backgroundColor: theme.colors.primary,
        }}
      />
    </View>
  );
}
