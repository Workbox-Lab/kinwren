import type { CapabilityId } from './capabilities';

/** Data model shared by both apps, the Cloud Functions contract and the security rules. */

export type Role = 'parent' | 'child';

export const ROLES: readonly Role[] = ['parent', 'child'];

export interface Family {
  name: string;
  createdBy: string;
  createdAt: number;
}

/** families/{familyId}/members/{uid}. Written only by Cloud Functions. */
export interface Member {
  role: Role;
  displayName: string;
  joinedAt: number;
}

/** families/{familyId}/members/{childUid}/monitoring/state. Written by the child device. */
export interface MonitoringState {
  /** Capability id -> state. Every key of CAPABILITIES must be present. */
  capabilities: Record<CapabilityId, CapabilityState>;
  updatedAt: number;
}

export type CapabilityState = 'not_available' | 'off' | 'on';

/** Firestore paths. Apps must use these instead of hand-written strings. */
export const paths = {
  family: (familyId: string) => `families/${familyId}`,
  members: (familyId: string) => `families/${familyId}/members`,
  member: (familyId: string, uid: string) => `families/${familyId}/members/${uid}`,
  monitoringState: (familyId: string, childUid: string) =>
    `families/${familyId}/members/${childUid}/monitoring/state`,
  activity: (familyId: string, childUid: string) =>
    `families/${familyId}/members/${childUid}/activity`,
  /** The single latest position of a child. Written only by the reportLocation function. */
  latestLocation: (familyId: string, childUid: string) =>
    `families/${familyId}/members/${childUid}/location/latest`,
  places: (familyId: string) => `families/${familyId}/places`,
  alerts: (familyId: string) => `families/${familyId}/alerts`,
  /** Status of the signals one child sent. The child and parents read; functions write. */
  signals: (familyId: string, childUid: string) =>
    `families/${familyId}/members/${childUid}/signals`,
  device: (uid: string, deviceId: string) => `users/${uid}/devices/${deviceId}`,
  /** Recovery pointers: one doc per family this parent account belongs to. Functions write them. */
  userFamilies: (uid: string) => `users/${uid}/families`,
} as const;

/** Names of the callable Cloud Functions. Mirrored in functions/src/contract.ts (contract.test.ts). */
export const CALLABLES = {
  createFamily: 'createFamily',
  createPairingCode: 'createPairingCode',
  redeemPairingCode: 'redeemPairingCode',
  removeMember: 'removeMember',
  reportLocation: 'reportLocation',
  savePlace: 'savePlace',
  deletePlace: 'deletePlace',
  sendSignal: 'sendSignal',
  ackSignal: 'ackSignal',
} as const;

/** Name of the callable Cloud Function that creates a family. */
export const CREATE_FAMILY_CALLABLE = CALLABLES.createFamily;

export interface CreateFamilyRequest {
  familyName: string;
  displayName: string;
}
export interface CreateFamilyResponse {
  familyId: string;
}

/** A parent creates a pairing code. The role is stored with the code and cannot be changed later. */
export interface CreatePairingCodeRequest {
  familyId: string;
  role: Role;
}
export interface CreatePairingCodeResponse {
  /** Shown to the parent once, as XXXXX-XXXXX. Only a hash is stored. */
  code: string;
  expiresAt: number;
}

/** The child types the code on their own phone. The role comes from the code, not from here. */
export interface RedeemPairingCodeRequest {
  code: string;
  displayName: string;
}
export interface RedeemPairingCodeResponse {
  familyId: string;
  role: Role;
}

export interface RemoveMemberRequest {
  familyId: string;
  memberUid: string;
}
export interface RemoveMemberResponse {
  removed: boolean;
  deleted: {
    alerts: number;
    signals: number;
    pairingCodes: number;
    deviceTokens: number;
    familyPointers: number;
  };
}

