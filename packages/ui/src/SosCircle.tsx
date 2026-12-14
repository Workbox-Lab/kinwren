import { View } from 'react-native';
import { HoldRing } from './HoldRing';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { useTheme } from './theme';

/**
 * The round SOS control: a red circle with an icon and the word, inside a HoldRing. Presentation
 * only. It is not a button: the screen wraps it in the Pressable that arms SOS, and passes how
 * long the hold has lasted. The word is fixed-size chrome (capped at 1.3). No pulsing, no flashing.
 */
export function SosCircle(props: { word: string; heldMs: number; holdMs: number; size?: number }) {
  const { colors } = useTheme();
  const size = props.size ?? 200;
  const inner = size - 32;
  return (
    <HoldRing heldMs={props.heldMs} holdMs={props.holdMs} size={size}>
      <View
        style={{
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          backgroundColor: colors.sos,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        <Icon name="alert-octagon" size={44} color={colors.onSos} />
        <Text variant="display" chrome style={{ color: colors.onSos }}>
          {props.word}
        </Text>
      </View>
    </HoldRing>
  );
}
