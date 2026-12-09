// SOS, pick-up and I'm OK logic against the Firestore emulator (Admin SDK, no rules). Runs inside
// `npm run test:rules`. These call the functions index.ts wraps. They do NOT prove App Check, the
// callable wrapper, auth tokens or real FCM delivery (docs/TEST-PLAN-ANDROID.md, section 4a).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SIGNAL } from '../../functions/src/contract';
import { removeMember } from '../../functions/src/members';
import type { MessagingLike } from '../../functions/src/notify';
import { ackSignal, sendSignal } from '../../functions/src/signals';

const PROJECT = 'demo-kinwren';
let db: Firestore;

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Run through `npm run test:rules` so the Firestore emulator is running.');
  }
  initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  await db.doc('families/f1').set({ name: 'One', createdBy: 'mum', createdAt: 1 });
  await db.doc('families/f1/members/mum').set({ role: 'parent', displayName: 'Mum', joinedAt: 1 });
  await db.doc('families/f1/members/mum2').set({ role: 'parent', displayName: 'Dad', joinedAt: 1 });
  await db.doc('families/f1/members/kid').set({ role: 'child', displayName: 'Mia', joinedAt: 1 });
  await db.doc('families/f1/members/kid2').set({ role: 'child', displayName: 'Sam', joinedAt: 1 });
  await db.doc('families/f2').set({ name: 'Two', createdBy: 'dad', createdAt: 1 });
  await db.doc('families/f2/members/dad').set({ role: 'parent', displayName: 'Dad', joinedAt: 1 });
  await db.doc('families/f2/members/kid3').set({ role: 'child', displayName: 'Zed', joinedAt: 1 });
  await db.doc('users/mum/devices/d1').set({ fcmToken: 'tok-mum-1', updatedAt: 1 });
  await db.doc('users/mum2/devices/d2').set({ fcmToken: 'tok-mum2', updatedAt: 1 });
  await db.doc('users/kid/devices/k1').set({ fcmToken: 'tok-kid', updatedAt: 1 });
  await db.doc('users/dad/devices/x1').set({ fcmToken: 'tok-dad', updatedAt: 1 });
});

type Sent = Parameters<MessagingLike['sendEachForMulticast']>[0];
const fake = (fail: Record<string, string> = {}): MessagingLike & { sent: Sent[] } => ({
  sent: [],
  async sendEachForMulticast(m) {
    this.sent.push(m);
    return {
      responses: m.tokens.map((t) =>
        fail[t] ? { success: false, error: { code: fail[t] } } : { success: true },
      ),
    };
  },
});

const rejects = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toMatchObject({ name: 'FlowError', code });

let counter = 0;
const newId = () => `sig-${String(++counter).padStart(12, '0')}`;
const send = (
  m: MessagingLike,
  uid: string,
  extra: Record<string, unknown> = {},
  now = NOW,
  familyId = 'f1',
) =>
  sendSignal(
    db,
    m,
    uid,
    { familyId, id: newId(), kind: 'sos', pressedAt: now - MIN, ...extra },
    now,
  );
const signalOf = async (uid: string, id: string) =>
  (await db.doc(`families/f1/members/${uid}/signals/${id}`).get()).data();
const alertOf = async (uid: string, id: string) =>
  (await db.doc(`families/f1/alerts/sig_${uid}_${id}`).get()).data();
const alertCount = async () => (await db.collection('families/f1/alerts').get()).size;

const seedLocation = (ts = NOW - 10 * MIN) =>
  db
    .doc('families/f1/members/kid/location/latest')
    .set({ lat: 12.34567, lng: 76.54321, accuracy: 25, speed: 1, battery: 50, ts, receivedAt: ts });

