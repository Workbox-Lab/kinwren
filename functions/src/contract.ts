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
} as const;

/** Families' alert documents carry the child they are about, so removal can find them. */
export const ALERTS_COLLECTION = 'alerts';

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
