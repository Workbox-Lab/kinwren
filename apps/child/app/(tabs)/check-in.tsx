import { SIGNAL_COPY } from '@kinwren/shared';
import { Banner, Button, Card, Screen, Text, Tile } from '@kinwren/ui';
import { useState } from 'react';
import { SignalCard } from '../../src/SignalCard';
import { cancelPress, pressSignal } from '../../src/signals';
import { useSignals } from '../../src/useSignals';

export default function CheckInScreen() {
  const { views, now } = useSignals();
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
    <Screen topInset={false} bottomInset={false}>
      <Text tone="muted">{SIGNAL_COPY.checkInIntro}</Text>
      <Tile label={SIGNAL_COPY.okLabel} icon="smile" busy={busy} onPress={() => void send('ok')} />
      {confirmPickup ? (
        <Card tone="warn" icon="car" title={SIGNAL_COPY.pickupLabel}>
          <Text>{SIGNAL_COPY.pickupConfirm}</Text>
          <Button
            size="lg"
            fullWidth
            label={SIGNAL_COPY.pickupConfirmYes}
            busy={busy}
            onPress={() => void send('pickup')}
          />
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            label={SIGNAL_COPY.pickupConfirmNo}
            onPress={() => setConfirmPickup(false)}
          />
        </Card>
      ) : (
        <Tile
          variant="soft"
          label={SIGNAL_COPY.pickupLabel}
          icon="car"
          onPress={() => setConfirmPickup(true)}
        />
      )}
      {error ? <Banner tone="warn" title={error} announce /> : null}
      {views.pickup ? (
        <SignalCard
          kind="pickup"
          press={views.pickup}
          now={now}
          onCancel={(id) => void cancelPress(id)}
          onSafe={(id) => void send('ok', id)}
        />
      ) : null}
      {views.ok ? (
        <SignalCard
          kind="ok"
          press={views.ok}
          now={now}
          onCancel={(id) => void cancelPress(id)}
          onSafe={() => undefined}
        />
      ) : null}
    </Screen>
  );
}