describe('sendSignal: stored records', () => {
  it('SOS stores the status for the child and the alert for parents, with the position copied by the server', async () => {
    await seedLocation(NOW - 10 * MIN);
    await db
      .doc('families/f1/members/kid/monitoring/state')
      .set({ capabilities: { location: 'on' }, updatedAt: NOW });
    const m = fake();
    const id = newId();
    const r = await send(m, 'kid', { id, pressedAt: NOW - 3 * MIN });
    expect(r).toEqual({
      signalId: id,
      status: 'accepted',
      receivedAt: NOW,
      pushAttempted: true,
      duplicate: false,
    });
    const status = (await signalOf('kid', id))!;
    expect(status).toMatchObject({
      kind: 'sos',
      status: 'accepted',
      pressedAt: NOW - 3 * MIN,
      receivedAt: NOW,
      ackAt: null,
      safeAt: null,
      pushAttempted: true,
    });
    // The child-readable status has no coordinates and no parent identity.
    expect(JSON.stringify(status)).not.toMatch(/12\.34|76\.54|lat|lng|mum|ackBy/);
    expect((status.expireAt as { toMillis(): number }).toMillis()).toBe(NOW + SIGNAL.sosRetainMs);
    const alert = (await alertOf('kid', id))!;
    expect(alert).toMatchObject({
      type: 'sos',
      childUid: 'kid',
      childName: 'Mia',
      signalId: id,
      at: NOW - 3 * MIN,
      createdAt: NOW,
      status: 'accepted',
      locationState: 'fix',
      sharing: 'on',
      fix: { lat: 12.34567, lng: 76.54321, accuracy: 25, ts: NOW - 10 * MIN },
    });
    // Age of the fix at press time, not at display time.
    expect(alert.fix.ageAtPressMs).toBe(7 * MIN);
  });

  it('ignores coordinates sent by the phone', async () => {
    const id = newId();
    await send(fake(), 'kid', { id, lat: 1, lng: 2, fix: { lat: 1, lng: 2 }, location: 'x' });
    const alert = (await alertOf('kid', id))!;
    expect(alert.fix).toBeNull();
    expect(JSON.stringify(alert)).not.toMatch(/"lat":1|"lng":2/);
  });

  it('says so when there is no position, and records when sharing was off', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    expect(await alertOf('kid', id)).toMatchObject({
      locationState: 'none',
      fix: null,
      sharing: null,
    });
    await seedLocation(NOW - 2 * HOUR);
    await db
      .doc('families/f1/members/kid/monitoring/state')
      .set({ capabilities: { location: 'off' }, updatedAt: NOW });
    const id2 = newId();
    await send(fake(), 'kid', { id: id2 });
    const alert = (await alertOf('kid', id2))!;
    expect(alert).toMatchObject({ locationState: 'fix', sharing: 'off' });
    expect(alert.fix.ageAtPressMs).toBe(2 * HOUR - MIN);
  });

  it('a fix taken after the press has age zero', async () => {
    await seedLocation(NOW);
    const id = newId();
    await send(fake(), 'kid', { id, pressedAt: NOW - 5 * MIN });
    expect((await alertOf('kid', id))!.fix.ageAtPressMs).toBe(0);
  });

  it('pick-up is stored and pushed with no position; I\u2019m OK is stored, shown and not pushed', async () => {
    await seedLocation();
    const m = fake();
    const pickup = newId();
    const ok = newId();
    expect((await send(m, 'kid', { id: pickup, kind: 'pickup' })).pushAttempted).toBe(true);
    expect((await send(m, 'kid', { id: ok, kind: 'ok' })).pushAttempted).toBe(false);
    expect(m.sent).toHaveLength(1);
    expect(m.sent[0]!.data.type).toBe('pickup');
    expect(await alertOf('kid', pickup)).toMatchObject({
      type: 'pickup',
      locationState: null,
      fix: null,
    });
    expect(await alertOf('kid', ok)).toMatchObject({ type: 'ok', status: 'accepted' });
    const ttl = async (id: string) =>
      ((await alertOf('kid', id))!.expireAt as { toMillis(): number }).toMillis();
    expect(await ttl(pickup)).toBe(NOW + SIGNAL.sosRetainMs);
    expect(await ttl(ok)).toBe(NOW + SIGNAL.checkInRetainMs);
    expect(SIGNAL.checkInRetainMs).toBe(7 * 24 * HOUR);
    expect(SIGNAL.sosRetainMs).toBe(30 * 24 * HOUR);
  });
});

