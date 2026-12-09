import { EmptyState, Screen, alertLine, colors, useFamilySession } from '@kinwren/shared';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAlerts } from '../../src/useFamilyData';

const when = (ms: number) => new Date(ms).toLocaleString();

export default function AlertsScreen() {
  const familyId = useFamilySession();
  const { alerts, error } = useAlerts(familyId);

  if (!familyId || error || !alerts || alerts.length === 0) {
    return (
      <Screen>
        <EmptyState
          title={error ? 'Cannot show alerts' : 'No alerts yet'}
          body={
            error
              ? 'Kinwren could not read the alerts. If you were removed from this family, you no longer have access.'
              : 'Arrive and leave alerts for your places appear here and as notifications. They are best effort and can be late or missed, so check the map as well. SOS alerts and check-ins are not built yet. Kinwren is not an emergency service: in an emergency, call your local emergency number.'
          }
        />
      </Screen>
    );
  }
  return (
    <ScrollView>
      <Screen>
        <Text style={styles.note}>
          Best effort: alerts can be late, repeated or missed. Times are when the phone took the
          position.
        </Text>
        {alerts.map((a) => (
          <View key={a.id} style={styles.row}>
            <Text style={styles.title}>{alertLine(a)}</Text>
            <Text style={styles.when}>{when(a.at)}</Text>
          </View>
        ))}
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  row: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 2 },
  title: { fontSize: 16, fontWeight: '600', color: colors.ink },
  when: { fontSize: 14, color: colors.muted },
});
