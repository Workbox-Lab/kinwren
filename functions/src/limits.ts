import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { COLLECTIONS } from './contract';
import { FlowError } from './errors';

/** rateLimits/{key}. Counts failures (or creations) inside a fixed window. */
export interface LimiterDoc {
  count: number;
  windowStart: number;
}

export function currentCount(doc: LimiterDoc | undefined, now: number, windowMs: number): number {
  if (!doc || now - doc.windowStart >= windowMs) return 0;
  return doc.count;
}

export function isBlocked(
  doc: LimiterDoc | undefined,
  now: number,
  max: number,
  windowMs: number,
): boolean {
  return currentCount(doc, now, windowMs) >= max;
}

export function afterHit(doc: LimiterDoc | undefined, now: number, windowMs: number): LimiterDoc {
  const fresh = !doc || now - doc.windowStart >= windowMs;
  return { count: fresh ? 1 : doc.count + 1, windowStart: fresh ? now : doc.windowStart };
}

const ref = (db: Firestore, key: string) => db.collection(COLLECTIONS.rateLimits).doc(key);

export async function assertNotLimited(
  db: Firestore,
  key: string,
  max: number,
  windowMs: number,
  now: number,
): Promise<void> {
  const snap = await ref(db, key).get();
  if (isBlocked(snap.data() as LimiterDoc | undefined, now, max, windowMs)) {
    throw new FlowError(
      'resource-exhausted',
      'Too many attempts. Wait a few minutes and try again.',
    );
  }
}

export async function recordHit(
  db: Firestore,
  key: string,
  windowMs: number,
  now: number,
): Promise<void> {
  const r = ref(db, key);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(r);
    const next = afterHit(snap.data() as LimiterDoc | undefined, now, windowMs);
    // expireAt is picked up by the Firestore TTL policy in firestore.indexes.json.
    tx.set(r, { ...next, expireAt: Timestamp.fromMillis(now + windowMs * 2) });
  });
}
