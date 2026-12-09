// shortcut: these values mirror packages/shared/src/schema.ts and capabilities.ts because the
// functions package deploys on its own and cannot import the workspace package (DECISIONS.md #11,
// #13). packages/shared/src/contract.test.ts fails when the two copies differ. Upgrade by bundling
// shared into functions/lib when the copies become too large to keep by hand.

export const ROLES = ['parent', 'child'] as const;
export type Role = (typeof ROLES)[number];

export const MAX_NAME_LENGTH = 60;
export const MAX_ID_LENGTH = 128;

/** Callable names. The apps call these through packages/shared. */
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

/** Top-level collections that only Cloud Functions touch. Rules deny every client access. */
export const COLLECTIONS = {
  pairingCodes: 'pairingCodes',
  rateLimits: 'rateLimits',
} as const;

export const PAIRING = {
  /** No I, L, O, 0 or 1, so a child can type the code from a screen without guessing. */
  alphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  codeLength: 10,
  /** A code stops working this long after creation. */
  ttlMs: 15 * 60 * 1000,
  /** The used or expired code record is kept this much longer, then removed by the TTL policy. */
  retainMs: 24 * 60 * 60 * 1000,
} as const;

export const RATE_LIMITS = {
  windowMs: 15 * 60 * 1000,
  /** Failed redeem attempts allowed per signed-in uid per window. */
  redeemFailuresPerUid: 5,
  /** Failed redeem attempts allowed against one family per window. */
  redeemFailuresPerFamily: 15,
  /** Codes one parent may create per hour. */
  createPerUidPerHour: 10,
  hourMs: 60 * 60 * 1000,
  /** Families one signed-in parent account may create per hour. */
  createFamilyPerUidPerHour: 10,
} as const;

/**
 * users/{uid}/families/{familyId}: written by functions when a parent creates a family or redeems
 * a parent code, read by that user to find their family again after a reinstall (DECISIONS.md #22).
 */
export const USER_FAMILIES_COLLECTION = 'families';

/** Families' alert documents carry the child they are about, so removal can find them. */
export const ALERTS_COLLECTION = 'alerts';
export const PLACES_COLLECTION = 'places';

/** Mirrored in packages/shared/src/schema.ts (contract.test.ts). */
export const LOCATION = {
  /** A fix older than this is refused. Matches CLIENT_TIME_WINDOW in the rules. */
  maxAgeMs: 24 * 60 * 60 * 1000,
  /** A fix further in the future than this (clock drift) is refused. */
  maxFutureMs: 5 * 60 * 1000,
  maxAccuracyM: 5000,
  /** Fastest plausible speed in metres per second (about 430 km/h). Higher values are refused. */
  maxSpeedMps: 120,
} as const;

/** Per-child limit on location writes: at most `max` accepted calls per `windowMs`. */
export const LOCATION_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 } as const;

export const PLACE_KINDS = ['home', 'school', 'grandma', 'other'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export const PLACES = {
  maxPerFamily: 10,
  minRadiusM: 150,
  maxRadiusM: 2000,
  maxNameLength: 40,
} as const;

/** How a stream of fixes becomes arrive and leave alerts. */
export const TRANSITION = {
  /** Consecutive usable fixes on the other side before a change counts. */
  confirmFixes: 2,
  /** Fixes less accurate than this say nothing about a place. */
  maxFixAccuracyM: 100,
  /** To count as outside, a fix must be this far past the radius (or its accuracy, if larger). */
  exitMarginM: 50,
  /** A gap longer than this between usable fixes cancels a half-confirmed change. */
  maxGapMs: 30 * 60 * 1000,
  /** A transition confirmed by a fix older than this is still recorded, marked late. */
  lateAfterMs: 10 * 60 * 1000,
} as const;

/** Place alerts are deleted by the Firestore TTL policy (field expireAt). */
export const ALERT_RETAIN_MS = 30 * 24 * 60 * 60 * 1000;

/** Kinds of child signal. `ok` is stored and shown to parents but never pushed. */
export const SIGNAL_KINDS = ['sos', 'ok', 'pickup'] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

/** Status of one signal. `cancelled`: the child said "I'm safe" before any parent acknowledged. */
export const SIGNAL_STATUSES = ['accepted', 'acknowledged', 'cancelled'] as const;
export type SignalStatus = (typeof SIGNAL_STATUSES)[number];

/**
 * families/{f}/alerts/{id}.type. A document with no type is a place alert (written before Round 4).
 */
export const ALERT_TYPES = ['place', 'sos', 'pickup', 'ok'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

/** families/{f}/members/{childUid}/signals/{signalId}: status the child and parents can read. */
export const SIGNALS_COLLECTION = 'signals';

/** Mirrored in packages/shared/src/schema.ts (contract.test.ts). */
export const SIGNAL = {
  /** The phone makes up the id (idempotency key). Letters, digits, _ and - only. */
  idMinLength: 16,
  idMaxLength: 64,
  /** New signals of one kind per child per window. A repeat of a known id is not counted. */
  limitWindowMs: 60 * 60 * 1000,
  sosPerWindow: 5,
  pickupPerWindow: 5,
  okPerWindow: 20,
  /** Child app (4b): hold the SOS button this long to arm it, then a local cancel window. */
  holdMs: 2000,
  cancelWindowMs: 5000,
  /** An SOS or pick-up nobody has acknowledged after this long is shown as not acknowledged. */
  unacknowledgedAfterMs: 5 * 60 * 1000,
  /** Retention (Firestore TTL, field expireAt). SOS and pick-up follow ALERT_RETAIN_MS. */
  sosRetainMs: 30 * 24 * 60 * 60 * 1000,
  checkInRetainMs: 7 * 24 * 60 * 60 * 1000,
  /** FCM time to live. A late push for an old SOS is worse than none. The stored alert remains. */
  pushTtlMs: 60 * 60 * 1000,
  /** Android notification channel for SOS and pick-up. Importance is fixed once created: bump the version to change it. */
  channelId: 'sos_v1',
} as const;

/** Mirror of CapabilityId in packages/shared/src/capabilities.ts. */
export const CAPABILITY_IDS = [
  'account',
  'pushToken',
  'location',
  'sos',
  'checkIns',
  'screenTime',
  'appBlocking',
  'familyChat',
] as const;

export const CAPABILITY_STATES = ['not_available', 'off', 'on'] as const;