describe('sendSignal: push payload', () => {
  it('goes to the parents only, high priority, on the SOS channel, with a short ttl and no coordinates', async () => {
    await seedLocation();
    const m = fake();
    const id = newId();
    await send(m, 'kid', { id, pressedAt: NOW - 40 * MIN });
    const msg = m.sent[0]!;
    expect([...msg.tokens].sort()).toEqual(['tok-mum-1', 'tok-mum2']);
    expect(msg.android).toEqual({
      priority: 'high',
      ttl: SIGNAL.pushTtlMs,
      notification: { channelId: SIGNAL.channelId },
    });
    expect(msg.android.ttl).toBeLessThanOrEqual(HOUR);
    expect(msg.notification.title).toBe('SOS from Mia');
    expect(msg.notification.body).toContain('Pressed 40 min ago');
    const all = JSON.stringify(msg);
    expect(all).not.toMatch(/12\.34|76\.54|"lat"|"lng"/);
    expect(all).not.toMatch(/alerted|guarantee/i);
    expect(msg.data).toEqual({
      type: 'sos',
      familyId: 'f1',
      alertId: `sig_kid_${id}`,
      signalId: id,
      childUid: 'kid',
      at: String(NOW - 40 * MIN),
    });
  });
});

describe('sendSignal: push outcome never fails the stored write', () => {
  it('no parent phone registered: stored, pushAttempted false, nothing sent', async () => {
    for (const p of ['mum/devices/d1', 'mum2/devices/d2']) await db.doc(`users/${p}`).delete();
    const m = fake();
    const id = newId();
    const r = await send(m, 'kid', { id });
    expect(r).toMatchObject({ status: 'accepted', pushAttempted: false, duplicate: false });
    expect(m.sent).toHaveLength(0);
    expect(await alertOf('kid', id)).toBeDefined();
    expect((await signalOf('kid', id))!.pushAttempted).toBe(false);
  });
  it('every send fails: stored, pushAttempted false, dead tokens pruned and others kept', async () => {
    const m = fake({
      'tok-mum-1': 'messaging/registration-token-not-registered',
      'tok-mum2': 'messaging/internal-error',
    });
    const id = newId();
    const r = await send(m, 'kid', { id });
    expect(r.pushAttempted).toBe(false);
    expect((await signalOf('kid', id))!.status).toBe('accepted');
    expect((await db.doc('users/mum/devices/d1').get()).exists).toBe(false);
    expect((await db.doc('users/mum2/devices/d2').get()).exists).toBe(true);
  });
  it('some sends fail: stored, pushAttempted true', async () => {
    const m = fake({ 'tok-mum2': 'messaging/internal-error' });
    const id = newId();
    expect((await send(m, 'kid', { id })).pushAttempted).toBe(true);
    expect((await signalOf('kid', id))!.pushAttempted).toBe(true);
  });
  it('messaging throws: stored, no error to the child', async () => {
    const broken: MessagingLike = {
      sendEachForMulticast: () => Promise.reject(new Error('fcm down')),
    };
    const id = newId();
    const r = await send(broken, 'kid', { id });
    expect(r).toMatchObject({ status: 'accepted', pushAttempted: false });
    expect(await alertOf('kid', id)).toBeDefined();
  });
  it('reports only a boolean, never how many parent phones exist', async () => {
    const r = (await send(fake(), 'kid')) as unknown as Record<string, unknown>;
    expect(Object.keys(r).sort()).toEqual([
      'duplicate',
      'pushAttempted',
      'receivedAt',
      'signalId',
      'status',
    ]);
    expect(typeof r.pushAttempted).toBe('boolean');
  });
});

