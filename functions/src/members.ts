import type { Firestore } from 'firebase-admin/firestore';
import {
  ALERTS_COLLECTION,
  COLLECTIONS,
  MAX_ID_LENGTH,
  SIGNALS_COLLECTION,
  USER_FAMILIES_COLLECTION,
} from './contract';
import { FlowError } from './errors';
import { requireParent } from './pairing';

function requireId(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  if (value.includes('/')) throw new FlowError('invalid-argument', `${what} is invalid.`);
  return value;
}

export interface RemoveResult {
  /** False when the member document was already gone and this call only finished the cleanup. */
  removed: boolean;
  deleted: {
    alerts: number;
    signals: number;
    pairingCodes: number;
    deviceTokens: number;
    familyPointers: number;
  };
}

/**
 * A parent removes a member (a child, another parent, or themselves).
 * 1. In one transaction: the caller must be a parent, and the last parent cannot be removed.
 *    The member document goes first, so rules deny the member from that moment on.
 * 2. Then the data that belonged to the member is deleted: device tokens, the family recovery
 *    pointer (users/{uid}/families/{familyId}), everything under the
 *    member document (monitoring state, activity, location, signals), alerts about the member (place alerts and the child's SOS, pick-up and I'm OK alerts), and the
 *    member's unused pairing codes.
 * Cleanup is safe to repeat: if it failed half way, calling again finishes it. Device tokens are
 * only deleted by the call that removed the member document, so a parent cannot use a repeat call
 * to wipe tokens of someone who is not in the family.
 */
export async function removeMember(
  db: Firestore,
  callerUid: string,
  data: unknown,
): Promise<RemoveResult> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const memberUid = requireId(input.memberUid, 'Member');
  await requireParent(db, callerUid, familyId);

  const membersRef = db.collection(`families/${familyId}/members`);
  const memberRef = membersRef.doc(memberUid);

  const removed = await db.runTransaction(async (tx) => {
    const [member, parents] = await Promise.all([
      tx.get(memberRef),
      tx.get(membersRef.where('role', '==', 'parent')),
    ]);
    if (!member.exists) return false;
    if (member.get('role') === 'parent' && parents.size <= 1) {
      throw new FlowError(
        'failed-precondition',
        'This is the only parent in the family. Add another parent first.',
      );
    }
    tx.delete(memberRef);
    return true;
  });

  const deleted = { alerts: 0, signals: 0, pairingCodes: 0, deviceTokens: 0, familyPointers: 0 };

  if (removed) {
    deleted.deviceTokens = await deleteQuery(db, db.collection(`users/${memberUid}/devices`));
  }
  // The recovery pointer for this family only. Scoped by family id, so repeating the call (or
  // calling it for a non-member) can only delete a pointer that should no longer exist.
  const pointer = db.doc(`users/${memberUid}/${USER_FAMILIES_COLLECTION}/${familyId}`);
  if ((await pointer.get()).exists) {
    await pointer.delete();
    deleted.familyPointers = 1;
  }
  // Everything below the member document: monitoring/state, activity, location, signals.
  deleted.signals = (await memberRef.collection(SIGNALS_COLLECTION).count().get()).data().count;
  await db.recursiveDelete(memberRef);
  deleted.alerts = await deleteQuery(
    db,
    db.collection(`families/${familyId}/${ALERTS_COLLECTION}`).where('childUid', '==', memberUid),
  );
  deleted.pairingCodes = await deleteQuery(
    db,
    db
      .collection(COLLECTIONS.pairingCodes)
      .where('familyId', '==', familyId)
      .where('createdBy', '==', memberUid)
      .where('usedAt', '==', null),
  );
  return { removed, deleted };
}

async function deleteQuery(
  db: Firestore,
  query: FirebaseFirestore.Query | FirebaseFirestore.CollectionReference,
): Promise<number> {
  const snap = await query.get();
  if (snap.empty) return 0;
  const writer = db.bulkWriter();
  for (const doc of snap.docs) void writer.delete(doc.ref);
  await writer.close();
  return snap.size;
}