/** One position from a child phone. `speed` is metres per second, `battery` is percent. */
export interface LocationFix {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number | null;
  battery: number | null;
  /** Phone clock, milliseconds. The server refuses times far from its own clock. */
  ts: number;
}
export interface ReportLocationRequest {
  familyId: string;
  fix: LocationFix;
}
export interface ReportLocationResponse {
  /** False when the server already had a newer position. */
  stored: boolean;
}

/** families/{f}/members/{childUid}/location/latest. */
export interface LatestLocation extends LocationFix {
  receivedAt: number;
}

export type PlaceKind = 'home' | 'school' | 'grandma' | 'other';
/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const PLACE_KINDS: readonly PlaceKind[] = ['home', 'school', 'grandma', 'other'];

export const PLACE_KIND_LABELS: Record<PlaceKind, string> = {
  home: 'Home',
  school: 'School',
  grandma: "Grandma's",
  other: 'Other',
};

/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const PLACES = {
  maxPerFamily: 10,
  minRadiusM: 150,
  maxRadiusM: 2000,
  maxNameLength: 40,
} as const;

/** families/{f}/places/{id}. Every member can read; only parents change them (by function). */
export interface Place {
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  radiusM: number;
}
export interface SavePlaceRequest {
  familyId: string;
  /** Omit to add a place. */
  placeId?: string;
  place: Place;
}
export interface SavePlaceResponse {
  placeId: string;
}
export interface DeletePlaceRequest {
  familyId: string;
  placeId: string;
}

/** families/{f}/alerts/{id}. Parents read; written only by the reportLocation function. */
export interface PlaceAlertDoc {
  childUid: string;
  childName: string;
  placeId: string;
  placeName: string;
  placeKind: PlaceKind;
  kind: 'arrive' | 'leave';
  /** When the phone took the fix that confirmed the change. */
  at: number;
  createdAt: number;
  /** The phone reported this long after it happened. */
  late: boolean;
}

/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const SIGNAL_KINDS: readonly SignalKind[] = ['sos', 'ok', 'pickup'];
export type SignalKind = 'sos' | 'ok' | 'pickup';
export const SIGNAL_STATUSES: readonly SignalStatus[] = ['accepted', 'acknowledged', 'cancelled'];
export type SignalStatus = 'accepted' | 'acknowledged' | 'cancelled';
export const ALERT_TYPES: readonly AlertType[] = ['place', 'sos', 'pickup', 'ok'];
/** A families/{f}/alerts document with no `type` is a place alert. */
export type AlertType = 'place' | 'sos' | 'pickup' | 'ok';

/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const SIGNAL = {
  idMinLength: 16,
  idMaxLength: 64,
  limitWindowMs: 60 * 60 * 1000,
  sosPerWindow: 5,
  pickupPerWindow: 5,
  okPerWindow: 20,
  holdMs: 2000,
  cancelWindowMs: 5000,
  unacknowledgedAfterMs: 5 * 60 * 1000,
  sosRetainMs: 30 * 24 * 60 * 60 * 1000,
  checkInRetainMs: 7 * 24 * 60 * 60 * 1000,
  pushTtlMs: 60 * 60 * 1000,
  channelId: 'sos_v1',
} as const;

/** families/{f}/members/{childUid}/signals/{signalId}. No coordinates, no parent identity. */
export interface SignalDoc {
  kind: SignalKind;
  status: SignalStatus;
  /** Phone clock when the child pressed (checked against server time). */
  pressedAt: number;
  /** Server clock when the function stored it. */
  receivedAt: number;
  /** When "a parent" acknowledged, or null. */
  ackAt: number | null;
  /** When the child said "I'm safe" after sending, or null. */
  safeAt: number | null;
  /** True when FCM accepted the push for at least one parent phone. Not "a parent saw it". */
  pushAttempted: boolean;
}

