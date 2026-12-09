// Location, places and place-alert logic against the Firestore emulator (Admin SDK, no rules).
// Runs inside `npm run test:rules`. These call the functions index.ts wraps. They do NOT prove
// App Check, the callable wrapper, auth tokens or real FCM delivery (see docs/PRIVACY.md).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LOCATION_LIMIT, PLACES, TRANSITION } from '../../functions/src/contract';
import { reportLocation } from '../../functions/src/location';
import { removeMember } from '../../functions/src/members';
import { notifyParents, type MessagingLike } from '../../functions/src/notify';
import { deletePlace, savePlace } from '../../functions/src/places';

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
const M = 111_195; // metres per degree of latitude
const home = { name: 'Home', kind: 'home', lat: 0, lng: 0, radiusM: 150 };

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  await db.doc('families/f1').set({ name: 'One', createdBy: 'mum', createdAt: 1 });
  await db.doc('families/f1/members/mum').set({ role: 'parent', displayName: 'Mum', joinedAt: 1 });
  await db.doc('families/f1/members/kid').set({ role: 'child', displayName: 'Mia', joinedAt: 1 });
  await db.doc('families/f1/members/kid2').set({ role: 'child', displayName: 'Sam', joinedAt: 1 });
  await db.doc('families/f2').set({ name: 'Two', createdBy: 'dad', createdAt: 1 });
  await db.doc('families/f2/members/dad').set({ role: 'parent', displayName: 'Dad', joinedAt: 1 });
  await db.doc('families/f2/members/kid3').set({ role: 'child', displayName: 'Zed', joinedAt: 1 });
});

const rejects = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toMatchObject({ name: 'FlowError', code });

/** A fix `north` metres from the origin, taken `min` minutes after NOW - 12 min. */
const fixAt = (north: number, min: number, extra: Record<string, unknown> = {}) => ({
  lat: north / M,
  lng: 0,
  accuracy: 20,
  speed: 1.5,
  battery: 71.4,
  ts: NOW - 12 * MIN + min * MIN,
  ...extra,
});
const report = (uid: string, fix: unknown, now = NOW, familyId = 'f1') =>
  reportLocation(db, uid, { familyId, fix }, now);
const alertsOf = async (familyId = 'f1') =>
  (await db.collection(`families/${familyId}/alerts`).get()).docs.map((d) => d.data());

describe('reportLocation: who may write', () => {
  it('stores the latest position with speed and battery for a child member', async () => {
    const r = await report('kid', fixAt(10, 0));
    expect(r.stored).toBe(true);
    const doc = (await db.doc('families/f1/members/kid/location/latest').get()).data()!;
    expect(doc).toMatchObject({ speed: 1.5, battery: 71, accuracy: 20, receivedAt: NOW });
  });
  it('refuses a parent, a stranger, a child of another family and a missing family', async () => {
    await rejects(report('mum', fixAt(10, 0)), 'permission-denied');
    await rejects(report('stranger', fixAt(10, 0)), 'permission-denied');
    await rejects(report('kid3', fixAt(10, 0)), 'permission-denied'); // member of f2, not f1
    await rejects(report('kid', fixAt(10, 0), NOW, 'nope'), 'permission-denied');
    await rejects(report('kid', fixAt(10, 0), NOW, 'f1/members'), 'invalid-argument');
    expect((await db.collection('families/f1/members/kid/location').get()).size).toBe(0);
  });
  it('a child cannot write into another family or for another child', async () => {
    await report('kid3', fixAt(10, 0), NOW, 'f2');
    expect((await db.doc('families/f2/members/kid3/location/latest').get()).exists).toBe(true);
    expect((await db.doc('families/f1/members/kid/location/latest').get()).exists).toBe(false);
    expect((await db.doc('families/f1/members/kid3/location/latest').get()).exists).toBe(false);
  });
  it('refuses a removed child on the very next call and writes nothing', async () => {
    await report('kid', fixAt(10, 0));
    await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'kid' });
    await rejects(report('kid', fixAt(10, 5)), 'permission-denied');
    expect((await db.doc('families/f1/members/kid/location/latest').get()).exists).toBe(false);
  });
});

