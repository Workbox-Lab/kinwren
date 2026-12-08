import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { buildFamily } from './family';

initializeApp();

/** Creates a family and makes the caller its first parent. Clients cannot write these docs. */
export const createFamily = onCall({ enforceAppCheck: true }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');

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
