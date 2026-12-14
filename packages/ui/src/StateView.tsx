import { ActivityIndicator, View } from 'react-native';
import { Button } from './Button';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { useTheme } from './theme';

/** Loading, error or offline. `retry` is shown only with a label and a handler (never on loading). */
export function StateView(props: {
  kind: 'loading' | 'error' | 'offline';
  message: string;
  retry?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ alignItems: 'center', gap: theme.spacing.md, padding: theme.spacing.xl }}
    >
      {props.kind === 'loading' ? (
        <ActivityIndicator size="large" color={c.primary} accessibilityLabel={props.message} />
      ) : (
        <Icon
          name={props.kind === 'offline' ? 'wifi-off' : 'alert-triangle'}
          size={36}
          color={c.warn.fg}
        />
      )}
      <Text style={{ textAlign: 'center' }}>{props.message}</Text>
      {props.kind !== 'loading' && props.retry ? (
        <View style={{ alignSelf: 'center' }}>
          <Button variant="secondary" label={props.retry.label} onPress={props.retry.onPress} />
        </View>
      ) : null}
    </View>
  );
}
