import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

/**
 * Leading slot, title, subtitle, trailing slot. At least 64 dp tall. The whole row is the target
 * when `onPress` is given; `label` is then its screen-reader name.
 */
export function ListRow(props: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  label?: string;
}) {
  const theme = useTheme();
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        minHeight: 64,
        paddingVertical: theme.spacing.sm,
      }}
    >
      {props.leading}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{props.title}</Text>
        {props.subtitle ? (
          <Text variant="small" tone="muted">
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {props.trailing}
    </View>
  );
  if (!props.onPress) return body;
  return (
    <Touchable label={props.label ?? props.title} onPress={props.onPress} minSize={64}>
      {body}
    </Touchable>
  );
}