describe('sendSignal: who may send and what is accepted', () => {
  it('refuses a parent, a stranger, a child of another family and a missing family, and stores nothing', async () => {
    const m = fake();
    await rejects(send(m, 'mum'), 'permission-denied');
    await rejects(send(m, 'stranger'), 'permission-denied');
    await rejects(send(m, 'kid3'), 'permission-denied'); // child of f2, calling f1
    await rejects(send(m, 'kid', {}, NOW, 'nope'), 'permission-denied');
    await rejects(send(m, 'kid', {}, NOW, 'f1/members'), 'invalid-argument');
    expect(await alertCount()).toBe(0);
    expect(m.sent).toHaveLength(0);
    expect((await db.collection('rateLimits').get()).size).toBe(0);
  });
  it('a child cannot send into another family or as another child', async () => {
    await send(fake(), 'kid3', {}, NOW, 'f2');
    expect((await db.collection('families/f2/alerts').get()).size).toBe(1);
    expect(await alertCount()).toBe(0);
  });
  it('refuses a removed child on the very next call', async () => {
    await send(fake(), 'kid');
    await db.doc('families/f1/members/kid').delete();
    await rejects(send(fake(), 'kid'), 'permission-denied');
    expect(await alertCount()).toBe(1);
  });
  it('rejects a bad id, kind, time and an I\u2019m safe on the wrong kind', async () => {
    const m = fake();
    for (const id of [
      undefined,
      '',
      'short',
      'a/b-0123456789abcdef',
      'x'.repeat(65),
      'sp ace-0123456789abc',
      5,
    ]) {
      await rejects(send(m, 'kid', { id }), 'invalid-argument');
    }
    await rejects(send(m, 'kid', { kind: 'help' }), 'invalid-argument');
    await rejects(send(m, 'kid', { kind: undefined }), 'invalid-argument');
    await rejects(send(m, 'kid', { pressedAt: NOW - 24 * HOUR - 1 }), 'invalid-argument'); // stale
    await rejects(send(m, 'kid', { pressedAt: NOW + 5 * MIN + 1 }), 'invalid-argument'); // future
    await rejects(send(m, 'kid', { pressedAt: 'now' }), 'invalid-argument');
    await rejects(send(m, 'kid', { pressedAt: NaN }), 'invalid-argument');
    await rejects(send(m, 'kid', { pressedAt: undefined }), 'invalid-argument');
    await rejects(send(m, 'kid', { resolvesId: newId() }), 'invalid-argument'); // kind sos
    await rejects(send(m, 'kid', { kind: 'ok', resolvesId: 'bad' }), 'invalid-argument');
    expect(await alertCount()).toBe(0);
    expect((await db.collection('rateLimits').get()).size).toBe(0);
  });
  it('accepts the time bounds exactly', async () => {
    const m = fake();
    await send(m, 'kid', { pressedAt: NOW - 24 * HOUR });
    await send(m, 'kid', { pressedAt: NOW + 5 * MIN });
    expect(await alertCount()).toBe(2);
  });
  it('ignores unknown fields', async () => {
    const id = newId();
    await send(fake(), 'kid', { id, status: 'acknowledged', ackAt: 5, role: 'parent' });
    expect(await signalOf('kid', id)).toMatchObject({ status: 'accepted', ackAt: null });
  });
  it('rejects a missing body', async () => {
    await rejects(sendSignal(db, fake(), 'kid', undefined, NOW), 'invalid-argument');
  });
});

describe('sendSignal: idempotency comes before the rate limit', () => {
  it('a repeat of a known id returns the stored state, sends nothing and uses no attempt', async () => {
    const m = fake();
    const id = newId();
    const first = await send(m, 'kid', { id });
    for (let i = 0; i < 3; i++) {
      const again = await send(m, 'kid', { id });
      expect(again).toEqual({ ...first, duplicate: true });
    }
    expect(m.sent).toHaveLength(1);
    expect(await alertCount()).toBe(1);
    // Only one attempt was used: four more new SOS fit in the limit of five.
    for (let i = 0; i < SIGNAL.sosPerWindow - 1; i++) await send(m, 'kid');
    await rejects(send(m, 'kid'), 'resource-exhausted');
  });
  it('a repeat still returns the stored state when the limit is used up and when the press time is now stale', async () => {
    const m = fake();
    const id = newId();
    await send(m, 'kid', { id });
    for (let i = 0; i < SIGNAL.sosPerWindow - 1; i++) await send(m, 'kid');
    await rejects(send(m, 'kid'), 'resource-exhausted');
    const again = await send(m, 'kid', { id, pressedAt: NOW - 30 * HOUR });
    expect(again).toMatchObject({ signalId: id, status: 'accepted', duplicate: true });
  });
  it('reports the acknowledged state of a repeat after a parent answered', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    await ackSignal(db, 'mum', { familyId: 'f1', childUid: 'kid', signalId: id }, NOW + MIN);
    expect(await send(fake(), 'kid', { id })).toMatchObject({
      status: 'acknowledged',
      duplicate: true,
    });
  });
  it('five parallel copies of one id create one record and one push and use one attempt', async () => {
    const m = fake();
    const id = newId();
    const results = await Promise.all(Array.from({ length: 5 }, () => send(m, 'kid', { id })));
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(m.sent).toHaveLength(1);
    expect(await alertCount()).toBe(1);
    for (let i = 0; i < SIGNAL.sosPerWindow - 1; i++) await send(m, 'kid');
    await rejects(send(m, 'kid'), 'resource-exhausted');
  });
  it('a repeat from a different child with the same id is its own signal', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    const other = await send(fake(), 'kid2', { id });
    expect(other.duplicate).toBe(false);
    expect(await alertCount()).toBe(2);
  });
});