describe('reportLocation: validation', () => {
  it.each([
    ['latitude', { lat: 91 }],
    ['longitude', { lng: -181 }],
    ['non-number', { lat: '1' }],
    ['NaN', { lng: NaN }],
    ['accuracy', { accuracy: 6000 }],
    ['negative accuracy', { accuracy: -1 }],
    ['speed', { speed: 500 }],
    ['negative speed', { speed: -1 }],
    ['battery', { battery: 101 }],
    ['too old', { ts: NOW - 25 * 60 * MIN }],
    ['in the future', { ts: NOW + 6 * MIN }],
    ['no time', { ts: undefined }],
  ])('rejects bad %s', async (_n, extra) => {
    await rejects(report('kid', fixAt(10, 0, extra)), 'invalid-argument');
    expect((await db.doc('families/f1/members/kid/location/latest').get()).exists).toBe(false);
  });
  it('accepts missing speed and battery as null and ignores extra fields', async () => {
    await report('kid', fixAt(10, 0, { speed: undefined, battery: null, note: 'x' }));
    const doc = (await db.doc('families/f1/members/kid/location/latest').get()).data()!;
    expect(doc.speed).toBeNull();
    expect(doc.battery).toBeNull();
    expect(doc).not.toHaveProperty('note');
  });
  it('rejects a missing fix', async () => {
    await rejects(reportLocation(db, 'kid', { familyId: 'f1' }, NOW), 'invalid-argument');
  });
});

describe('reportLocation: latest only, no history', () => {
  it('overwrites the single document and ignores an older or repeated fix', async () => {
    await report('kid', fixAt(10, 0));
    await report('kid', fixAt(20, 5));
    const old = await report('kid', fixAt(30, 2));
    const same = await report('kid', fixAt(40, 5));
    expect(old.stored).toBe(false);
    expect(same.stored).toBe(false);
    const col = await db.collection('families/f1/members/kid/location').get();
    expect(col.docs.map((d) => d.id)).toEqual(['latest']);
    expect(col.docs[0]!.get('lat')).toBeCloseTo(20 / M, 8);
  });
  it('keeps the position of each child separate', async () => {
    await report('kid', fixAt(10, 0));
    await report('kid2', fixAt(900, 0));
    const a = (await db.doc('families/f1/members/kid/location/latest').get()).get('lat');
    const b = (await db.doc('families/f1/members/kid2/location/latest').get()).get('lat');
    expect(a).not.toBe(b);
  });
});

describe('reportLocation: per-child write limit', () => {
  it('accepts exactly the limit and refuses the next one, without storing it', async () => {
    for (let i = 0; i < LOCATION_LIMIT.max; i++) await report('kid', fixAt(10, i / 4));
    await rejects(report('kid', fixAt(999, LOCATION_LIMIT.max / 4)), 'resource-exhausted');
    const doc = await db.doc('families/f1/members/kid/location/latest').get();
    expect(doc.get('lat')).toBeCloseTo(10 / M, 8);
  });
  it('is per child: a sibling is not blocked', async () => {
    for (let i = 0; i < LOCATION_LIMIT.max; i++) await report('kid', fixAt(10, i / 4));
    await expect(report('kid2', fixAt(10, 0))).resolves.toMatchObject({ stored: true });
  });
  it('starts a new window after windowMs', async () => {
    for (let i = 0; i < LOCATION_LIMIT.max; i++) await report('kid', fixAt(10, i / 4));
    const later = NOW + LOCATION_LIMIT.windowMs;
    await expect(report('kid', fixAt(10, 0, { ts: later - 1000 }), later)).resolves.toMatchObject({
      stored: true,
    });
  });
  it('holds under a parallel burst', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: LOCATION_LIMIT.max + 8 }, (_, i) => report('kid', fixAt(10, i / 4))),
    );
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const denied = results.filter(
      (r) =>
        r.status === 'rejected' && (r.reason as { code: string }).code === 'resource-exhausted',
    ).length;
    expect(ok).toBe(LOCATION_LIMIT.max);
    expect(denied).toBe(8);
  });
  it('does not create limiter records for callers who are not children of the family', async () => {
    await rejects(report('stranger', fixAt(10, 0)), 'permission-denied');
    await rejects(report('mum', fixAt(10, 0)), 'permission-denied');
    expect((await db.collection('rateLimits').get()).size).toBe(0);
  });
});

