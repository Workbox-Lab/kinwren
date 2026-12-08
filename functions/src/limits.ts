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

export function afterRefund(
  doc: LimiterDoc | undefined,
  now: number,
  windowMs: number,
): LimiterDoc | undefined {
  if (!doc || now - doc.windowStart >= windowMs || doc.count <= 0) return doc;
  return { ...doc, count: doc.count - 1 };
}

const ref = (db: Firestore, key: string) => db.collection(COLLECTIONS.rateLimits).doc(key);

// Many callers can hit one counter at once. Admin SDK transactions retry on contention; this
// raises the retry count above the default 5 so a burst is serialised instead of failing.
const TX = { maxAttempts: 30 } as const;

/**
 * Reserves one attempt: checks the limit and counts the attempt in ONE transaction, so a parallel
 * burst cannot all pass the check. Throws resource-exhausted (without counting) when the limit is
 * already reached. A caller whose attempt succeeds gives the attempt back with refund().
 */
export async function consume(
  db: Firestore,
  key: string,
  max: number,
  windowMs: number,
  now: number,
): Promise<void> {
  const r = ref(db, key);
  await db.runTransaction(async (tx) => {
    const doc = (await tx.get(r)).data() as LimiterDoc | undefined;
    if (isBlocked(doc, now, max, windowMs)) {
      throw new FlowError(
        'resource-exhausted',
        'Too many attempts. Wait a few minutes and try again.',
      );
    }
    // expireAt is picked up by the Firestore TTL policy in firestore.indexes.json.
    tx.set(r, {
      ...afterHit(doc, now, windowMs),
      expireAt: Timestamp.fromMillis(now + windowMs * 2),
    });
  }, TX);
}

/** Gives back an attempt reserved with consume() (same window only). Best effort. */
export async function refund(db: Firestore, key: string, windowMs: number, now: number) {
  const r = ref(db, key);
  await db
    .runTransaction(async (tx) => {
      const doc = (await tx.get(r)).data() as LimiterDoc | undefined;
      const next = afterRefund(doc, now, windowMs);
      if (next && next !== doc) tx.update(r, { count: next.count });
    }, TX)
    .catch(console.error);
}
