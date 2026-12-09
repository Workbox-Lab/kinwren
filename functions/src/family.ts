import type { Firestore } from 'firebase-admin/firestore';
import { MAX_NAME_LENGTH, RATE_LIMITS, USER_FAMILIES_COLLECTION } from './contract';
import { FlowError } from './errors';
import { consume } from './limits';

// Shapes mirror packages/shared/src/schema.ts (see contract.ts and DECISIONS.md #13).

export function validateName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Name must be text.');
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error('Name cannot be empty.');
  if (trimmed.length > MAX_NAME_LENGTH) throw new Error('Name is too long.');
  return trimmed;
}

export function buildFamily(uid: string, data: unknown, now: number) {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyName = validateName(input.familyName);
  const displayName = validateName(input.displayName);
  return {
    family: { name: familyName, createdBy: uid, createdAt: now },
    member: { role: 'parent' as const, displayName, joinedAt: now },
  };
}

/** Who is calling. `provider` is the Firebase sign-in provider: 'anonymous', 'password', ... */
export interface Caller {
  uid: string;
  provider: string | undefined;
}

/**
 * Creates a family for a parent account. Only an email-and-password account may do this: an
 * anonymous (child) account or any other provider enabled in the console is refused. At most
 * createFamilyPerUidPerHour per uid. The recovery pointer is written in the same batch.
 */
export async function createFamily(db: Firestore, caller: Caller, data: unknown, now: number) {
  if (caller.provider !== 'password') {
    throw new FlowError('permission-denied', 'Sign in with an email account to create a family.');
  }
  let docs;
  try {
    docs = buildFamily(caller.uid, data, now);
  } catch (error) {
    throw new FlowError('invalid-argument', (error as Error).message);
  }
  await consume(
    db,
    `create_family_uid_${caller.uid}`,
    RATE_LIMITS.createFamilyPerUidPerHour,
    RATE_LIMITS.hourMs,
    now,
  );
  const familyRef = db.collection('families').doc();
  const batch = db.batch();
  batch.set(familyRef, docs.family);
  batch.set(familyRef.collection('members').doc(caller.uid), docs.member);
  batch.set(db.doc(`users/${caller.uid}/${USER_FAMILIES_COLLECTION}/${familyRef.id}`), {
    joinedAt: now,
  });
  await batch.commit();
  return { familyId: familyRef.id };
}
