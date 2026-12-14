import {
  Button,
  EmptyState,
  ErrorText,
  IDLE,
  SIGNAL_COPY,
  SIGNAL,
  Screen,
  armStep,
  cancelSecondsLeft,
  colors,
  describeLocationForSos,
  holdSecondsLeft,
  useFamilySession,
  waitForUid,
  watchLatestLocation,
  type ArmEvent,
  type ArmState,
  type LatestLocation,
} from '@kinwren/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SignalCard } from '../../src/SignalCard';
import { cancelPress, pressSignal } from '../../src/signals';
import { useLocationSharing } from '../../src/useLocationSharing';
import { useSignals } from '../../src/useSignals';

export default function SOSScreen() {
  const familyId = useFamilySession();
  const sharing = useLocationSharing().capability;
  const { views, now } = useSignals();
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
    const step = armStep(armRef.current, event);
    armRef.current = step.state;
    setArm(step.state);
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

  return (
    <ScrollView>
      <Screen>
        <EmptyState title="SOS" body={SIGNAL_COPY.sosIntro}>
          <Text style={styles.small}>{SIGNAL_COPY.sosBestEffort}</Text>
        </EmptyState>
        <View style={styles.box}>
          {describeLocationForSos({ stored, sharing, now }).map((l) => (
            <Text key={l} style={styles.small}>
              {l}
            </Text>
          ))}
        </View>

        {arm.s === 'armed' ? (
          <View style={styles.box}>
            {/* Read out once when it arms. The visible countdown below changes every second and is not announced. */}
            <Text accessibilityLiveRegion="polite" style={styles.hidden}>
              {SIGNAL_COPY.armedAnnounce}
            </Text>
            <Text style={styles.armed}>
              {cancelLeft != null && arm.id
                ? SIGNAL_COPY.cancelWindow(cancelLeft)
                : 'Saving on this phone.'}
            </Text>
            <Button
              kind="secondary"
              label={SIGNAL_COPY.cancelLabel}
              onPress={() => dispatch({ t: 'cancel', now: Date.now() })}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SIGNAL_COPY.holdLabel}
            accessibilityHint="Press and hold for 2 seconds. You then have 5 seconds to cancel."
            accessibilityActions={[{ name: 'arm', label: SIGNAL_COPY.armActionLabel }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'arm') dispatch({ t: 'arm', now: Date.now() });
            }}
            onPressIn={() => dispatch({ t: 'pressIn', now: Date.now() })}
            onPressOut={() => dispatch({ t: 'pressOut', now: Date.now() })}
            style={[styles.sos, arm.s === 'arming' && styles.holding]}
          >
            <Text style={styles.sosText}>
              {arm.s === 'arming' && holdLeft != null
                ? SIGNAL_COPY.holding(holdLeft)
                : SIGNAL_COPY.holdLabel}
            </Text>
          </Pressable>
        )}
        <ErrorText>{error}</ErrorText>

        {press ? (
          <SignalCard
            kind="sos"
            press={press}
            hideAction={arm.s === 'armed'}
            onCancel={(id) => void cancelPress(id)}
            onSafe={(id) =>
              void pressSignal('ok', { resolvesId: id }).catch(() =>
                setError(SIGNAL_COPY.saveFailed),
              )
            }
          />
        ) : null}
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  box: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, gap: 8 },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  armed: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  sos: {
    minHeight: 120,
    borderRadius: 16,
    backgroundColor: '#9b1c1c',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  holding: { backgroundColor: '#6e1313' },
  sosText: { color: '#ffffff', fontSize: 22, fontWeight: '700', textAlign: 'center' },
});
