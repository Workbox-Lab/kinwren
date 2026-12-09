import {
  Button,
  EmptyState,
  Screen,
  ackSignal,
  buildAlertFeed,
  colors,
  describeAlert,
  permissionView,
  useFamilySession,
  type AlertView,
} from '@kinwren/shared';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAlerts, useNow } from '../../src/useFamilyData';
import { useNotificationPermission } from '../../src/useNotifications';

const when = (ms: number) => new Date(ms).toLocaleString();

export default function AlertsScreen() {
  const familyId = useFamilySession();
  const { alerts, openSos, error } = useAlerts(familyId);
  const permission = useNotificationPermission();
  const now = useNow(15_000);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const view = permissionView(permission.state);

  const acknowledge = async (v: AlertView) => {
    if (!familyId || !v.ackTarget) return;
    setBusyId(v.id);
    setAckError(null);
    try {
      await ackSignal({ familyId, ...v.ackTarget });
    } catch {
      setAckError('Could not mark this as seen. Check your connection and try again.');
    } finally {
      setBusyId(null);
    }
  };

  if (!familyId || error || !alerts) {
    return (
      <Screen>
        <EmptyState
          title={error ? 'Cannot show alerts' : 'Loading alerts'}
          body={
            error
              ? 'Kinwren could not read the alerts. If you were removed from this family, you no longer have access.'
              : 'Checking for alerts.'
          }
        />
      </Screen>
    );
  }
  const feed = buildAlertFeed(alerts, openSos);
  const empty = feed.pinned.length === 0 && feed.rest.length === 0;

  return (
    <ScrollView>
      <Screen>
        {!view.on && (
          <View style={styles.permission} accessibilityRole="alert">
            <Text style={styles.permissionTitle}>{view.title}</Text>
            <Text style={styles.body}>{view.body}</Text>
            {view.action && view.actionLabel ? (
              <Button
                label={view.actionLabel}
                onPress={view.action === 'request' ? permission.request : permission.openSettings}
              />
            ) : null}
          </View>
        )}
        {ackError ? <Text style={styles.error}>{ackError}</Text> : null}
        {empty ? (
          <EmptyState
            title="No alerts yet"
            body="SOS, pick-up requests, I'm OK check-ins and arrive and leave alerts for your places appear here. They are best effort and can be late or missed, so check the map as well. Kinwren is not an emergency service: in an emergency, call your local emergency number."
          />
        ) : (
          <Text style={styles.note}>
            Best effort: alerts can be late, repeated or missed. Kinwren is not an emergency
            service.
          </Text>
        )}
        {[...feed.pinned, ...feed.rest].map((a) => {
          const v = describeAlert(a, now);
          return (
            <View key={a.id} style={[styles.row, v.tone === 'urgent' && styles.urgent]}>
              <Text style={[styles.title, v.tone === 'urgent' && styles.urgentTitle]}>
                {v.title}
              </Text>
              <Text style={styles.when}>{when(v.at)}</Text>
              {v.lines.map((line) => (
                <Text key={line} style={styles.body}>
                  {line}
                </Text>
              ))}
              {v.ackable ? (
                <Button
                  label="A parent has seen this"
                  busy={busyId === v.id}
                  onPress={() => void acknowledge(v)}
                />
              ) : null}
            </View>
          );
        })}
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  body: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  error: { fontSize: 14, color: '#8a1c1c' },
  permission: {
    borderWidth: 1,
    borderColor: '#8a1c1c',
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  permissionTitle: { fontSize: 16, fontWeight: '700', color: '#8a1c1c' },
  row: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 4 },
  urgent: { borderColor: '#8a1c1c', borderWidth: 2 },
  title: { fontSize: 16, fontWeight: '600', color: colors.ink },
  urgentTitle: { color: '#8a1c1c' },
  when: { fontSize: 14, color: colors.muted },
});
