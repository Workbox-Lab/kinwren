import { Button, EmptyState, ErrorText, SIGNAL_COPY, Screen, colors } from '@kinwren/shared';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SignalCard } from '../../src/SignalCard';
import { cancelPress, pressSignal } from '../../src/signals';
import { useSignals } from '../../src/useSignals';

export default function CheckInScreen() {
  const { views } = useSignals();
  const [confirmPickup, setConfirmPickup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A second tap while the first is being saved, or soon after, shows the first press: the queue
  // merges it (REPEAT_GUARD_MS), so a double tap never makes two check-ins.
  const send = async (kind: 'ok' | 'pickup', resolvesId?: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await pressSignal(kind, { resolvesId });
    } catch {
      setError(SIGNAL_COPY.saveFailed);
    } finally {
      setBusy(false);
      setConfirmPickup(false);
    }
  };

  return (
    <ScrollView>
      <Screen>
        <EmptyState title="Check in" body={SIGNAL_COPY.checkInIntro} />
        <Button label={SIGNAL_COPY.okLabel} busy={busy} onPress={() => void send('ok')} />
        {confirmPickup ? (
          <View style={styles.box}>
            <Text style={styles.text}>{SIGNAL_COPY.pickupConfirm}</Text>
            <Button
              label={SIGNAL_COPY.pickupConfirmYes}
              busy={busy}
              onPress={() => void send('pickup')}
            />
            <Button
              kind="secondary"
              label={SIGNAL_COPY.pickupConfirmNo}
              onPress={() => setConfirmPickup(false)}
            />
          </View>
        ) : (
          <Button
            kind="secondary"
            label={SIGNAL_COPY.pickupLabel}
            onPress={() => setConfirmPickup(true)}
          />
        )}
        <ErrorText>{error}</ErrorText>
        {views.pickup ? (
          <SignalCard
            kind="pickup"
            press={views.pickup}
            onCancel={(id) => void cancelPress(id)}
            onSafe={(id) => void send('ok', id)}
          />
        ) : null}
        {views.ok ? (
          <SignalCard
            kind="ok"
            press={views.ok}
            onCancel={(id) => void cancelPress(id)}
            onSafe={() => undefined}
          />
        ) : null}
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#d9dee5', borderRadius: 12, padding: 12, gap: 8 },
  text: { fontSize: 15, lineHeight: 21, color: colors.ink },
});
