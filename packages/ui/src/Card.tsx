import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { toneLook, type Tone } from './tone';
import { BORDER_WIDTH } from './tokens';

/** Flat card: 1 dp border, no shadow. A tone adds a soft background and a coloured title. */
export function Card(props: {
  tone?: Tone;
  icon?: IconName;
  title?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const look = toneLook(theme.colors, props.tone ?? 'default');
  return (
    <View
      style={{
        backgroundColor: look.bg,
        borderColor: look.border,
        borderWidth: BORDER_WIDTH,
        borderRadius: theme.radii.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
      }}
    >
      {props.title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          {props.icon ? <Icon name={props.icon} size={22} color={look.fg} /> : null}
          <Text variant="h2" header style={{ color: look.fg, flexShrink: 1 }}>
            {props.title}
          </Text>
        </View>
      ) : null}
      {props.children}
    </View>
  );
}
