import { colors, type Banner } from '@kinwren/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Shown over the app when a push arrives while it is open. Tap to open the Alerts tab. */
export function NotificationBanner(props: {
  banner: Banner | null;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  if (!props.banner) return null;
  const { title, body, urgent } = props.banner;
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${body} Open alerts.`}
        onPress={props.onOpen}
        style={[styles.card, urgent && styles.urgent]}
      >
        <Text style={styles.title}>{title}</Text>
        {body ? <Text style={styles.body}>{body}</Text> : null}
        <Text style={styles.hint}>Tap to open Alerts</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={props.onDismiss} style={styles.dismiss}>
        <Text style={styles.dismissText}>Dismiss</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 40, left: 12, right: 12, gap: 6 },
  card: {
    backgroundColor: colors.ink,
    borderRadius: 14,
    padding: 14,
    gap: 4,
    elevation: 6,
  },
  urgent: { backgroundColor: '#8a1c1c' },
  title: { color: '#fff', fontSize: 16, fontWeight: '700' },
  body: { color: '#fff', fontSize: 14, lineHeight: 20 },
  hint: { color: '#ffffffcc', fontSize: 12 },
  dismiss: { alignSelf: 'flex-end', padding: 8 },
  dismissText: { color: colors.ink, fontWeight: '600' },
});
