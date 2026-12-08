import { Text, View, StyleSheet } from 'react-native';
import { CAPABILITIES, describeCapability, type CapabilityId } from './capabilities';
import type { CapabilityState } from './schema';
import { colors } from './ui';

/**
 * Child-facing card: every capability in the registry, who can see it, and its current state.
 * Rendered from CAPABILITIES (derived from docs/DATA-INVENTORY.md), so nothing can be hidden.
 */
export function TransparencyCard(props: { state: Record<CapabilityId, CapabilityState> }) {
  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.heading}>What Kinwren can see on this phone</Text>
      <Text style={styles.intro}>
        Your parents can see the items marked "Parents and you". Items marked "Parents only" are
        details only they can open. You can ask them about any of it.
      </Text>
      {CAPABILITIES.map((c) => (
        <View key={c.id} style={styles.row}>
          <Text style={styles.title}>
            {c.title}: {describeCapability(c, props.state[c.id])}
          </Text>
          <Text style={styles.text}>{c.childText}</Text>
          <Text style={styles.who}>
            {c.visibleTo === 'parents-only' ? 'Parents only' : 'Parents and you'}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 10 },
  heading: { fontSize: 18, fontWeight: '600', color: colors.ink },
  intro: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  row: { gap: 2, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink },
  text: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  who: { fontSize: 12, color: colors.accent },
});
