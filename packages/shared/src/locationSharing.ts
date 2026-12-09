import { registerMonitoringTask, verifyMembership, type MemberRead } from './membership';
import { LOCATION, type CapabilityState, type LocationFix } from './schema';

// Child phone: the rules for sharing a position from a background task. No React, no Firebase and
// no Expo imports, so every branch is unit-tested. The real calls are supplied by the child app.

export const LOCATION_TASK_NAME = 'kinwren-location-sharing';

/** Wording the child app shows. Kept here so tests can check it against the policy. */
export const DISCLOSURE = {
  title: 'Share this phone\u2019s location with your family',
  body: [
    'Kinwren collects this phone\u2019s location, including when the app is closed or not in use, so that your parents can see where it is, how fast it is moving and its battery level.',
    'Your parents can see this. Nobody outside your family can. Only the latest position is kept. Kinwren does not store a route history.',
    'There is no pause button in Kinwren. A parent can stop this by removing this phone from the family. While sharing is on, Android shows a notification. If you turn off location or notifications for Kinwren in Android settings, or stop Kinwren from the Android Task Manager, sharing stops, your parents see that it is off, and it does not start again until you open Kinwren and start it.',
    'Kinwren does not listen, record audio or video, or take screenshots.',
  ],
  accept: 'I understand, continue',
} as const;

export const SERVICE_NOTIFICATION = {
  title: 'Kinwren is sharing this phone\u2019s location with your family',
  body: 'Your parents can see where this phone is. Open Kinwren to see what is shared.',
} as const;

export type SharingStop =
  'not_paired' | 'signed_out' | 'permission_revoked' | 'removed' | 'not_started';

export type BatchOutcome =
  | { kind: 'sent'; stored: boolean }
  | { kind: 'rate_limited' }
  | { kind: 'offline' }
  | { kind: 'denied_still_member' }
  | { kind: 'stopped'; reason: SharingStop }
  | { kind: 'empty' };

export interface PermissionState {
  foreground: boolean;
  background: boolean;
  /** Notifications allowed. Without them Android does not show the sharing notice, so sharing stops. */
  notifications: boolean;
}

export interface LocationSample {
  lat: number;
  lng: number;
  accuracy: number | null;
  /** Metres per second. Android reports -1 or null when unknown. */
  speed: number | null;
  ts: number;
}

export interface UploadDeps {
  /** The persisted family id (secure storage). Never an in-memory copy. */
  getFamilyId: () => Promise<string | null>;
  /** The persisted "this phone was started on sharing for this family" marker (the task guard). */
  getGuard: () => Promise<string | null>;
  /** The signed-in user. A cold background start may need to wait for Firebase Auth to restore it. */
  getUid: () => Promise<string | null>;
  permissions: () => Promise<PermissionState>;
  /** One read of this phone's member document from the server. */
  readMember: (familyId: string, uid: string) => Promise<MemberRead>;
  /** The membership-lost handler: stops tasks, clears local state, removes the token, signs out. */
  onLost: () => Promise<void>;
  battery: () => Promise<number | null>;
  report: (familyId: string, fix: LocationFix) => Promise<{ stored: boolean }>;
  /** Stops the background task and the foreground service. Safe to call twice. */
  stopTask: () => Promise<void>;
  /** Writes what is on or off for this child (monitoring/state). Best effort. */
  setLocationState: (state: CapabilityState) => Promise<void>;
}