describe('sendSignal: rate limit boundary', () => {
  it('accepts exactly the limit of new SOS and refuses the next without storing it', async () => {
    const m = fake();
    for (let i = 0; i < SIGNAL.sosPerWindow; i++) await send(m, 'kid');
    const before = await alertCount();
    await rejects(send(m, 'kid'), 'resource-exhausted');
    expect(await alertCount()).toBe(before);
    expect(m.sent).toHaveLength(SIGNAL.sosPerWindow);
  });
  it('limits each kind on its own, and each child on its own', async () => {
    const m = fake();
    for (let i = 0; i < SIGNAL.sosPerWindow; i++) await send(m, 'kid');
    await send(m, 'kid', { kind: 'pickup' });
    await send(m, 'kid', { kind: 'ok' });
    await send(m, 'kid2');
    for (let i = 1; i < SIGNAL.pickupPerWindow; i++) await send(m, 'kid', { kind: 'pickup' });
    await rejects(send(m, 'kid', { kind: 'pickup' }), 'resource-exhausted');
    for (let i = 1; i < SIGNAL.okPerWindow; i++) await send(m, 'kid', { kind: 'ok' });
    await rejects(send(m, 'kid', { kind: 'ok' }), 'resource-exhausted');
  });
  it('starts a new window after the window length', async () => {
    const m = fake();
    for (let i = 0; i < SIGNAL.sosPerWindow; i++) await send(m, 'kid');
    await rejects(send(m, 'kid'), 'resource-exhausted');
    const later = NOW + SIGNAL.limitWindowMs;
    await send(m, 'kid', { pressedAt: later - MIN }, later);
  });
  it('a refused attempt (bad time) does not use an attempt', async () => {
    const m = fake();
    for (let i = 0; i < 10; i++)
      await rejects(send(m, 'kid', { pressedAt: 'x' }), 'invalid-argument');
    for (let i = 0; i < SIGNAL.sosPerWindow; i++) await send(m, 'kid');
  });
});

describe('sendSignal: I\u2019m safe follow-up', () => {
  it('marks an unanswered SOS and its alert safe and cancelled, and adds no alert of its own', async () => {
    const m = fake();
    const sos = newId();
    await send(m, 'kid', { id: sos });
    const safe = newId();
    const r = await send(m, 'kid', { id: safe, kind: 'ok', resolvesId: sos }, NOW + 2 * MIN);
    expect(r.pushAttempted).toBe(false);
    expect(m.sent).toHaveLength(1);
    expect(await signalOf('kid', sos)).toMatchObject({
      status: 'cancelled',
      safeAt: NOW + 2 * MIN,
    });
    expect(await alertOf('kid', sos)).toMatchObject({ status: 'cancelled', safeAt: NOW + 2 * MIN });
    expect(await signalOf('kid', safe)).toMatchObject({ kind: 'ok', resolves: sos });
    expect(await alertOf('kid', safe)).toBeUndefined();
    expect(await alertCount()).toBe(1);
  });
  it('keeps an acknowledged SOS acknowledged and records the safe time', async () => {
    const sos = newId();
    await send(fake(), 'kid', { id: sos });
    await ackSignal(db, 'mum', { familyId: 'f1', childUid: 'kid', signalId: sos }, NOW + MIN);
    await send(fake(), 'kid', { kind: 'ok', resolvesId: sos }, NOW + 3 * MIN);
    expect(await alertOf('kid', sos)).toMatchObject({
      status: 'acknowledged',
      ackAt: NOW + MIN,
      safeAt: NOW + 3 * MIN,
    });
  });
  it('an unknown id is ignored, and a child cannot resolve a sibling\u2019s SOS', async () => {
    const sos = newId();
    await send(fake(), 'kid2', { id: sos });
    const safe = newId();
    await send(fake(), 'kid', { id: safe, kind: 'ok', resolvesId: sos });
    expect(await signalOf('kid2', sos)).toMatchObject({ status: 'accepted', safeAt: null });
    expect((await signalOf('kid', safe))!.resolves).toBeNull();
  });
});

