import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { FlowError } from './errors';
import { buildFamily } from './family';
import { removeMember as removeMemberLogic } from './members';
import {
  createPairingCode as createPairingCodeLogic,
  redeemPairingCode as redeemPairingCodeLogic,
} from './pairing';

initializeApp();

// Every callable requires App Check and caps how many instances can run (cost and abuse limit).
export const CALLABLE_OPTIONS = { enforceAppCheck: true, maxInstances: 10 } as const;

function uidOf(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

/** Turns a FlowError into the HttpsError the client sees. Anything else is logged and hidden. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FlowError) throw new HttpsError(error.code, error.message);
    if (error instanceof HttpsError) throw error;
    console.error(error);
    throw new HttpsError('internal', 'Something went wrong. Try again.');
  }
}

/** Creates a family and makes the caller its first parent. Clients cannot write these docs. */
export const createFamily = onCall(CALLABLE_OPTIONS, async (request) => {
  const uid = uidOf(request);

  let docs;
  try {
    docs = buildFamily(uid, request.data, Date.now());
  } catch (error) {
    throw new HttpsError('invalid-argument', (error as Error).message);
  }

  const db = getFirestore();
  const familyRef = db.collection('families').doc();
  const batch = db.batch();
  batch.set(familyRef, docs.family);
  batch.set(familyRef.collection('members').doc(uid), docs.member);
  await batch.commit();
  return { familyId: familyRef.id };
});

/** A parent creates a single-use pairing code. The role is stored with the code. */
export const createPairingCode = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => createPairingCodeLogic(getFirestore(), uidOf(request), request.data, Date.now())),
);

/** Redeems a pairing code. The member's role comes from the code, never from the request. */
export const redeemPairingCode = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() =>
    redeemPairingCodeLogic(
      getFirestore(),
      {
        uid: uidOf(request),
        anonymous: request.auth?.token.firebase?.sign_in_provider === 'anonymous',
      },
      request.data,
      Date.now(),
    ),
  ),
);

/** A parent removes a member and the data that belonged to them. */
export const removeMember = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => removeMemberLogic(getFirestore(), uidOf(request), request.data)),
);