describe('place alerts from a stream of fixes', () => {
  beforeEach(async () => {
    await savePlace(db, 'mum', { familyId: 'f1', place: home }, NOW);
  });

  it('raises nothing on first run, then one arrive after two fixes inside', async () => {
    await report('kid', fixAt(900, 0));
    await report('kid', fixAt(900, 3));
    expect(await alertsOf()).toHaveLength(0);
    await report('kid', fixAt(10, 6));
    expect(await alertsOf()).toHaveLength(0);
    const r = await report('kid', fixAt(10, 9));
    const alerts = await alertsOf();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      childUid: 'kid',
      childName: 'Mia',
      placeName: 'Home',
      kind: 'arrive',
      late: false,
    });
    expect(r.alerts).toHaveLength(1);
  });

  it('a wobbling boundary creates no alerts', async () => {
    await report('kid', fixAt(10, 0));
    await report('kid', fixAt(10, 1));
    for (let i = 0; i < 8; i++) await report('kid', fixAt(i % 2 ? 900 : 10, 2 + i), NOW + i);
    expect(await alertsOf()).toHaveLength(0);
  });

  it('a repeated or replayed fix cannot create a second alert', async () => {
    for (const [n, m] of [
      [900, 0],
      [900, 3],
      [10, 6],
      [10, 9],
    ] as const) {
      await report('kid', fixAt(n, m));
    }
    const replay = await report('kid', fixAt(10, 9));
    expect(replay.stored).toBe(false);
    expect(replay.alerts).toEqual([]);
    expect(await alertsOf()).toHaveLength(1);
  });

  it('records leave after arrive, each once', async () => {
    for (const [n, m] of [
      [900, 0],
      [900, 1],
      [10, 2],
      [10, 3],
      [900, 4],
      [900, 5],
      [900, 6],
    ] as const) {
      await report('kid', fixAt(n, m));
    }
    expect((await alertsOf()).map((a) => a.kind).sort()).toEqual(['arrive', 'leave']);
  });

  it('marks an alert confirmed by an old fix as late, and keeps its real time', async () => {
    // The phone was offline: the server hears about these fixes 30 minutes after they were taken.
    const late = NOW + 30 * MIN;
    await report('kid', fixAt(900, 0), late);
    await report('kid', fixAt(900, 3), late);
    await report('kid', fixAt(10, 6), late);
    await report('kid', fixAt(10, 9), late);
    const [a] = await alertsOf();
    expect(a).toMatchObject({ late: true, at: NOW - 12 * MIN + 9 * MIN });
    expect(late - (a!.at as number)).toBeGreaterThan(TRANSITION.lateAfterMs);
  });

  it('removing a place stops its alerts; editing it starts over without an alert', async () => {
    await report('kid', fixAt(900, 0));
    await report('kid', fixAt(900, 3));
    const places = await db.collection('families/f1/places').get();
    const id = places.docs[0]!.id;
    await savePlace(
      db,
      'mum',
      { familyId: 'f1', placeId: id, place: { ...home, radiusM: 300 } },
      NOW,
    );
    await report('kid', fixAt(10, 6));
    await report('kid', fixAt(10, 9));
    expect(await alertsOf()).toHaveLength(0); // state was reset by the edit: first run again
    await deletePlace(db, 'mum', { familyId: 'f1', placeId: id });
    await report('kid', fixAt(900, 12));
    await report('kid', fixAt(900, 15));
    expect(await alertsOf()).toHaveLength(0);
    const tracking = (await db.doc('families/f1/members/kid/internal/places').get()).data();
    expect(tracking).toEqual({});
  });

  it('only alerts about the child that moved, in its own family', async () => {
    await savePlace(db, 'dad', { familyId: 'f2', place: home }, NOW);
    for (const [n, m] of [
      [900, 0],
      [900, 3],
      [10, 6],
      [10, 9],
    ] as const) {
      await report('kid3', fixAt(n, m), NOW, 'f2');
    }
    expect(await alertsOf('f1')).toHaveLength(0);
    expect(await alertsOf('f2')).toHaveLength(1);
  });
});