const ack = (uid: string, id: string, extra: Record<string, unknown> = {}, now = NOW + 4 * MIN) =>
  ackSignal(db, uid, { familyId: 'f1', childUid: 'kid', signalId: id, ...extra }, now);

describe('ackSignal', () => {
  it('a parent acknowledges: status, time and who (parent-only) are stored; the child sees only "acknowledged"', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    expect(await ack('mum', id)).toEqual({
      status: 'acknowledged',
      ackAt: NOW + 4 * MIN,
      changed: true,
    });
    const status = (await signalOf('kid', id))!;
    expect(status).toMatchObject({ status: 'acknowledged', ackAt: NOW + 4 * MIN });
    expect(JSON.stringify(status)).not.toMatch(/mum|ackBy/);
    expect(await alertOf('kid', id)).toMatchObject({
      status: 'acknowledged',
      ackAt: NOW + 4 * MIN,
      ackBy: 'mum',
    });
  });
  it('the first acknowledgement wins; a repeat or a second parent changes nothing', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    await ack('mum', id, {}, NOW + 4 * MIN);
    expect(await ack('mum2', id, {}, NOW + 9 * MIN)).toEqual({
      status: 'acknowledged',
      ackAt: NOW + 4 * MIN,
      changed: false,
    });
    expect(await alertOf('kid', id)).toMatchObject({ ackBy: 'mum', ackAt: NOW + 4 * MIN });
  });
  it('two parents at once: exactly one change', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    const [a, b] = await Promise.all([ack('mum', id), ack('mum2', id)]);
    expect([a.changed, b.changed].sort()).toEqual([false, true]);
  });
  it('acknowledging a signal the child marked safe returns it unchanged', async () => {
    const sos = newId();
    await send(fake(), 'kid', { id: sos });
    await send(fake(), 'kid', { kind: 'ok', resolvesId: sos });
    expect(await ack('mum', sos)).toMatchObject({ status: 'cancelled', changed: false });
  });
  it('refuses a child, a stranger, a parent of another family, a removed parent', async () => {
    const id = newId();
    await send(fake(), 'kid', { id });
    await rejects(ack('kid', id), 'permission-denied');
    await rejects(ack('kid2', id), 'permission-denied');
    await rejects(ack('stranger', id), 'permission-denied');
    await rejects(ack('dad', id), 'permission-denied'); // parent of f2
    await db.doc('families/f1/members/mum2').delete();
    await rejects(ack('mum2', id), 'permission-denied');
    expect(await signalOf('kid', id)).toMatchObject({ status: 'accepted', ackAt: null });
    expect(await alertOf('kid', id)).toMatchObject({ status: 'accepted' });
  });
  it('cannot reach another family\u2019s signal through its own family id', async () => {
    const id = newId();
    await send(fake(), 'kid3', { id }, NOW, 'f2');
    await rejects(
      ackSignal(db, 'mum', { familyId: 'f1', childUid: 'kid3', signalId: id }, NOW),
      'not-found',
    );
    await rejects(
      ackSignal(db, 'mum', { familyId: 'f2', childUid: 'kid3', signalId: id }, NOW),
      'permission-denied',
    );
    expect((await db.doc(`families/f2/members/kid3/signals/${id}`).get()).get('status')).toBe(
      'accepted',
    );
  });
  it('unknown signal, wrong child, an I\u2019m OK and bad ids', async () => {
    const sos = newId();
    const ok = newId();
    await send(fake(), 'kid', { id: sos });
    await send(fake(), 'kid', { id: ok, kind: 'ok' });
    await rejects(ack('mum', newId()), 'not-found');
    await rejects(ack('mum', sos, { childUid: 'kid2' }), 'not-found');
    await rejects(ack('mum', ok), 'failed-precondition');
    await rejects(ack('mum', 'short'), 'invalid-argument');
    await rejects(ack('mum', sos, { childUid: 'a/b' }), 'invalid-argument');
    await rejects(ack('mum', sos, { familyId: undefined }), 'invalid-argument');
  });
});

