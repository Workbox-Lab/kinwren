import { View } from 'react-native';
import { Button } from './Button';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { toneLook } from './tone';
import { Touchable } from './Touchable';

const ICON: Record<'info' | 'warn' | 'urgent', IconName> = {
  info: 'info',
  warn: 'alert-triangle',
  urgent: 'alert-octagon',
};

/**
 * Inline strip: icon, title, one detail line, one action, optional close. The permission warning
 * is a `warn` banner, not an `urgent` one, so it never looks like an SOS.
 */
export function Banner(props: {
  tone: 'info' | 'warn' | 'urgent';
  title: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
  onClose?: () => void;
  /** Screen-reader name of the close control. Required with `onClose`. */
  closeLabel?: string;
}) {
  const theme = useTheme();
  const look = toneLook(theme.colors, props.tone);
  return (
    <View
      accessibilityRole={props.tone === 'urgent' ? 'alert' : 'summary'}
      style={{
        backgroundColor: look.bg,
        borderColor: look.border,
        borderWidth: 1,
        borderRadius: theme.radii.md,
        padding: theme.spacing.md,
        gap: theme.spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', gap: theme.spacing.md, alignItems: 'flex-start' }}>
        <Icon name={ICON[props.tone]} size={22} color={look.fg} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" style={{ color: look.fg }}>
            {props.title}
          </Text>
          {props.detail ? <Text variant="small">{props.detail}</Text> : null}
        </View>
        {props.onClose && props.closeLabel ? (
          <Touchable label={props.closeLabel} onPress={props.onClose}>
            <Icon name="x" size={20} color={look.fg} />
          </Touchable>
        ) : null}
      </View>
      {props.action ? (
        <Button variant="secondary" label={props.action.label} onPress={props.action.onPress} />
      ) : null}
    </View>
  );
}