describe('savePlace and deletePlace', () => {
  it('lets a parent add, edit and delete; the child and others cannot', async () => {
    const { placeId } = await savePlace(db, 'mum', { familyId: 'f1', place: home }, NOW);
    await savePlace(db, 'mum', { familyId: 'f1', placeId, place: { ...home, name: 'Nan' } }, NOW);
    expect((await db.doc(`families/f1/places/${placeId}`).get()).get('name')).toBe('Nan');
    for (const uid of ['kid', 'stranger', 'dad']) {
      await rejects(savePlace(db, uid, { familyId: 'f1', place: home }, NOW), 'permission-denied');
      await rejects(deletePlace(db, uid, { familyId: 'f1', placeId }), 'permission-denied');
    }
    await expect(deletePlace(db, 'mum', { familyId: 'f1', placeId })).resolves.toEqual({
      deleted: true,
    });
    await expect(deletePlace(db, 'mum', { familyId: 'f1', placeId })).resolves.toEqual({
      deleted: false,
    });
  });
  it('cannot edit or delete a place of another family through its own family id', async () => {
    const { placeId } = await savePlace(db, 'dad', { familyId: 'f2', place: home }, NOW);
    await rejects(savePlace(db, 'mum', { familyId: 'f1', placeId, place: home }, NOW), 'not-found');
    await deletePlace(db, 'mum', { familyId: 'f1', placeId });
    expect((await db.doc(`families/f2/places/${placeId}`).get()).exists).toBe(true);
  });
  it('enforces the place limit', async () => {
    for (let i = 0; i < PLACES.maxPerFamily; i++) {
      await savePlace(db, 'mum', { familyId: 'f1', place: { ...home, name: `P${i}` } }, NOW);
    }
    await rejects(
      savePlace(db, 'mum', { familyId: 'f1', place: home }, NOW),
      'failed-precondition',
    );
    const first = (await db.collection('families/f1/places').get()).docs[0]!.id;
    await expect(
      savePlace(db, 'mum', { familyId: 'f1', placeId: first, place: home }, NOW),
    ).resolves.toBeTruthy();
  });
  it.each([
    ['empty name', { name: '  ' }],
    ['long name', { name: 'x'.repeat(PLACES.maxNameLength + 1) }],
    ['kind', { kind: 'castle' }],
    ['radius below the minimum', { radiusM: PLACES.minRadiusM - 1 }],
    ['radius above the maximum', { radiusM: PLACES.maxRadiusM + 1 }],
    ['latitude', { lat: 95 }],
    ['longitude', { lng: 200 }],
  ])('rejects %s', async (_n, extra) => {
    await rejects(
      savePlace(db, 'mum', { familyId: 'f1', place: { ...home, ...extra } }, NOW),
      'invalid-argument',
    );
    expect((await db.collection('families/f1/places').get()).size).toBe(0);
  });
  it('accepts the radius bounds exactly', async () => {
    await savePlace(
      db,
      'mum',
      { familyId: 'f1', place: { ...home, radiusM: PLACES.minRadiusM } },
      NOW,
    );
    await savePlace(
      db,
      'mum',
      { familyId: 'f1', place: { ...home, radiusM: PLACES.maxRadiusM } },
      NOW,
    );
  });
});