export const errorCode = (e: unknown): string =>
  String((e as { code?: unknown } | null)?.code ?? '').replace(/^functions\//, '');

/**
 * Runs for each batch of positions the OS hands to the background task. Before every write:
 * the task guard and the persisted family id must exist and agree, a user must be signed in, the
 * OS permissions must still be granted, and a server read must show this phone is still a
 * member. Anything else stops the task cleanly. Only the newest position is sent, so nothing
 * queues up while the phone is offline.
 */
export async function handleLocationBatch(
  deps: UploadDeps,
  samples: readonly LocationSample[],
): Promise<BatchOutcome> {
  const stop = async (reason: SharingStop) => {
    await deps.stopTask().catch(() => undefined);
    // Tell the parents sharing is off. Needs a signed-in member, so only for a revoked permission.
    if (reason === 'permission_revoked') await deps.setLocationState('off').catch(() => undefined);
    return { kind: 'stopped', reason } as const;
  };

  const [familyId, guard] = await Promise.all([deps.getFamilyId(), deps.getGuard()]);
  if (!familyId) return stop('not_paired');
  if (guard !== familyId) return stop('not_started');
  const uid = await deps.getUid();
  if (!uid) return stop('signed_out');

  const perms = await deps.permissions();
  if (!perms.foreground || !perms.background || !perms.notifications) {
    return stop('permission_revoked');
  }

  const lost = await verifyMembership({
    readMember: () => deps.readMember(familyId, uid),
    onLost: deps.onLost,
  });
  if (lost) return { kind: 'stopped', reason: 'removed' };

  const newest = samples.reduce<LocationSample | undefined>(
    (best, s) => (!best || s.ts > best.ts ? s : best),
    undefined,
  );
  if (!newest) return { kind: 'empty' };

  const fix: LocationFix = {
    lat: newest.lat,
    lng: newest.lng,
    // Unknown accuracy is sent as the worst allowed value: the server then ignores it for places.
    accuracy: Math.min(LOCATION.maxAccuracyM, newest.accuracy ?? LOCATION.maxAccuracyM),
    speed: newest.speed != null && newest.speed >= 0 ? newest.speed : null,
    battery: await deps.battery().catch(() => null),
    ts: newest.ts,
  };
  try {
    const { stored } = await deps.report(familyId, fix);
    return { kind: 'sent', stored };
  } catch (error) {
    const code = errorCode(error);
    if (code === 'resource-exhausted') return { kind: 'rate_limited' };
    if (code === 'permission-denied') {
      // A denied write proves nothing alone (App Check, a rules deploy). Ask the server.
      const gone = await verifyMembership({
        readMember: () => deps.readMember(familyId, uid),
        onLost: deps.onLost,
      });
      return gone ? { kind: 'stopped', reason: 'removed' } : { kind: 'denied_still_member' };
    }
    return { kind: 'offline' };
  }
}

/** Registers the stop function the membership-lost handler runs for this task. */
export function registerLocationTask(stopTask: () => Promise<void>): () => void {
  return registerMonitoringTask(LOCATION_TASK_NAME, stopTask);
}

export type PermissionFlowStep =
  'not_paired' | 'disclosure' | 'notifications' | 'foreground' | 'background' | 'ready' | 'sharing';

export interface FlowInput {
  paired: boolean;
  disclosureAccepted: boolean;
  notifications: boolean;
  foreground: boolean;
  background: boolean;
  serviceRunning: boolean;
}

/** The next thing the child has to do. Order: notice, notifications, location, always-on location. */
export function nextStep(i: FlowInput): PermissionFlowStep {
  if (!i.paired) return 'not_paired';
  if (!i.disclosureAccepted) return 'disclosure';
  if (!i.notifications) return 'notifications';
  if (!i.foreground) return 'foreground';
  if (!i.background) return 'background';
  return i.serviceRunning ? 'sharing' : 'ready';
}

export interface SharingStatus {
  capability: CapabilityState;
  headline: string;
  detail: string;
}

/** What the child sees on the Location card. Honest about limits, with no pause control. */
export function describeSharing(
  i: FlowInput,
  lastSentAt: number | null,
  now: number,
): SharingStatus {
  const step = nextStep(i);
  const limits =
    'Sharing is best effort. It can stop if Android closes the app, the phone restarts or the battery saver is strict. Open Kinwren to start it again.';
  switch (step) {
    case 'not_paired':
      return {
        capability: 'off',
        headline: 'Not set up',
        detail: 'Ask a parent for a pairing code. Nothing is shared until this phone is paired.',
      };
    case 'disclosure':
      return {
        capability: 'off',
        headline: 'Location is off',
        detail: 'Read what is shared before you continue. Nothing is shared yet.',
      };
    case 'notifications':
      return {
        capability: 'off',
        headline: 'Needs notifications',
        detail:
          'Allow notifications so Android can show the notice that location is shared. Without it, sharing does not start.',
      };
    case 'foreground':
      return {
        capability: 'off',
        headline: 'Needs location permission',
        detail: 'Allow location for Kinwren. Nothing is shared until you do.',
      };
    case 'background':
      return {
        capability: 'off',
        headline: 'Needs "Allow all the time"',
        detail:
          'Choose "Allow all the time" in Android settings so sharing works when the app is closed. Until then nothing is shared.',
      };
    case 'ready':
      return {
        capability: 'off',
        headline: 'Ready to start',
        detail: `Tap Start sharing. ${limits}`,
      };
    case 'sharing': {
      const sent =
        lastSentAt == null
          ? 'Waiting for the first position.'
          : `Last sent ${Math.max(0, Math.floor((now - lastSentAt) / 60_000))} min ago.`;
      return {
        capability: 'on',
        headline: 'Sharing with your family',
        detail: `${sent} A parent can stop it by removing this phone from the family. ${limits}`,
      };
    }
  }
}

/** Same permission values give back the same object, so state set from them does not re-render. */
export function mergePermissions(prev: PermissionState, next: PermissionState): PermissionState {
  return prev.foreground === next.foreground &&
    prev.background === next.background &&
    prev.notifications === next.notifications
    ? prev
    : next;
}

/**
 * Allows one start attempt per time the app comes to the front. A start that throws (for example
 * Android refuses the foreground service) must not be retried in a loop.
 */
export function createStartGate() {
  let used = false;
  return {
    /** True once per foreground; false until reset(). */
    take(): boolean {
      if (used) return false;
      used = true;
      return true;
    },
    reset() {
      used = false;
    },
  };
}

/** Starts sharing. When the start throws, the task guard is cleared so nothing half-started stays. */
export async function tryStart(deps: {
  start: () => Promise<void>;
  clearGuard: () => Promise<void>;
}): Promise<'started' | 'failed'> {
  try {
    await deps.start();
    return 'started';
  } catch {
    await deps.clearGuard().catch(() => undefined);
    return 'failed';
  }
}
