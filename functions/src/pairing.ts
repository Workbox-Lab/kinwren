import { createHash, randomInt } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  COLLECTIONS,
  MAX_ID_LENGTH,
  PAIRING,
  RATE_LIMITS,
  ROLES,
  USER_FAMILIES_COLLECTION,
  type Role,
} from './contract';
import { FlowError } from './errors';
import { validateName, type Caller } from './family';
import { consume, refund } from './limits';

export function generateCode(): string {
  let code = '';
  for (let i = 0; i < PAIRING.codeLength; i++) {
    code += PAIRING.alphabet[randomInt(PAIRING.alphabet.length)];
  }
  return code;
}

/** XXXXX-XXXXX, for reading aloud and typing. */
export function formatCode(code: string): string {
  const half = PAIRING.codeLength / 2;
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** Accepts lower case, spaces and dashes. Throws when the result cannot be a code. */
export function normaliseCode(input: unknown): string {
  if (typeof input !== 'string') throw new FlowError('invalid-argument', 'Enter the pairing code.');
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  const ok =
    code.length === PAIRING.codeLength && [...code].every((c) => PAIRING.alphabet.includes(c));
  if (!ok) throw new FlowError('invalid-argument', 'That is not a pairing code.');
  return code;
}

/**
 * Only the hash is stored. shortcut: plain SHA-256 of a 50-bit code. A leaked hash is useless once the
 * code expires (15 minutes) or is used, and the lookup needs a deterministic id. Upgrade to an HMAC
 * with a Functions secret if codes ever live longer.
 */
export function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function requireId(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  if (value.includes('/')) throw new FlowError('invalid-argument', `${what} is invalid.`);
  return value;
}

export async function requireParent(db: Firestore, uid: string, familyId: string): Promise<void> {
  const snap = await db.doc(`families/${familyId}/members/${uid}`).get();
  if (!snap.exists || snap.get('role') !== 'parent') {
    throw new FlowError('permission-denied', 'Only a parent in this family can do this.');
  }
}

/** A parent creates a code for a new child (or a second parent). The role is stored with the code. */
export async function createPairingCode(db: Firestore, uid: string, data: unknown, now: number) {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const role = input.role;
  if (typeof role !== 'string' || !ROLES.includes(role as Role)) {
    throw new FlowError('invalid-argument', 'Role must be parent or child.');
  }
  await requireParent(db, uid, familyId);

  const limitKey = `create_uid_${uid}`;
  await consume(db, limitKey, RATE_LIMITS.createPerUidPerHour, RATE_LIMITS.hourMs, now);

  const expiresAt = now + PAIRING.ttlMs;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    try {
      await db
        .collection(COLLECTIONS.pairingCodes)
        .doc(hashCode(code))
        .create({
          familyId,
          role,
          createdBy: uid,
          createdAt: now,
          expiresAt,
          usedAt: null,
          usedBy: null,
          expireAt: Timestamp.fromMillis(now + PAIRING.retainMs),
        });
      return { code: formatCode(code), expiresAt };
    } catch (error) {
      if ((error as { code?: number }).code !== 6) throw error; // 6 = ALREADY_EXISTS: pick another code
    }
  }
  throw new FlowError('internal', 'Could not create a code. Try again.');
}

const NOT_VALID = 'This code is not valid or has expired.';

export type { Caller };

/**
 * Redeems a code in one transaction: the code is marked used and the member is created together,
 * so two phones cannot use the same code. The role comes from the code record. Nothing the client
 * sends can change it.
 */
export async function redeemPairingCode(db: Firestore, caller: Caller, data: unknown, now: number) {
  const input = (data ?? {}) as Record<string, unknown>;
  const uidKey = `redeem_uid_${caller.uid}`;
  // Reserve the attempt before doing anything else, atomically with the limit check. A success
  // gives it back below, so only failed attempts stay counted.
  await consume(db, uidKey, RATE_LIMITS.redeemFailuresPerUid, RATE_LIMITS.windowMs, now);

  let familyKey: string | undefined;
  let succeeded = false;
  let blockedByFamily = false;
  try {
    const displayName = parseName(input.displayName);
    const code = normaliseCode(input.code);
    const codeRef = db.collection(COLLECTIONS.pairingCodes).doc(hashCode(code));

    const pre = await codeRef.get();
    if (pre.exists) {
      const key = `redeem_family_${pre.get('familyId')}`;
      try {
        await consume(db, key, RATE_LIMITS.redeemFailuresPerFamily, RATE_LIMITS.windowMs, now);
        familyKey = key;
      } catch (error) {
        blockedByFamily = true; // a blocked attempt is not a failed guess by this uid
        throw error;
      }
    }

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(codeRef);
      if (!snap.exists || snap.get('usedAt') !== null || snap.get('expiresAt') <= now) {
        throw new FlowError('not-found', NOT_VALID);
      }
      const familyId = snap.get('familyId') as string;
      const role = snap.get('role') as Role;
      if (!ROLES.includes(role)) throw new FlowError('not-found', NOT_VALID);
      // A parent code needs an email-and-password account and a child code an anonymous one, so a
      // child phone can never turn a code into a parent membership, and no other sign-in provider
      // enabled in the console can either.
      if (caller.provider !== (role === 'child' ? 'anonymous' : 'password')) {
        throw new FlowError('permission-denied', 'This code cannot be used with this account.');
      }
      const familyRef = db.doc(`families/${familyId}`);
      const memberRef = familyRef.collection('members').doc(caller.uid);
      const [family, member] = await Promise.all([tx.get(familyRef), tx.get(memberRef)]);
      if (!family.exists) throw new FlowError('not-found', NOT_VALID);
      if (member.exists) throw new FlowError('already-exists', 'You are already in this family.');

      tx.update(codeRef, { usedAt: now, usedBy: caller.uid });
      tx.set(memberRef, { role, displayName, joinedAt: now });
      if (role === 'parent') {
        tx.set(db.doc(`users/${caller.uid}/${USER_FAMILIES_COLLECTION}/${familyId}`), {
          joinedAt: now,
        });
      }
      return { familyId, role };
    });
    succeeded = true;
    return result;
  } finally {
    if (succeeded || blockedByFamily) await refund(db, uidKey, RATE_LIMITS.windowMs, now);
    if (succeeded && familyKey) await refund(db, familyKey, RATE_LIMITS.windowMs, now);
  }
}

function parseName(value: unknown): string {
  try {
    return validateName(value);
  } catch (error) {
    throw new FlowError('invalid-argument', (error as Error).message);
  }
}
