import { DISCLOSURE, Screen, colors, type PermissionFlowStep } from '@kinwren/shared';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocationSharing } from '../../src/useLocationSharing';

const ACTION: Partial<Record<PermissionFlowStep, string>> = {
  notifications: 'Allow notifications',
  foreground: 'Allow location',
  background: 'Allow all the time',
  ready: 'Start sharing',
};

export default function LocationScreen() {
  const s = useLocationSharing();
  return (
    <ScrollView>
      <Screen>
        <View style={styles.card}>
          <Text style={styles.title}>{s.status.headline}</Text>
          <Text style={styles.body}>{s.status.detail}</Text>
        </View>

        {s.startFailed && (
          <Text style={styles.body}>
            Android did not let Kinwren start sharing. Nothing is shared. Open the app again to
            retry.
          </Text>
        )}

        {s.step === 'disclosure' && (
          <View style={styles.card}>
            <Text style={styles.title}>{DISCLOSURE.title}</Text>
            {DISCLOSURE.body.map((line) => (
              <Text key={line} style={styles.body}>
                {line}
              </Text>
            ))}
            <Pressable
              style={styles.button}
              onPress={s.acceptDisclosure}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{DISCLOSURE.accept}</Text>
            </Pressable>
          </View>
        )}

        {ACTION[s.step] && (
          <Pressable
            style={styles.button}
            onPress={() => void s.advance()}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>{ACTION[s.step]}</Text>
          </Pressable>
        )}
        {(s.step === 'background' || s.step === 'foreground') && (
          <Pressable style={styles.link} onPress={s.openSettings} accessibilityRole="link">
            <Text style={styles.linkText}>Open Android settings</Text>
          </Pressable>
        )}
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  button: { backgroundColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  link: { padding: 8, alignItems: 'center' },
  linkText: { color: colors.accent, fontSize: 15 },
});
