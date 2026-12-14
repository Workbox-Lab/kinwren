import {
  ARM_VIBRATION_MS,
  IDLE,
  SIGNAL,
  SIGNAL_COPY,
  armStep,
  cancelSecondsLeft,
  describeLocationForSos,
  holdSecondsLeft,
  shouldVibrateOnArm,
  useFamilySession,
  waitForUid,
  watchLatestLocation,
  type ArmEvent,
  type ArmState,
  type LatestLocation,
} from '@kinwren/shared';
import {
  Banner,
  Button,
  Card,
  ProgressBar,
  Screen,
  SosCircle,
  Text,
  shareLeft,
  useTheme,
} from '@kinwren/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { SignalCard } from '../../src/SignalCard';
import { cancelPress, pressSignal } from '../../src/signals';
import { useLocationSharing } from '../../src/useLocationSharing';
import { useSignals } from '../../src/useSignals';

export default function SOSScreen() {
  const familyId = useFamilySession();
  const sharing = useLocationSharing().capability;
  const { views, now } = useSignals();
  const theme = useTheme();
  const [stored, setStored] = useState<LatestLocation | null>(null);
  const [arm, setArm] = useState<ArmState>(IDLE);
  const armRef = useRef<ArmState>(IDLE);
  const [error, setError] = useState<string | null>(null);
  // Redraws the countdowns: a tick that changes no state would not.
  const [clock, setClock] = useState(Date.now());

  // The age of the position the family service holds for this phone (the child may read it).
  useEffect(() => {
    if (!familyId) return;
    let off: (() => void) | undefined;
    let live = true;
    void waitForUid(3000).then((uid) => {
      if (!live || !uid) return;
      off = watchLatestLocation(familyId, uid, setStored, () => setStored(null));
    });
    return () => {
      live = false;
      off?.();
    };
  }, [familyId]);

  const dispatch = useCallback((event: ArmEvent) => {
    const prev = armRef.current;
    const step = armStep(prev, event);
    armRef.current = step.state;
    setArm(step.state);
    // One short buzz when SOS arms. Never on a result, and no sound.
    if (shouldVibrateOnArm(prev, step.state)) Vibration.vibrate(ARM_VIBRATION_MS);
    if (step.effect.e === 'enqueue') {
      setError(null);
      pressSignal('sos', { holdMs: SIGNAL.cancelWindowMs })
        .then((r) => dispatch({ t: 'queued', id: r.id, created: r.created }))
        .catch(() => {
          setError(SIGNAL_COPY.saveFailed);
          dispatch({ t: 'queueFailed' });
        });
    } else if (step.effect.e === 'cancelEntry') {
      void cancelPress(step.effect.id);
    }
  }, []);

  // Drives the hold and the cancel window.
  useEffect(() => {
    if (arm.s === 'idle') return;
    const timer = setInterval(() => {
      const t = Date.now();
      setClock(t);
      dispatch({ t: 'tick', now: t });
    }, 100);
    return () => clearInterval(timer);
  }, [arm.s, dispatch]);

  const press = views.sos;
  const holdLeft = holdSecondsLeft(arm, clock);
  const cancelLeft = cancelSecondsLeft(arm, clock);
  // How long the button has been held. Only decoration for the ring: armStep decides the hold.
  const heldMs = arm.s === 'arming' ? clock - arm.since : arm.s === 'armed' ? SIGNAL.holdMs : 0;

  return (
    <Screen topInset={false} bottomInset={false}>
      <Text tone="muted">{SIGNAL_COPY.sosIntro}</Text>

      <View style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        {arm.s === 'armed' ? (
          // Armed: the circle stays where it was but is no longer a control, so a second tap on
          // the same spot does nothing. Cancel is in the card below, away from it.
          <SosCircle
            word={SIGNAL_COPY.kindName.sos}
            heldMs={heldMs}
            holdMs={SIGNAL.holdMs}
            size={200}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SIGNAL_COPY.holdLabel}
            accessibilityHint={SIGNAL_COPY.holdHint}
            accessibilityActions={[{ name: 'arm', label: SIGNAL_COPY.armActionLabel }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'arm') dispatch({ t: 'arm', now: Date.now() });
            }}
            onPressIn={() => dispatch({ t: 'pressIn', now: Date.now() })}
            onPressOut={() => dispatch({ t: 'pressOut', now: Date.now() })}
          >
            <SosCircle
              word={SIGNAL_COPY.kindName.sos}
              heldMs={heldMs}
              holdMs={SIGNAL.holdMs}
              size={200}
            />
          </Pressable>
        )}
        {arm.s !== 'armed' ? (
          <Text variant="bodyStrong">
            {arm.s === 'arming' && holdLeft != null
              ? SIGNAL_COPY.holding(holdLeft)
              : SIGNAL_COPY.holdLabel}
          </Text>
        ) : null}
      </View>

      {arm.s === 'armed' ? (
        <Card tone="info">
          {/* Read out once when it arms. The visible countdown below changes every second and is not announced. */}
          <Text
            accessibilityLiveRegion="polite"
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
          >
            {SIGNAL_COPY.armedAnnounce}
          </Text>
          {/* The countdown is the focal element of this card. */}
          <Text variant="display" tone="info" style={{ textAlign: 'center' }}>
            {cancelLeft != null && arm.id ? String(cancelLeft) : ''}
          </Text>
          <Text variant="bodyStrong">
            {cancelLeft != null && arm.id
              ? SIGNAL_COPY.cancelWindow(cancelLeft)
              : SIGNAL_COPY.savingOnPhone}
          </Text>
          <ProgressBar
            fraction={
              arm.id
                ? shareLeft(arm.armedAt + SIGNAL.cancelWindowMs - clock, SIGNAL.cancelWindowMs)
                : 1
            }
          />
          {/* Secondary style on purpose: it must not look like the thing to press next. */}
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            label={SIGNAL_COPY.cancelLabel}
            onPress={() => dispatch({ t: 'cancel', now: Date.now() })}
          />
        </Card>
      ) : null}

      {error ? <Banner tone="warn" title={error} announce /> : null}

      {press ? (
        <SignalCard
          kind="sos"
          press={press}
          now={now}
          hideAction={arm.s === 'armed'}
          onCancel={(id) => void cancelPress(id)}
          onSafe={(id) =>
            void pressSignal('ok', { resolvesId: id }).catch(() => setError(SIGNAL_COPY.saveFailed))
          }
        />
      ) : null}

      <Card tone="info" icon="info" title={SIGNAL_COPY.howSosWorks}>
        <Text>{SIGNAL_COPY.sosBestEffort}</Text>
      </Card>

      <Card icon="map-pin" title={SIGNAL_COPY.positionHeading}>
        {describeLocationForSos({ stored, sharing, now }).map((l) => (
          <Text key={l} variant="small" tone="muted">
            {l}
          </Text>
        ))}
      </Card>
    </Screen>
  );
}