describe('removeMember cleans up signals and a child\u2019s SOS alerts', () => {
  it('deletes the removed child\u2019s status docs and alerts of every kind, and no one else\u2019s', async () => {
    const m = fake();
    await send(m, 'kid');
    await send(m, 'kid', { kind: 'pickup' });
    await send(m, 'kid', { kind: 'ok' });
    await send(m, 'kid2');
    await db.doc('families/f1/alerts/place-alert').set({ childUid: 'kid', kind: 'arrive' });
    const result = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'kid' });
    expect(result.removed).toBe(true);
    expect(result.deleted.signals).toBe(3);
    expect(result.deleted.alerts).toBe(4);
    expect((await db.collection('families/f1/members/kid/signals').get()).size).toBe(0);
    const left = (await db.collection('families/f1/alerts').get()).docs.map((d) =>
      d.get('childUid'),
    );
    expect(left).toEqual(['kid2']);
    expect((await db.collection('families/f1/members/kid2/signals').get()).size).toBe(1);
  });
});

describe('sendSignal: retry of a stored SOS or pick-up that was never pushed', () => {
  const noPhones = async () => {
    for (const p of ['mum/devices/d1', 'mum2/devices/d2']) await db.doc(`users/${p}`).delete();
  };
  const phone = () => db.doc('users/mum/devices/d1').set({ fcmToken: 'tok-mum-1', updatedAt: 1 });

  it('pushes on the retry once a parent phone exists, updates the flag, and adds no record or attempt', async () => {
    await noPhones();
    const id = newId();
    const first = await send(fake(), 'kid', { id });
    expect(first.pushAttempted).toBe(false);
    await phone();
    const m = fake();
    const retry = await send(m, 'kid', { id }, NOW + 2 * MIN, 'f1');
    expect(retry).toMatchObject({ duplicate: true, status: 'accepted', pushAttempted: true });
    expect(m.sent).toHaveLength(1);
    expect(m.sent[0]!.tokens).toEqual(['tok-mum-1']);
    expect(m.sent[0]!.data).toMatchObject({ type: 'sos', signalId: id, alertId: `sig_kid_${id}` });
    expect((await signalOf('kid', id))!.pushAttempted).toBe(true);
    expect(await alertCount()).toBe(1);
    // Once the flag is true a further retry sends nothing.
    const again = fake();
    expect((await send(again, 'kid', { id }, NOW + 3 * MIN)).pushAttempted).toBe(true);
    expect(again.sent).toHaveLength(0);
    // The retries used no attempt: four more new SOS still fit in the limit of five.
    for (let i = 0; i < SIGNAL.sosPerWindow - 1; i++) await send(fake(), 'kid', {}, NOW + 3 * MIN);
    await rejects(send(fake(), 'kid', {}, NOW + 3 * MIN), 'resource-exhausted');
  });

  it('finishes a push the first call never made (the sender threw), for pick-up too', async () => {
    const broken: MessagingLike = { sendEachForMulticast: () => Promise.reject(new Error('down')) };
    const sos = newId();
    const pick = newId();
    await send(broken, 'kid', { id: sos });
    await send(broken, 'kid', { id: pick, kind: 'pickup' });
    const m = fake();
    expect((await send(m, 'kid', { id: sos })).pushAttempted).toBe(true);
    expect((await send(m, 'kid', { id: pick, kind: 'pickup' })).pushAttempted).toBe(true);
    expect(m.sent.map((x) => x.data.type)).toEqual(['sos', 'pickup']);
    expect(m.sent[0]!.android).toMatchObject({
      priority: 'high',
      ttl: SIGNAL.pushTtlMs,
      notification: { channelId: SIGNAL.channelId },
    });
  });

  it('a retry whose push fails or has no phone stays false, and a later retry tries again', async () => {
    await noPhones();
    const id = newId();
    await send(fake(), 'kid', { id });
    const none = fake();
    expect((await send(none, 'kid', { id })).pushAttempted).toBe(false);
    expect(none.sent).toHaveLength(0); // zero tokens: nothing to send
    await phone();
    const failing = fake({ 'tok-mum-1': 'messaging/internal-error' });
    expect((await send(failing, 'kid', { id })).pushAttempted).toBe(false);
    expect(failing.sent).toHaveLength(1);
    expect((await signalOf('kid', id))!.pushAttempted).toBe(false);
    const ok = fake();
    expect((await send(ok, 'kid', { id })).pushAttempted).toBe(true);
  });

  it('does not push after the push ttl (the stored alert remains); one millisecond earlier it does', async () => {
    await noPhones();
    const id = newId();
    await send(fake(), 'kid', { id });
    await phone();
    const late = fake();
    const r = await send(late, 'kid', { id }, NOW + SIGNAL.pushTtlMs);
    expect(r).toMatchObject({ duplicate: true, pushAttempted: false });
    expect(late.sent).toHaveLength(0);
    expect(await alertOf('kid', id)).toBeDefined();
    const edge = fake();
    const r2 = await send(edge, 'kid', { id }, NOW + SIGNAL.pushTtlMs - 1);
    expect(r2.pushAttempted).toBe(true);
    expect(edge.sent).toHaveLength(1);
  });

  it('does not push for an acknowledged or cancelled signal, or an I\u2019m OK', async () => {
    await noPhones();
    const acked = newId();
    const safe = newId();
    const ok = newId();
    await send(fake(), 'kid', { id: acked });
    await send(fake(), 'kid', { id: safe });
    await send(fake(), 'kid', { id: ok, kind: 'ok' });
    await ackSignal(db, 'mum', { familyId: 'f1', childUid: 'kid', signalId: acked }, NOW + MIN);
    await send(fake(), 'kid', { kind: 'ok', resolvesId: safe }, NOW + MIN);
    await phone();
    const m = fake();
    expect(await send(m, 'kid', { id: acked }, NOW + 2 * MIN)).toMatchObject({
      status: 'acknowledged',
      pushAttempted: false,
    });
    expect(await send(m, 'kid', { id: safe }, NOW + 2 * MIN)).toMatchObject({
      status: 'cancelled',
      pushAttempted: false,
    });
    expect(await send(m, 'kid', { id: ok, kind: 'ok' }, NOW + 2 * MIN)).toMatchObject({
      pushAttempted: false,
    });
    expect(m.sent).toHaveLength(0);
  });

  it('a removed child cannot trigger a push by retrying', async () => {
    await noPhones();
    const id = newId();
    await send(fake(), 'kid', { id });
    await phone();
    await db.doc('families/f1/members/kid').delete();
    const m = fake();
    await rejects(send(m, 'kid', { id }), 'permission-denied');
    expect(m.sent).toHaveLength(0);
  });
});

