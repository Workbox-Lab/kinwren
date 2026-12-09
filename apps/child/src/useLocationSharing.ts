import {
  createStartGate,
  describeSharing,
  mergePermissions,
  nextStep,
  tryStart,
  setLocationCapability,
  useFamilySession,
  waitForUid,
  type CapabilityState,
  type FlowInput,
  type PermissionState,
  type SharingStatus,
} from '@kinwren/shared';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, PermissionsAndroid } from 'react-native';
import {
  isSharingRunning,
  lastUpload,
  readPermissions,
  startSharing,
  subscribeUpload,
} from './locationTask';
import { sharingGuard } from './sharingGuard';

const NOTIFICATIONS = 'android.permission.POST_NOTIFICATIONS' as const;

export interface LocationSharing {
  flow: FlowInput;
  status: SharingStatus;
  step: ReturnType<typeof nextStep>;
  /** True when Android refused to start the sharing service on the last try. */
  startFailed: boolean;
  /** Mirrors the capability the child card shows. */
  capability: CapabilityState;
  acceptDisclosure: () => void;
  /** Runs the next permission request or the start, whichever the flow needs. */
  advance: () => Promise<void>;
  /** The system asks for "all the time" through Settings on Android 11 and later. */
  openSettings: () => void;
}

/**
 * State and actions for the Location screen. There is deliberately no stop or pause action: the
 * a parent ends sharing by removing the phone from the family (docs/DECISIONS.md). Permissions are re-read whenever the app comes to
 * the front, because the child can change them in Android settings at any time.
 */
export function useLocationSharing(): LocationSharing {
  const familyId = useFamilySession();
  const [disclosureAccepted, setAccepted] = useState(false);
  const [perm, setPerm] = useState<PermissionState>({
    notifications: false,
    foreground: false,
    background: false,
  });
  const [running, setRunning] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const gate = useRef(createStartGate());
  const upload = useSyncExternalStore(subscribeUpload, lastUpload);

  const refresh = useCallback(async () => {
    const [os, started] = await Promise.all([
      readPermissions().catch(() => ({
        foreground: false,
        background: false,
        notifications: false,
      })),
      isSharingRunning(),
    ]);
    // Keep the same object when nothing changed, so the resume effect below is not re-run.
    setPerm((prev) => mergePermissions(prev, os));
    setRunning(started);
  }, []);

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      gate.current.reset(); // one start attempt each time the app comes to the front
      void refresh();
    });
    return () => sub.remove();
  }, [refresh, familyId]);

  // After a phone restart or a killed app, sharing resumes only when the child opens the app
  // (Android does not let a location service start from the background). Resume if it was on.
  // At most one attempt per foreground: a refused start is not retried in a loop.
  const { notifications, foreground, background } = perm;
  useEffect(() => {
    if (!familyId || running || !notifications || !foreground || !background) return;
    if (!gate.current.take()) return;
    void sharingGuard.get().then(async (guard) => {
      if (guard !== familyId) return;
      const result = await tryStart({
        start: () => startSharing(familyId),
        clearGuard: () => sharingGuard.clear(),
      });
      setStartFailed(result === 'failed');
      await refresh();
    });
  }, [familyId, running, notifications, foreground, background, refresh]);

  const flow: FlowInput = {
    paired: familyId != null,
    // Background permission can only have been granted after the in-app notice, and a running
    // service means the notice was accepted in an earlier session.
    disclosureAccepted: disclosureAccepted || perm.background || running,
    ...perm,
    serviceRunning: running,
  };
  const status = describeSharing(
    flow,
    upload?.outcome.kind === 'sent' ? upload.at : null,
    Date.now(),
  );

  const advance = async () => {
    switch (nextStep(flow)) {
      case 'notifications':
        await PermissionsAndroid.request(NOTIFICATIONS);
        break;
      case 'foreground':
        await Location.requestForegroundPermissionsAsync();
        break;
      case 'background':
        // On Android 11 and later this sends the child to Settings; nothing is granted here.
        await Location.requestBackgroundPermissionsAsync();
        break;
      case 'ready': {
        if (!familyId) break;
        const result = await tryStart({
          start: () => startSharing(familyId),
          clearGuard: () => sharingGuard.clear(),
        });
        setStartFailed(result === 'failed');
        if (result === 'started') {
          const uid = await waitForUid(3000);
          if (uid) await setLocationCapability(familyId, uid, 'on').catch(() => undefined);
        }
        break;
      }
      default:
        break;
    }
    await refresh();
  };

  return {
    flow,
    status,
    step: nextStep(flow),
    startFailed,
    capability: status.capability,
    acceptDisclosure: () => setAccepted(true),
    advance,
    openSettings: () => void Linking.openSettings(),
  };
}