export interface SendSignalRequest {
  familyId: string;
  /** Made up by the phone: the same id is the same signal, so a retry never sends twice. */
  id: string;
  kind: SignalKind;
  /** Phone clock, milliseconds, when the button was pressed. */
  pressedAt: number;
  /** Only with kind `ok`: the SOS or pick-up this "I'm safe" follows. */
  resolvesId?: string;
}
export interface SendSignalResponse {
  signalId: string;
  status: SignalStatus;
  receivedAt: number;
  pushAttempted: boolean;
  /** True when this id was already stored and nothing new was sent. */
  duplicate: boolean;
}
export interface AckSignalRequest {
  familyId: string;
  childUid: string;
  signalId: string;
}
export interface AckSignalResponse {
  status: SignalStatus;
  ackAt: number | null;
  /** False when it was already acknowledged (or cancelled): nothing changed. */
  changed: boolean;
}

/** families/{f}/alerts/{id} for an SOS, pick-up or "I'm OK". Parents read; functions write. */
export interface SignalAlertDoc {
  type: Exclude<AlertType, 'place'>;
  childUid: string;
  childName: string;
  signalId: string;
  /** Press time, so the feed sorts by `at` like place alerts. */
  at: number;
  createdAt: number;
  status: SignalStatus;
  ackAt: number | null;
  safeAt: number | null;
  /** SOS only. `none`: no stored position. */
  locationState: 'fix' | 'none' | null;
  /** What the phone said about location sharing when the SOS arrived. */
  sharing: CapabilityState | null;
  /** The stored position at that time, copied by the server. Age is at press time. */
  fix: { lat: number; lng: number; accuracy: number; ts: number; ageAtPressMs: number } | null;
  /** Which parent acknowledged. Parent-only: never copied to the child-readable SignalDoc. */
  ackBy?: string;
}

/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const LOCATION = {
  maxAgeMs: 24 * 60 * 60 * 1000,
  maxFutureMs: 5 * 60 * 1000,
  maxAccuracyM: 5000,
  maxSpeedMps: 120,
} as const;

/** Per-child limit enforced by the reportLocation function. Mirrored in functions/src/contract.ts. */
export const LOCATION_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 } as const;

/**
 * How the phone samples while sharing. Balanced accuracy: no continuous high-accuracy GPS.
 * Time only (distance 0): Android needs both the time and the distance to pass before it delivers
 * an update, so a distance filter would give a child who walks into a place and then stops no
 * second fix, and the server needs two in a row. Cost: one fix every 3 minutes even when the phone
 * is still (about 20 an hour), a little more battery than a distance filter.
 */
export const SAMPLING = {
  timeIntervalMs: 3 * 60 * 1000,
  distanceIntervalM: 0,
} as const;

/** When the parent app stops presenting a position as current. */
export const STALE = {
  /** Older than this: shown greyed out with its age. */
  staleAfterMs: 15 * 60 * 1000,
  /** Older than this: shown as "may be off". */
  maybeOffAfterMs: 60 * 60 * 1000,
} as const;

/** Mirrored in functions/src/contract.ts (contract.test.ts). */
export const PAIRING = {
  alphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  codeLength: 10,
  ttlMs: 15 * 60 * 1000,
} as const;

/** Child-written times must be this close to server time (firestore.rules nearServerTime). */
export const CLIENT_TIME_WINDOW = {
  maxAgeMs: 24 * 60 * 60 * 1000,
  maxFutureMs: 5 * 60 * 1000,
} as const;

/** Keys a child may put in activity `data` (firestore.rules validActivityData). */
export const ACTIVITY_DATA_KEYS = ['code', 'reason', 'count', 'detail'] as const;

export const CAPABILITY_STATES: readonly CapabilityState[] = ['not_available', 'off', 'on'];

export const MAX_NAME_LENGTH = 60;

export function validateName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Name must be text.');
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error('Name cannot be empty.');
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new Error(`Name must be at most ${MAX_NAME_LENGTH} characters.`);
  }
  return trimmed;
}
