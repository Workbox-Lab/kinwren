import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  ALERTS_COLLECTION,
  LOCATION,
  MAX_ID_LENGTH,
  SIGNAL,
  SIGNAL_KINDS,
  SIGNALS_COLLECTION,
  type SignalKind,
  type SignalStatus,
} from './contract';
import { FlowError } from './errors';
import { consume, refund } from './limits';
import { pushToParents, type MessagingLike } from './notify';
import { requireParent } from './pairing';

/** families/{f}/members/{child}/signals/{id}. The child and parents can read it. */
export interface SignalRecord {
  kind: SignalKind;
  status: SignalStatus;
  pressedAt: number;
  receivedAt: number;
  ackAt: number | null;
  safeAt: number | null;
  /** True when FCM accepted the push for at least one parent phone. */
  pushAttempted: boolean;
  /** The SOS or pick-up an "I'm safe" follows. */
  resolves: string | null;
  expireAt: Timestamp;
}

export interface SendSignalResult {
  signalId: string;
  status: SignalStatus;
  receivedAt: number;
  pushAttempted: boolean;
  duplicate: boolean;
}

const LIMITS: Record<SignalKind, number> = {
  sos: SIGNAL.sosPerWindow,
  pickup: SIGNAL.pickupPerWindow,
  ok: SIGNAL.okPerWindow,
};

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function requireId(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  if (value.includes('/')) throw new FlowError('invalid-argument', `${what} is invalid.`);
  return value;
}

/** The phone-made id: 16 to 64 letters, digits, _ or -. Also used as a Firestore document id. */
export function requireSignalId(value: unknown, what = 'Signal id'): string {
  if (
    typeof value !== 'string' ||
    value.length < SIGNAL.idMinLength ||
    value.length > SIGNAL.idMaxLength ||
    !ID_PATTERN.test(value)
  ) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  return value;
}

const alertIdOf = (childUid: string, signalId: string) => `sig_${childUid}_${signalId}`;

function existingResult(id: string, s: FirebaseFirestore.DocumentSnapshot): SendSignalResult {
  return {
    signalId: id,
    status: s.get('status') as SignalStatus,
    receivedAt: s.get('receivedAt') as number,
    pushAttempted: s.get('pushAttempted') === true,
    duplicate: true,
  };
}

/** "3 min ago", "just now", "2 h ago". Used in the notification text. */
export function agoText(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  return `${Math.floor(min / 60)} h ago`;
}

/** Lock-screen text. No coordinates, no place: only name, kind and how long ago. */
export function signalText(
  kind: Exclude<SignalKind, 'ok'>,
  childName: string,
  pressedAt: number,
  now: number,
): { title: string; body: string } {
  const ago = agoText(now - pressedAt);
  return kind === 'sos'
    ? {
        title: `SOS from ${childName}`,
        body: `Pressed ${ago}. Open Kinwren to see details. Kinwren is not an emergency service.`,
      }
    : {
        title: `${childName} needs a pick up`,
        body: `Sent ${ago}. Open Kinwren to answer.`,
      };
}

/**
 * A child phone sends SOS, I'm OK or Pick me up. In order:
 * 1. Shape checks (family, id, kind) and the caller must be a child member right now.
 * 2. A repeat of a known id returns the stored state. It consumes no attempt and sends nothing.
 * 3. The press time must be near server time, then one counted attempt per child and kind.
 * 4. One transaction recheck of membership, then the status document and the parent alert are
 *    created. For SOS the server reads the child's latest stored position itself and copies it
 *    into the parent alert. The phone cannot send coordinates here.
 * 5. SOS and pick-up are pushed to the parents. A failed push never fails the stored write.
 *    "I'm OK" is stored and shown to parents, not pushed.
 * An `ok` with `resolvesId` is the "I'm safe" follow-up: it marks that signal and its alert safe
 * and creates no alert of its own.
 */
