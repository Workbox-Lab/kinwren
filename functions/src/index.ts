import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { FlowError } from './errors';
import { createFamily as createFamilyLogic, type Caller } from './family';
import { reportLocation as reportLocationLogic } from './location';
import { removeMember as removeMemberLogic } from './members';
import { notifyParents } from './notify';
import {
  createPairingCode as createPairingCodeLogic,
  redeemPairingCode as redeemPairingCodeLogic,
} from './pairing';
import { deletePlace as deletePlaceLogic, savePlace as savePlaceLogic } from './places';
import { ackSignal as ackSignalLogic, sendSignal as sendSignalLogic } from './signals';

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

/** What the callable wrappers need to know about the caller. */
function callerOf(request: CallableRequest): Caller {
  return { uid: uidOf(request), provider: request.auth?.token.firebase?.sign_in_provider };
}

/**
 * Creates a family and makes the caller its first parent. Clients cannot write these docs.
 * Email-and-password accounts only, rate limited per uid (createFamily in family.ts).
 */
export const createFamily = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => createFamilyLogic(getFirestore(), callerOf(request), request.data, Date.now())),
);

/** A parent creates a single-use pairing code. The role is stored with the code. */
export const createPairingCode = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => createPairingCodeLogic(getFirestore(), uidOf(request), request.data, Date.now())),
);

/** Redeems a pairing code. The member's role comes from the code, never from the request. */
export const redeemPairingCode = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => redeemPairingCodeLogic(getFirestore(), callerOf(request), request.data, Date.now())),
);

/** A parent removes a member and the data that belonged to them. */
export const removeMember = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => removeMemberLogic(getFirestore(), uidOf(request), request.data)),
);

/**
 * A child phone reports its position. Membership, the per-child write limit, the single latest
 * position and arrive/leave detection all happen in reportLocation. Notifications go out after
 * the data is stored, and a failure to notify never fails the report.
 */
export const reportLocation = onCall(CALLABLE_OPTIONS, (request) =>
  guard(async () => {
    const db = getFirestore();
    const result = await reportLocationLogic(db, uidOf(request), request.data, Date.now());
    const familyId = (request.data as { familyId: string }).familyId;
    for (const { id, alert } of result.alerts) {
      await notifyParents(db, getMessaging(), familyId, id, alert);
    }
    // The phone gets no alert details back: it only learns whether the fix was stored.
    return { stored: result.stored };
  }),
);

/** A parent adds or edits a place. */
export const savePlace = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => savePlaceLogic(getFirestore(), uidOf(request), request.data, Date.now())),
);

/** A parent deletes a place. */
export const deletePlace = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => deletePlaceLogic(getFirestore(), uidOf(request), request.data)),
);

/**
 * A child phone sends SOS, I'm OK or Pick me up. Idempotent by the phone-made id, rate limited
 * per child and kind, stored before it is pushed. The reply says only whether FCM accepted a
 * push for a parent phone, never how many phones there are.
 */
export const sendSignal = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() =>
    sendSignalLogic(getFirestore(), getMessaging(), uidOf(request), request.data, Date.now()),
  ),
);

/** A parent acknowledges an SOS or pick-up. The first acknowledgement wins. */
export const ackSignal = onCall(CALLABLE_OPTIONS, (request) =>
  guard(() => ackSignalLogic(getFirestore(), uidOf(request), request.data, Date.now())),
);
