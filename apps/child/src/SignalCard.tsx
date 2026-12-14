import { Button, SIGNAL_COPY, colors, type SignalKind } from '@kinwren/shared';
import { StyleSheet, Text, View } from 'react-native';
import type { PressView } from './useSignals';

/** What the family service confirmed about the last press of one kind, and the one button that fits. */
export function SignalCard(props: {
  kind: SignalKind;
  press: PressView;
  hideAction?: boolean;
  onCancel: (id: string) => void;
  onSafe: (id: string) => void;
}) {
  const { view, id } = props.press;
  return (
    <View
      style={[styles.card, view.tone === 'urgent' && styles.urgent]}
      accessibilityRole="summary"
    >
      <Text style={styles.headline}>{view.headline}</Text>
      {view.lines.map((l) => (
        <Text key={l} style={styles.line}>
          {l}
        </Text>
      ))}
      <Text style={styles.time}>Pressed {new Date(props.press.at).toLocaleTimeString()}</Text>
      {!props.hideAction && view.action === 'cancel_unsent' ? (
        <Button
          kind="secondary"
          label={SIGNAL_COPY.cancelUnsentLabel}
          onPress={() => props.onCancel(id)}
        />
      ) : null}
      {!props.hideAction && view.action === 'im_safe' ? (
        <Button kind="secondary" label={SIGNAL_COPY.safeLabel} onPress={() => props.onSafe(id)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, gap: 6 },
  urgent: { borderColor: '#9b1c1c' },
  headline: { fontSize: 16, fontWeight: '600', color: colors.ink },
  line: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  time: { fontSize: 12, color: colors.muted },
});