describe('member removal cleans up location data', () => {
  it('deletes the position, tracking state and alerts of the removed child only', async () => {
    await savePlace(db, 'mum', { familyId: 'f1', place: home }, NOW);
    for (const uid of ['kid', 'kid2']) {
      for (const [n, m] of [
        [900, 0],
        [900, 3],
        [10, 6],
        [10, 9],
      ] as const) {
        await report(uid, fixAt(n, m));
      }
    }
    expect(await alertsOf()).toHaveLength(2);
    await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'kid' });
    expect((await db.doc('families/f1/members/kid/location/latest').get()).exists).toBe(false);
    expect((await db.doc('families/f1/members/kid/internal/places').get()).exists).toBe(false);
    expect((await alertsOf()).map((a) => a.childUid)).toEqual(['kid2']);
    expect((await db.doc('families/f1/members/kid2/location/latest').get()).exists).toBe(true);
  });
});

describe('notifyParents', () => {
  const alert = {
    childUid: 'kid',
    childName: 'Mia',
    placeId: 'p',
    placeName: 'School',
    placeKind: 'school' as const,
    kind: 'arrive' as const,
    at: NOW,
    createdAt: NOW,
    late: false,
    expireAt: undefined as never,
  };
  async function seedTokens() {
    await db.doc('users/mum/devices/d1').set({ fcmToken: 'tok-mum-1', updatedAt: 1 });
    await db.doc('users/mum/devices/d2').set({ fcmToken: 'tok-mum-2', updatedAt: 1 });
    await db.doc('users/kid/devices/k1').set({ fcmToken: 'tok-kid', updatedAt: 1 });
    await db.doc('users/dad/devices/x1').set({ fcmToken: 'tok-dad', updatedAt: 1 });
  }
  const fake = (fail: Record<string, string> = {}): MessagingLike & { sent: string[][] } => ({
    sent: [],
    async sendEachForMulticast(m) {
      this.sent.push(m.tokens);
      return {
        responses: m.tokens.map((t) =>
          fail[t] ? { success: false, error: { code: fail[t] } } : { success: true },
        ),
      };
    },
  });

  it('sends to every parent token and to nobody else', async () => {
    await seedTokens();
    const m = fake();
    const r = await notifyParents(db, m, 'f1', 'a1', alert);
    expect(m.sent[0]!.sort()).toEqual(['tok-mum-1', 'tok-mum-2']);
    expect(r).toMatchObject({ tokens: 2, sent: 2, failed: 0, pruned: 0 });
  });
  it('deletes a token FCM says is dead and keeps one that failed for another reason', async () => {
    await seedTokens();
    const m = fake({
      'tok-mum-1': 'messaging/registration-token-not-registered',
      'tok-mum-2': 'messaging/internal-error',
    });
    const r = await notifyParents(db, m, 'f1', 'a1', alert);
    expect(r).toMatchObject({ sent: 0, failed: 2, pruned: 1 });
    expect((await db.doc('users/mum/devices/d1').get()).exists).toBe(false);
    expect((await db.doc('users/mum/devices/d2').get()).exists).toBe(true);
  });
  it('does nothing when no parent has a token', async () => {
    const m = fake();
    expect(await notifyParents(db, m, 'f1', 'a1', alert)).toMatchObject({ tokens: 0, sent: 0 });
    expect(m.sent).toHaveLength(0);
  });
  it('never throws when messaging fails', async () => {
    await seedTokens();
    const broken: MessagingLike = {
      sendEachForMulticast: () => Promise.reject(new Error('fcm down')),
    };
    await expect(notifyParents(db, broken, 'f1', 'a1', alert)).resolves.toMatchObject({ sent: 0 });
  });
});
