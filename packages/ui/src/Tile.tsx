import { ActivityIndicator, View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

/**
 * A large action tile (96 dp): icon on the start side, one label. For the two check-in actions.
 * `primary` is the one filled tile on a screen; `soft` is the quieter one with a border. The
 * label is body text and scales fully. Busy keeps the label and sets the busy state.
 */
export function Tile(props: {
  label: string;
  icon: IconName;
  onPress: () => void;
  variant?: 'primary' | 'soft';
  busy?: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const primary = (props.variant ?? 'primary') === 'primary';
  const fg = primary ? c.onPrimary : c.primary;
  return (
    <Touchable
      label={props.label}
      onPress={props.busy ? undefined : props.onPress}
      disabled={props.busy}
      accessibilityState={{ busy: !!props.busy }}
      minSize={96}
      style={({ pressed }) => ({
        backgroundColor: primary
          ? pressed
            ? c.primaryPressed
            : c.primary
          : pressed
            ? c.primarySoft
            : c.surface,
        borderColor: primary ? 'transparent' : c.primary,
        borderWidth: 2,
        borderRadius: theme.radii.lg,
        paddingHorizontal: theme.spacing.lg,
        alignSelf: 'stretch',
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg }}>
        {props.busy ? (
          <ActivityIndicator color={fg} />
        ) : (
          <Icon name={props.icon} size={32} color={fg} />
        )}
        <Text variant="h2" style={{ color: fg, flexShrink: 1 }}>
          {props.label}
        </Text>
      </View>
    </Touchable>
  );
}