export async function sendSignal(
  db: Firestore,
  messaging: MessagingLike,
  callerUid: string,
  data: unknown,
  now: number,
): Promise<SendSignalResult> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const id = requireSignalId(input.id);
  const kind = input.kind as SignalKind;
  if (!SIGNAL_KINDS.includes(kind)) throw new FlowError('invalid-argument', 'Unknown signal kind.');
  let resolvesId: string | null = null;
  if (input.resolvesId !== undefined && input.resolvesId !== null) {
    if (kind !== 'ok')
      throw new FlowError('invalid-argument', 'Only an I\u2019m OK can follow up.');
    resolvesId = requireSignalId(input.resolvesId, 'Followed signal id');
    if (resolvesId === id) throw new FlowError('invalid-argument', 'Signal id is invalid.');
  }

  const familyRef = db.doc(`families/${familyId}`);
  const memberRef = familyRef.collection('members').doc(callerUid);
  const signalRef = memberRef.collection(SIGNALS_COLLECTION).doc(id);

  const member = await memberRef.get();
  if (!member.exists || member.get('role') !== 'child') {
    throw new FlowError('permission-denied', 'Only a child in this family can send this.');
  }
  const before = await signalRef.get();
  if (before.exists) {
    // The same id with another kind is a client bug: say so instead of "success" for a record
    // that is not the one the caller meant, and create nothing.
    if (before.get('kind') !== kind) {
      throw new FlowError(
        'failed-precondition',
        'This signal id was already used for something else.',
      );
    }
    const existing = existingResult(id, before);
    // Retry of a stored SOS or pick-up that was never pushed (the first call died between the
    // commit and FCM, or no parent phone was registered yet): push it now, inside the push ttl.
    if (
      kind !== 'ok' &&
      before.get('status') === 'accepted' &&
      before.get('pushAttempted') !== true &&
      now - (before.get('receivedAt') as number) < SIGNAL.pushTtlMs
    ) {
      existing.pushAttempted = await pushSignal(db, messaging, {
        familyId,
        childUid: callerUid,
        childName: String(member.get('displayName')),
        kind,
        signalId: id,
        pressedAt: before.get('pressedAt') as number,
        now,
        signalRef,
      });
    }
    return existing;
  }

  const pressedAt = input.pressedAt;
  if (
    typeof pressedAt !== 'number' ||
    !Number.isFinite(pressedAt) ||
    pressedAt < now - LOCATION.maxAgeMs ||
    pressedAt > now + LOCATION.maxFutureMs
  ) {
    throw new FlowError('invalid-argument', 'The press time is not close to the server time.');
  }

  const limitKey = `sig:${familyId}:${callerUid}:${kind}`;
  await consume(db, limitKey, LIMITS[kind], SIGNAL.limitWindowMs, now);

  const retain = kind === 'ok' ? SIGNAL.checkInRetainMs : SIGNAL.sosRetainMs;
  const expireAt = Timestamp.fromMillis(now + retain);
  const alertRef = familyRef.collection(ALERTS_COLLECTION).doc(alertIdOf(callerUid, id));

  let outcome: { duplicate: true; snap: FirebaseFirestore.DocumentSnapshot } | { name: string };
  try {
    outcome = await db.runTransaction(async (tx) => {
      const [memberNow, again, latest, monitoring, target, targetAlert] = await Promise.all([
        tx.get(memberRef),
        tx.get(signalRef),
        kind === 'sos' ? tx.get(memberRef.collection('location').doc('latest')) : null,
        kind === 'sos' ? tx.get(memberRef.collection('monitoring').doc('state')) : null,
        resolvesId ? tx.get(memberRef.collection(SIGNALS_COLLECTION).doc(resolvesId)) : null,
        resolvesId
          ? tx.get(familyRef.collection(ALERTS_COLLECTION).doc(alertIdOf(callerUid, resolvesId)))
          : null,
      ]);
      // Removal can land between the first check and here.
      if (!memberNow.exists || memberNow.get('role') !== 'child') {
        throw new FlowError('permission-denied', 'Only a child in this family can send this.');
      }
      if (again.exists) return { duplicate: true as const, snap: again };

      const record: SignalRecord = {
        kind,
        status: 'accepted',
        pressedAt,
        receivedAt: now,
        ackAt: null,
        safeAt: null,
        pushAttempted: false,
        resolves: target?.exists ? resolvesId : null,
        expireAt,
      };
      tx.create(signalRef, record);

      if (resolvesId) {
        // "I'm safe": mark the followed signal and its parent alert. No alert of its own.
        if (target?.exists && target.get('kind') !== 'ok' && target.get('safeAt') == null) {
          const cancel = target.get('status') === 'accepted' ? { status: 'cancelled' } : {};
          tx.update(target.ref, { safeAt: now, ...cancel });
          if (targetAlert?.exists) tx.update(targetAlert.ref, { safeAt: now, ...cancel });
        }
      } else {
        const name = String(memberNow.get('displayName'));
        const alert: Record<string, unknown> = {
          type: kind,
          childUid: callerUid,
          childName: name,
          signalId: id,
          at: pressedAt,
          createdAt: now,
          status: 'accepted',
          ackAt: null,
          safeAt: null,
          locationState: null,
          sharing: null,
          fix: null,
          expireAt,
        };
        if (kind === 'sos') {
          const caps = monitoring?.get('capabilities') as Record<string, unknown> | undefined;
          const sharing = caps?.location;
          alert.sharing =
            sharing === 'on' || sharing === 'off' || sharing === 'not_available' ? sharing : null;
          if (latest?.exists) {
            const ts = latest.get('ts') as number;
            alert.locationState = 'fix';
            alert.fix = {
              lat: latest.get('lat'),
              lng: latest.get('lng'),
              accuracy: latest.get('accuracy'),
              ts,
              ageAtPressMs: Math.max(0, pressedAt - ts),
            };
          } else alert.locationState = 'none';
        }
        tx.create(alertRef, alert);
        return { name };
      }
      return { name: String(memberNow.get('displayName')) };
    });
  } catch (error) {
    await refund(db, limitKey, SIGNAL.limitWindowMs, now);
    throw error;
  }

  if ('duplicate' in outcome) {
    // A parallel copy of this id won the race: give this attempt back, return what is stored.
    await refund(db, limitKey, SIGNAL.limitWindowMs, now);
    return existingResult(id, outcome.snap);
  }

  const pushAttempted =
    kind !== 'ok' &&
    (await pushSignal(db, messaging, {
      familyId,
      childUid: callerUid,
      childName: outcome.name,
      kind,
      signalId: id,
      pressedAt,
      now,
      signalRef,
    }));
  return { signalId: id, status: 'accepted', receivedAt: now, pushAttempted, duplicate: false };
}

