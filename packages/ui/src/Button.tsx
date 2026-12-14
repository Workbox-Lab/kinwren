import { ActivityIndicator, View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'sos';

/**
 * One filled primary per screen. `quiet` is a text button that still has a 48 dp target.
 * `danger` is an outline red (a filled red button belongs inside a confirmation only).
 * `busy` keeps the label and sets the busy state for screen readers; it does not change the words.
 */
export function Button(props: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  const { variant = 'primary', size = 'md', busy, disabled } = props;
  const theme = useTheme();
  const c = theme.colors;
  const inactive = disabled || busy;
  const height = size === 'lg' ? theme.targets.primary : theme.targets.button;

  const look = (pressed: boolean) => {
    if (disabled) return { bg: c.surface, border: c.border, fg: c.muted };
    switch (variant) {
      case 'primary':
        return {
          bg: pressed ? c.primaryPressed : c.primary,
          border: 'transparent',
          fg: c.onPrimary,
        };
      case 'sos':
        return { bg: pressed ? c.sosPressed : c.sos, border: 'transparent', fg: c.onSos };
      case 'secondary':
        return { bg: pressed ? c.primarySoft : c.surface, border: c.primary, fg: c.primary };
      case 'danger':
        return { bg: pressed ? c.danger.bg : c.surface, border: c.danger.fg, fg: c.danger.fg };
      case 'quiet':
        return {
          bg: pressed ? c.primarySoft : 'transparent',
          border: 'transparent',
          fg: c.primary,
        };
    }
  };

  return (
    <Touchable
      label={props.label}
      onPress={inactive ? undefined : props.onPress}
      disabled={inactive}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      minSize={height}
      style={({ pressed }) => {
        const l = look(pressed);
        return {
          backgroundColor: l.bg,
          borderColor: l.border,
          borderWidth: 2,
          borderRadius: theme.radii.md,
          paddingHorizontal: theme.spacing.lg,
          alignSelf: props.fullWidth ? 'stretch' : 'flex-start',
        };
      }}
    >
      {({ pressed }) => {
        const fg = look(pressed).fg;
        return (
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            {busy ? (
              <ActivityIndicator color={fg} />
            ) : props.icon ? (
              <Icon name={props.icon} size={20} color={fg} />
            ) : null}
            <Text variant="bodyStrong" style={{ color: fg, textAlign: 'center', flexShrink: 1 }}>
              {props.label}
            </Text>
          </View>
        );
      }}
    </Touchable>
  );
}
