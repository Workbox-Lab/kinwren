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

/** Name of the callable Cloud Function that creates a family. */
export const CREATE_FAMILY_CALLABLE = 'createFamily';

export interface CreateFamilyRequest {
  familyName: string;
  displayName: string;
}
export interface CreateFamilyResponse {
  familyId: string;
}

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
