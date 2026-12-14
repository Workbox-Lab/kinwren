import { View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { toneLook, type Tone } from './tone';

/**
 * A status is an icon, a word and a colour, never colour alone, so `icon` is required.
 * It is fixed-size chrome, so its text stops growing at CHROME_FONT_CAP.
 */
export function StatusChip(props: { tone?: Tone; icon: IconName; label: string }) {
  const theme = useTheme();
  const look = toneLook(theme.colors, props.tone ?? 'default');
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        maxWidth: '100%',
        gap: 6,
        minHeight: 28,
        paddingVertical: 2,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radii.pill,
        borderWidth: 1,
        borderColor: look.border,
        backgroundColor: look.bg,
      }}
    >
      <Icon name={props.icon} size={16} color={look.fg} />
      <Text variant="caption" chrome style={{ color: look.fg, flexShrink: 1 }}>
        {props.label}
      </Text>
    </View>
  );
}
