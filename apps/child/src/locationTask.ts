// Background location task for the child app. This file is imported by app/_layout.tsx so the
// task is defined at module level before React mounts, which is when Expo looks it up after a
// process restart. All decisions live in @kinwren/shared (handleLocationBatch) and are tested
// there. This file only connects them to Expo, Firebase and secure storage.
import {
  LOCATION_TASK_NAME,
  SAMPLING,
  SERVICE_NOTIFICATION,
  deviceTokenDeps,
  handleLocationBatch,
  handleMembershipLost,
  initFirebase,
  readMemberFromServer,
  registerLocalStateCleaner,
  registerLocationTask,
  reportLocation,
  runtimeConfigFromExpo,
  setLocationCapability,
  signOutUser,
  removeDeviceToken,
  waitForUid,
  type BatchOutcome,
  type LocationSample,
  type UploadDeps,
} from '@kinwren/shared';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import { PermissionsAndroid } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import { familyStorage } from './familyStorage';
import { sharingGuard } from './sharingGuard';

/** Last result, for the Location screen. Memory only: nothing about positions is stored here. */
let last: { at: number; outcome: BatchOutcome } | null = null;
const listeners = new Set<() => void>();
export const lastUpload = () => last;
export function subscribeUpload(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function stopSharing() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
  await sharingGuard.clear();
}

/**
 * Real OS permission state. Approximate-only location counts as not granted: places need precise
 * fixes. Notifications count too: without them Android does not show the sharing notice.
 */
export async function readPermissions() {
  const [fg, bg, notifications] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS').catch(() => false),
  ]);
  return {
    notifications,
    foreground: fg.granted && fg.android?.accuracy !== 'coarse',
    background: bg.granted,
  };
}

function realDeps(): UploadDeps {
  return {
    getFamilyId: () => familyStorage.get(),
    getGuard: () => sharingGuard.get(),
    getUid: () => waitForUid(),
    permissions: readPermissions,
    readMember: readMemberFromServer,
    onLost: async () => {
      const uid = await waitForUid(2000);
      await handleMembershipLost({
        removeDeviceToken: async () => {
          if (uid) await removeDeviceToken(deviceTokenDeps(uid));
        },
        signOut: signOutUser,
      });
    },
    battery: async () => {
      const level = await Battery.getBatteryLevelAsync();
      return level < 0 ? null : Math.round(level * 100);
    },
    report: (familyId, fix) => reportLocation({ familyId, fix }),
    stopTask: stopSharing,
    setLocationState: async (state) => {
      const [familyId, uid] = await Promise.all([familyStorage.get(), waitForUid(2000)]);
      if (familyId && uid) await setLocationCapability(familyId, uid, state);
    },
  };
}

const toSample = (l: Location.LocationObject): LocationSample => ({
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  accuracy: l.coords.accuracy,
  speed: l.coords.speed,
  ts: l.timestamp,
});

// A headless start has not run the layout, so App Check is not set up yet. initFirebase is
// idempotent.
async function ensureFirebase() {
  await initFirebase(runtimeConfigFromExpo(), process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN);
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  LOCATION_TASK_NAME,
  async ({ data, error }) => {
    try {
      await ensureFirebase();
      // On an OS error (for example the permission was revoked) run the same checks with no
      // samples, so the task stops itself instead of idling.
      const samples = error ? [] : (data?.locations ?? []).map(toSample);
      const outcome = await handleLocationBatch(realDeps(), samples);
      last = { at: Date.now(), outcome };
      listeners.forEach((l) => l());
    } catch (e) {
      console.warn('Location task failed:', e);
    }
  },
);

// What the removal handler runs for this task and its saved state.
registerLocationTask(stopSharing);
registerLocalStateCleaner('familyIdStorage', () => familyStorage.remove());

/**
 * Starts the foreground service and updates. Call it from a user action or while the app is in
 * the foreground: Android 14 does not allow starting a location service from the background.
 */
export async function startSharing(familyId: string) {
  await sharingGuard.set(familyId);
  await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: SAMPLING.timeIntervalMs,
    distanceInterval: SAMPLING.distanceIntervalM,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: SERVICE_NOTIFICATION.title,
      notificationBody: SERVICE_NOTIFICATION.body,
      // Keep sharing after the app is swiped away, as long as Android allows it.
      killServiceOnDestroy: false,
    },
  });
}

export const isSharingRunning = () =>
  Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => false);