interface PushJob {
  familyId: string;
  childUid: string;
  childName: string;
  kind: Exclude<SignalKind, 'ok'>;
  signalId: string;
  pressedAt: number;
  now: number;
  signalRef: FirebaseFirestore.DocumentReference;
}

/**
 * Pushes one stored SOS or pick-up to the parents and records whether FCM accepted it for at least
 * one phone. Not "a parent saw it". The child learns only this boolean, never how many parent
 * phones exist. Never throws.
 * shortcut: if the push arrives but the flag update fails, a retry inside the push ttl pushes
 * again (one duplicate notification). Upgrade to a claim document if that ever matters.
 */
async function pushSignal(db: Firestore, messaging: MessagingLike, job: PushJob): Promise<boolean> {
  const result = await pushToParents(db, messaging, job.familyId, {
    ...signalText(job.kind, job.childName, job.pressedAt, job.now),
    data: {
      type: job.kind,
      familyId: job.familyId,
      alertId: alertIdOf(job.childUid, job.signalId),
      signalId: job.signalId,
      childUid: job.childUid,
      at: String(job.pressedAt),
    },
    channelId: SIGNAL.channelId,
    ttlMs: SIGNAL.pushTtlMs,
  });
  const attempted = result.sent > 0;
  if (attempted) await job.signalRef.update({ pushAttempted: true }).catch(console.error);
  return attempted;
}

export interface AckResult {
  status: SignalStatus;
  ackAt: number | null;
  changed: boolean;
}

/**
 * A parent says "I've seen this". The first acknowledgement wins; a repeat changes nothing and
 * returns the stored state. The child is told only that "a parent" did it: the parent's uid is
 * kept on the parent-only alert, never on the child-readable status document.
 */
export async function ackSignal(
  db: Firestore,
  callerUid: string,
  data: unknown,
  now: number,
): Promise<AckResult> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const childUid = requireId(input.childUid, 'Child');
  const signalId = requireSignalId(input.signalId);
  await requireParent(db, callerUid, familyId);

  const familyRef = db.doc(`families/${familyId}`);
  const parentRef = familyRef.collection('members').doc(callerUid);
  const signalRef = familyRef
    .collection('members')
    .doc(childUid)
    .collection(SIGNALS_COLLECTION)
    .doc(signalId);
  const alertRef = familyRef.collection(ALERTS_COLLECTION).doc(alertIdOf(childUid, signalId));

  return db.runTransaction(async (tx) => {
    const [parent, signal, alert] = await Promise.all([
      tx.get(parentRef),
      tx.get(signalRef),
      tx.get(alertRef),
    ]);
    if (!parent.exists || parent.get('role') !== 'parent') {
      throw new FlowError('permission-denied', 'Only a parent in this family can do this.');
    }
    if (!signal.exists) throw new FlowError('not-found', 'That alert does not exist.');
    if (signal.get('kind') === 'ok') {
      throw new FlowError('failed-precondition', 'Only SOS and pick-up alerts need an answer.');
    }
    if (signal.get('status') !== 'accepted') {
      return {
        status: signal.get('status') as SignalStatus,
        ackAt: (signal.get('ackAt') as number | null) ?? null,
        changed: false,
      };
    }
    tx.update(signalRef, { status: 'acknowledged', ackAt: now });
    if (alert.exists) {
      tx.update(alertRef, { status: 'acknowledged', ackAt: now, ackBy: callerUid });
    }
    return { status: 'acknowledged' as const, ackAt: now, changed: true };
  });
}
