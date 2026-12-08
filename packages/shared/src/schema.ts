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
  device: (uid: string, deviceId: string) => `users/${uid}/devices/${deviceId}`,
} as const;

/** Names of the callable Cloud Functions. Mirrored in functions/src/contract.ts (contract.test.ts). */
export const CALLABLES = {
  createFamily: 'createFamily',
  createPairingCode: 'createPairingCode',
  redeemPairingCode: 'redeemPairingCode',
  removeMember: 'removeMember',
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
  deleted: { alerts: number; pairingCodes: number; deviceTokens: number };
}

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