describe('sendSignal: one id is one kind', () => {
  it('reusing an I\u2019m OK id for an SOS fails and creates no alert, record or attempt', async () => {
    const id = newId();
    await send(fake(), 'kid', { id, kind: 'ok' });
    const m = fake();
    await rejects(send(m, 'kid', { id, kind: 'sos' }), 'failed-precondition');
    await rejects(send(m, 'kid', { id, kind: 'pickup' }), 'failed-precondition');
    expect(m.sent).toHaveLength(0);
    expect((await signalOf('kid', id))!.kind).toBe('ok');
    expect(await alertOf('kid', id)).toBeDefined(); // the I'm OK alert only
    expect(await alertCount()).toBe(1);
    expect((await alertOf('kid', id))!.type).toBe('ok');
    expect((await db.doc(`rateLimits/sig:f1:kid:sos`).get()).exists).toBe(false);
  });
  it('the same id with the same kind is still an ordinary repeat', async () => {
    const id = newId();
    await send(fake(), 'kid', { id, kind: 'pickup' });
    expect(await send(fake(), 'kid', { id, kind: 'pickup' })).toMatchObject({ duplicate: true });
  });
});

describe('sendSignal: removal between the first check and the transaction', () => {
  /** A db whose Nth runTransaction is preceded by removing the child (consume is the first). */
  const removedBeforeSignalTransaction = (): Firestore => {
    let calls = 0;
    return new Proxy(db, {
      get(target, prop) {
        if (prop === 'runTransaction') {
          return async (...args: Parameters<Firestore['runTransaction']>) => {
            if (++calls === 2) await db.doc('families/f1/members/kid').delete();
            return target.runTransaction(...args);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };

  it('denies, leaves no signal or alert, sends nothing and refunds the attempt', async () => {
    const m = fake();
    const id = newId();
    await rejects(
      sendSignal(
        removedBeforeSignalTransaction(),
        m,
        'kid',
        { familyId: 'f1', id, kind: 'sos', pressedAt: NOW - MIN },
        NOW,
      ),
      'permission-denied',
    );
    expect(await signalOf('kid', id)).toBeUndefined();
    expect(await alertCount()).toBe(0);
    expect(m.sent).toHaveLength(0);
    const limiter = (await db.doc('rateLimits/sig:f1:kid:sos').get()).data();
    expect(limiter?.count).toBe(0); // consumed, then given back
  });
});
