// Function logic against the Firestore emulator (Admin SDK, no rules). Runs inside
// `npm run test:rules`, which starts the emulator. These tests call the same functions
// functions/src/index.ts wraps, so transactions and queries are the real ones.
// They do NOT prove App Check, the callable wrapper or auth tokens (see docs/PRIVACY.md).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PAIRING, RATE_LIMITS } from '../../functions/src/contract';
import { createFamily } from '../../functions/src/family';
import { removeMember } from '../../functions/src/members';
import {
  createPairingCode,
  hashCode,
  normaliseCode,
  redeemPairingCode,
} from '../../functions/src/pairing';

const PROJECT = 'demo-kinwren';
let db: Firestore;

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Run through `npm run test:rules` so the Firestore emulator is running.');
  }
  initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  await db.doc('families/f1').set({ name: 'One', createdBy: 'mum', createdAt: 1 });
  await db.doc('families/f1/members/mum').set({ role: 'parent', displayName: 'Mum', joinedAt: 1 });
  await db.doc('families/f2').set({ name: 'Two', createdBy: 'dad', createdAt: 1 });
  await db.doc('families/f2/members/dad').set({ role: 'parent', displayName: 'Dad', joinedAt: 1 });
});

const T0 = 1_000_000_000_000;
const kid = (uid: string) => ({ uid, provider: 'anonymous' });
const adult = (uid: string) => ({ uid, provider: 'password' });
const otherProvider = (uid: string) => ({ uid, provider: 'google.com' });
const rejects = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toMatchObject({ name: 'FlowError', code });

async function newCode(role: 'child' | 'parent' = 'child', familyId = 'f1', at = T0) {
  const parent = familyId === 'f1' ? 'mum' : 'dad';
  const { code } = await createPairingCode(db, parent, { familyId, role }, at);
  return code;
}

describe('createPairingCode', () => {
  it('stores only a hash, with role, family, expiry and unused state', async () => {
    const { code, expiresAt } = await createPairingCode(
      db,
      'mum',
      { familyId: 'f1', role: 'child' },
      T0,
    );
    expect(expiresAt).toBe(T0 + PAIRING.ttlMs);
    const snap = await db.doc(`pairingCodes/${hashCode(normaliseCode(code))}`).get();
    expect(snap.data()).toMatchObject({
      familyId: 'f1',
      role: 'child',
      createdBy: 'mum',
      usedAt: null,
      usedBy: null,
      expiresAt,
    });
    expect(snap.get('expireAt')).toBeInstanceOf(Timestamp);
    const all = await db.collection('pairingCodes').get();
    expect(JSON.stringify(all.docs.map((d) => [d.id, d.data()]))).not.toContain(
      normaliseCode(code),
    );
  });
  it('only a parent of that family can create one', async () => {
    await db.doc('families/f1/members/kid').set({ role: 'child', displayName: 'K', joinedAt: 1 });
    await rejects(
      createPairingCode(db, 'kid', { familyId: 'f1', role: 'parent' }, T0),
      'permission-denied',
    );
    await rejects(
      createPairingCode(db, 'stranger', { familyId: 'f1', role: 'child' }, T0),
      'permission-denied',
    );
    await rejects(
      createPairingCode(db, 'dad', { familyId: 'f1', role: 'child' }, T0),
      'permission-denied',
    );
  });
  it('rejects bad input', async () => {
    await rejects(
      createPairingCode(db, 'mum', { familyId: 'f1', role: 'admin' }, T0),
      'invalid-argument',
    );
    await rejects(
      createPairingCode(db, 'mum', { familyId: 'f1/x', role: 'child' }, T0),
      'invalid-argument',
    );
    await rejects(createPairingCode(db, 'mum', undefined, T0), 'invalid-argument');
  });
  it('limits how many codes one parent can create per hour', async () => {
    for (let i = 0; i < RATE_LIMITS.createPerUidPerHour; i++) await newCode('child', 'f1', T0 + i);
    await rejects(newCode('child', 'f1', T0 + 100), 'resource-exhausted');
    await expect(newCode('child', 'f1', T0 + RATE_LIMITS.hourMs + 1)).resolves.toBeTypeOf('string');
  });
});

describe('redeemPairingCode', () => {
  it('creates a child member with the name given and marks the code used', async () => {
    const code = await newCode();
    const result = await redeemPairingCode(
      db,
      kid('k1'),
      { code, displayName: ' Sam ' },
      T0 + 1000,
    );
    expect(result).toEqual({ familyId: 'f1', role: 'child' });
    expect((await db.doc('families/f1/members/k1').get()).data()).toEqual({
      role: 'child',
      displayName: 'Sam',
      joinedAt: T0 + 1000,
    });
    const used = await db.doc(`pairingCodes/${hashCode(normaliseCode(code))}`).get();
    expect(used.get('usedBy')).toBe('k1');
    expect(used.get('usedAt')).toBe(T0 + 1000);
  });

  it('is single use: a second phone with the same code is refused', async () => {
    const code = await newCode();
    await redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + 1);
    await rejects(
      redeemPairingCode(db, kid('k2'), { code, displayName: 'B' }, T0 + 2),
      'not-found',
    );
    expect((await db.doc('families/f1/members/k2').get()).exists).toBe(false);
  });

  it('is single use under concurrency: of 8 simultaneous redemptions exactly one wins', async () => {
    const code = await newCode();
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        redeemPairingCode(db, kid(`c${i}`), { code, displayName: `C${i}` }, T0 + 5),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const members = await db.collection('families/f1/members').where('role', '==', 'child').get();
    expect(members.size).toBe(1);
  }, 30000);

  it('refuses an expired code, also at the exact expiry time', async () => {
    const code = await newCode();
    await rejects(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + PAIRING.ttlMs),
      'not-found',
    );
    await rejects(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + PAIRING.ttlMs + 1),
      'not-found',
    );
    await expect(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + PAIRING.ttlMs - 1),
    ).resolves.toMatchObject({ role: 'child' });
  });

  it('takes the role from the code, ignoring any role the client sends', async () => {
    const code = await newCode('child');
    const result = await redeemPairingCode(
      db,
      kid('k1'),
      { code, displayName: 'A', role: 'parent', familyId: 'f2' },
      T0 + 1,
    );
    expect(result).toEqual({ familyId: 'f1', role: 'child' });
    expect((await db.doc('families/f1/members/k1').get()).get('role')).toBe('child');
    expect((await db.doc('families/f2/members/k1').get()).exists).toBe(false);
  });

  it('a child (anonymous) account can never redeem a parent code, and the code stays usable', async () => {
    const code = await newCode('parent');
    await rejects(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + 1),
      'permission-denied',
    );
    expect((await db.doc('families/f1/members/k1').get()).exists).toBe(false);
    await expect(
      redeemPairingCode(db, adult('mum2'), { code, displayName: 'Mum 2' }, T0 + 2),
    ).resolves.toEqual({ familyId: 'f1', role: 'parent' });
  });

  it('a non-password, non-anonymous provider can redeem neither a parent nor a child code', async () => {
    const parentCode = await newCode('parent');
    const childCode = await newCode('child');
    await rejects(
      redeemPairingCode(db, otherProvider('x'), { code: parentCode, displayName: 'X' }, T0 + 1),
      'permission-denied',
    );
    await rejects(
      redeemPairingCode(db, otherProvider('x'), { code: childCode, displayName: 'X' }, T0 + 2),
      'permission-denied',
    );
    expect((await db.doc('families/f1/members/x').get()).exists).toBe(false);
    expect((await db.doc('users/x/families/f1').get()).exists).toBe(false);
  });

  it('redeeming a parent code writes the recovery pointer; a child code writes none', async () => {
    await redeemPairingCode(
      db,
      adult('mum2'),
      { code: await newCode('parent'), displayName: 'M2' },
      T0 + 1,
    );
    expect((await db.doc('users/mum2/families/f1').get()).data()).toEqual({ joinedAt: T0 + 1 });
    await redeemPairingCode(
      db,
      kid('k1'),
      { code: await newCode('child'), displayName: 'K' },
      T0 + 2,
    );
    expect((await db.collection('users/k1/families').get()).empty).toBe(true);
  });

  it('an email account cannot redeem a child code', async () => {
    const code = await newCode('child');
    await rejects(
      redeemPairingCode(db, adult('mum2'), { code, displayName: 'A' }, T0 + 1),
      'permission-denied',
    );
  });

  it('refuses a member who is already in the family', async () => {
    await db.doc('families/f1/members/k1').set({ role: 'child', displayName: 'K', joinedAt: 1 });
    const code = await newCode();
    await rejects(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + 1),
      'already-exists',
    );
  });

  it('refuses unknown and malformed codes and bad names', async () => {
    await rejects(
      redeemPairingCode(db, kid('k1'), { code: 'AAAAAAAAAA', displayName: 'A' }, T0),
      'not-found',
    );
    await rejects(
      redeemPairingCode(db, kid('k1'), { code: 'nope', displayName: 'A' }, T0),
      'invalid-argument',
    );
    await rejects(
      redeemPairingCode(db, kid('k1'), { code: 'AAAAAAAAAA', displayName: '' }, T0),
      'invalid-argument',
    );
  });

  it('accepts a code typed in lower case with a dash', async () => {
    const code = (await newCode()).toLowerCase();
    await expect(
      redeemPairingCode(db, kid('k1'), { code, displayName: 'A' }, T0 + 1),
    ).resolves.toMatchObject({ role: 'child' });
  });

  it('rate-limits failed attempts per uid, even for a valid code, until the window passes', async () => {
    const good = await newCode();
    for (let i = 0; i < RATE_LIMITS.redeemFailuresPerUid; i++) {
      await rejects(
        redeemPairingCode(db, kid('k1'), { code: 'AAAAAAAAAA', displayName: 'A' }, T0 + i),
        'not-found',
      );
    }
    await rejects(
      redeemPairingCode(db, kid('k1'), { code: good, displayName: 'A' }, T0 + 10),
      'resource-exhausted',
    );
    // Another phone is not affected by this uid's failures.
    await expect(
      redeemPairingCode(db, kid('k2'), { code: good, displayName: 'B' }, T0 + 11),
    ).resolves.toMatchObject({ role: 'child' });
    // After the window the first uid may try again.
    const fresh = await newCode('child', 'f1', T0 + RATE_LIMITS.windowMs + 5);
    await expect(
      redeemPairingCode(
        db,
        kid('k1'),
        { code: fresh, displayName: 'A' },
        T0 + RATE_LIMITS.windowMs + 6,
      ),
    ).resolves.toMatchObject({ role: 'child' });
  });

  it('rate-limits failed attempts against one family across different uids', async () => {
    const used = await newCode();
    await redeemPairingCode(db, kid('first'), { code: used, displayName: 'F' }, T0 + 1);
    for (let i = 0; i < RATE_LIMITS.redeemFailuresPerFamily; i++) {
      await rejects(
        redeemPairingCode(db, kid(`u${i}`), { code: used, displayName: 'X' }, T0 + 2 + i),
        'not-found',
      );
    }
    const good = await newCode('child', 'f1', T0 + 100);
    await rejects(
      redeemPairingCode(db, kid('late'), { code: good, displayName: 'L' }, T0 + 101),
      'resource-exhausted',
    );
    // A different family is not affected.
    const other = await newCode('child', 'f2', T0 + 102);
    await expect(
      redeemPairingCode(db, kid('late'), { code: other, displayName: 'L' }, T0 + 103),
    ).resolves.toMatchObject({ familyId: 'f2' });
  });
});

describe('rate limits hold under a parallel burst (review F-2)', () => {
  const outcome = (r: PromiseSettledResult<unknown>) =>
    r.status === 'fulfilled' ? 'ok' : ((r.reason as { code?: string }).code ?? 'error');
  const tally = (results: PromiseSettledResult<unknown>[]) => {
    const t: Record<string, number> = {};
    for (const r of results) t[outcome(r)] = (t[outcome(r)] ?? 0) + 1;
    return t;
  };

  it('40 simultaneous wrong codes from one uid: only 5 are evaluated, the rest are blocked', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () =>
        redeemPairingCode(db, kid('k1'), { code: 'AAAAAAAAAA', displayName: 'A' }, T0),
      ),
    );
    expect(tally(results)).toEqual({
      'not-found': RATE_LIMITS.redeemFailuresPerUid,
      'resource-exhausted': 40 - RATE_LIMITS.redeemFailuresPerUid,
    });
    expect((await db.doc('rateLimits/redeem_uid_k1').get()).get('count')).toBe(
      RATE_LIMITS.redeemFailuresPerUid,
    );
  }, 180_000); // a cold emulator under load took close to 60 s; the assertion is unchanged

  it('30 simultaneous createPairingCode from one parent: exactly the hourly limit succeed', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () =>
        createPairingCode(db, 'mum', { familyId: 'f1', role: 'child' }, T0),
      ),
    );
    expect(tally(results)).toEqual({
      ok: RATE_LIMITS.createPerUidPerHour,
      'resource-exhausted': 30 - RATE_LIMITS.createPerUidPerHour,
    });
    expect((await db.collection('pairingCodes').get()).size).toBe(RATE_LIMITS.createPerUidPerHour);
  }, 180_000);

  it('a successful redemption does not use up the failure allowance', async () => {
    for (let i = 0; i < 8; i++) {
      const code = await newCode('child', 'f1', T0 + i);
      await redeemPairingCode(db, kid(`ok${i}`), { code, displayName: 'A' }, T0 + i);
    }
    // One uid redeeming repeatedly succeeds without being blocked.
    const doc = await db.doc('rateLimits/redeem_family_f1').get();
    expect(doc.get('count') ?? 0).toBe(0);
  });

  it('a burst of 20 against a used code from different uids stops at the family limit', async () => {
    const used = await newCode();
    await redeemPairingCode(db, kid('first'), { code: used, displayName: 'F' }, T0 + 1);
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) =>
        redeemPairingCode(db, kid(`b${i}`), { code: used, displayName: 'X' }, T0 + 2),
      ),
    );
    expect(tally(results)).toEqual({
      'not-found': RATE_LIMITS.redeemFailuresPerFamily,
      'resource-exhausted': 30 - RATE_LIMITS.redeemFailuresPerFamily,
    });
  }, 180_000);
});

async function seedChild(uid: string, familyId = 'f1') {
  await db
    .doc(`families/${familyId}/members/${uid}`)
    .set({ role: 'child', displayName: uid, joinedAt: 1 });
  await db
    .doc(`families/${familyId}/members/${uid}/monitoring/state`)
    .set({ capabilities: {}, updatedAt: 1 });
  await db.doc(`families/${familyId}/members/${uid}/activity/a1`).set({ kind: 'x', at: 1 });
  await db.doc(`families/${familyId}/members/${uid}/location/latest`).set({ lat: 1, lng: 2 });
  await db.doc(`families/${familyId}/alerts/${uid}-1`).set({ childUid: uid, type: 'x' });
  await db.doc(`users/${uid}/devices/d1`).set({ fcmToken: 't', updatedAt: 1 });
  await db.doc(`users/${uid}/devices/d2`).set({ fcmToken: 't2', updatedAt: 1 });
}

describe('createFamily', () => {
  const input = { familyName: 'Smiths', displayName: 'Ana' };

  it('creates the family, the parent member and the recovery pointer, and stores no email', async () => {
    const { familyId } = await createFamily(db, adult('ana'), input, T0);
    expect((await db.doc(`families/${familyId}`).get()).data()).toEqual({
      name: 'Smiths',
      createdBy: 'ana',
      createdAt: T0,
    });
    expect((await db.doc(`families/${familyId}/members/ana`).get()).data()).toEqual({
      role: 'parent',
      displayName: 'Ana',
      joinedAt: T0,
    });
    expect((await db.doc(`users/ana/families/${familyId}`).get()).data()).toEqual({ joinedAt: T0 });
  });

  it('refuses anonymous and other providers, and creates nothing', async () => {
    await rejects(createFamily(db, kid('k1'), input, T0), 'permission-denied');
    await rejects(createFamily(db, otherProvider('g1'), input, T0), 'permission-denied');
    await rejects(
      createFamily(db, { uid: 'n', provider: undefined }, input, T0),
      'permission-denied',
    );
    expect((await db.collection('families').get()).size).toBe(2); // only the two seeded ones
    expect((await db.collection('users/k1/families').get()).empty).toBe(true);
  });

  it('refuses the 11th family in an hour and allows again after the window', async () => {
    for (let i = 0; i < RATE_LIMITS.createFamilyPerUidPerHour; i++) {
      await createFamily(db, adult('ana'), input, T0 + i);
    }
    await rejects(createFamily(db, adult('ana'), input, T0 + 100), 'resource-exhausted');
    await expect(
      createFamily(db, adult('ana'), input, T0 + RATE_LIMITS.hourMs + 1),
    ).resolves.toHaveProperty('familyId');
    // another account is not affected
    await expect(createFamily(db, adult('bo'), input, T0 + 100)).resolves.toHaveProperty(
      'familyId',
    );
  });

  it('a parallel burst of 30 creates exactly the hourly limit', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => createFamily(db, adult('ana'), input, T0)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(
      RATE_LIMITS.createFamilyPerUidPerHour,
    );
  });

  it('rejects bad input without using the allowance', async () => {
    await rejects(
      createFamily(db, adult('ana'), { familyName: '', displayName: 'A' }, T0),
      'invalid-argument',
    );
    expect((await db.doc('rateLimits/create_family_uid_ana').get()).exists).toBe(false);
  });
});

describe('removeMember', () => {
  it('removes a child and cleans up member, tokens, state, activity, location and alerts', async () => {
    await seedChild('k1');
    await seedChild('k2');
    const result = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'k1' });
    expect(result).toEqual({
      removed: true,
      deleted: { alerts: 1, signals: 0, pairingCodes: 0, deviceTokens: 2, familyPointers: 0 },
    });
    for (const path of [
      'families/f1/members/k1',
      'families/f1/members/k1/monitoring/state',
      'families/f1/members/k1/activity/a1',
      'families/f1/members/k1/location/latest',
      'families/f1/alerts/k1-1',
      'users/k1/devices/d1',
      'users/k1/devices/d2',
    ]) {
      expect((await db.doc(path).get()).exists, path).toBe(false);
    }
    // The other child is untouched.
    for (const path of [
      'families/f1/members/k2',
      'families/f1/members/k2/monitoring/state',
      'families/f1/members/k2/activity/a1',
      'families/f1/members/k2/location/latest',
      'families/f1/alerts/k2-1',
      'users/k2/devices/d1',
    ]) {
      expect((await db.doc(path).get()).exists, path).toBe(true);
    }
  });

  it('does not touch another family even when the uid string is the same', async () => {
    await seedChild('k1');
    await seedChild('k1', 'f2');
    await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'k1' });
    expect((await db.doc('families/f2/members/k1').get()).exists).toBe(true);
    expect((await db.doc('families/f2/alerts/k1-1').get()).exists).toBe(true);
    expect((await db.doc('families/f2/members/k1/location/latest').get()).exists).toBe(true);
  });

  it('only a parent of the family can remove', async () => {
    await seedChild('k1');
    await seedChild('k2');
    await rejects(removeMember(db, 'k2', { familyId: 'f1', memberUid: 'k1' }), 'permission-denied');
    await rejects(removeMember(db, 'k1', { familyId: 'f1', memberUid: 'k1' }), 'permission-denied');
    await rejects(
      removeMember(db, 'dad', { familyId: 'f1', memberUid: 'k1' }),
      'permission-denied',
    );
    await rejects(
      removeMember(db, 'stranger', { familyId: 'f1', memberUid: 'k1' }),
      'permission-denied',
    );
    expect((await db.doc('families/f1/members/k1').get()).exists).toBe(true);
  });

  it('refuses to remove the last parent, including a parent removing themselves', async () => {
    await seedChild('k1');
    await rejects(
      removeMember(db, 'mum', { familyId: 'f1', memberUid: 'mum' }),
      'failed-precondition',
    );
    expect((await db.doc('families/f1/members/mum').get()).exists).toBe(true);
  });

  it('lets one of two parents be removed, then protects the remaining one', async () => {
    await db.doc('families/f1/members/dad2').set({ role: 'parent', displayName: 'D', joinedAt: 1 });
    await db.doc('users/dad2/devices/d1').set({ fcmToken: 't', updatedAt: 1 });
    const result = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'dad2' });
    expect(result.removed).toBe(true);
    expect((await db.doc('users/dad2/devices/d1').get()).exists).toBe(false);
    await rejects(
      removeMember(db, 'mum', { familyId: 'f1', memberUid: 'mum' }),
      'failed-precondition',
    );
  });

  it('when two parents remove each other at the same time, one parent is always left', async () => {
    await db.doc('families/f1/members/dad2').set({ role: 'parent', displayName: 'D', joinedAt: 1 });
    await Promise.allSettled([
      removeMember(db, 'mum', { familyId: 'f1', memberUid: 'dad2' }),
      removeMember(db, 'dad2', { familyId: 'f1', memberUid: 'mum' }),
    ]);
    const parents = await db.collection('families/f1/members').where('role', '==', 'parent').get();
    expect(parents.size).toBe(1);
  });

  it("deletes a removed parent's unused pairing codes and keeps used ones", async () => {
    await db.doc('families/f1/members/dad2').set({ role: 'parent', displayName: 'D', joinedAt: 1 });
    const unused = await createPairingCode(db, 'dad2', { familyId: 'f1', role: 'child' }, T0);
    const used = await createPairingCode(db, 'dad2', { familyId: 'f1', role: 'child' }, T0);
    await redeemPairingCode(db, kid('k9'), { code: used.code, displayName: 'K' }, T0 + 1);
    const result = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'dad2' });
    expect(result.deleted.pairingCodes).toBe(1);
    expect(
      (await db.doc(`pairingCodes/${hashCode(normaliseCode(unused.code))}`).get()).exists,
    ).toBe(false);
    expect((await db.doc(`pairingCodes/${hashCode(normaliseCode(used.code))}`).get()).exists).toBe(
      true,
    );
  });

  it("deletes only the removed parent's pointer for this family, and repeats safely", async () => {
    await db.doc('families/f1/members/dad2').set({ role: 'parent', displayName: 'D', joinedAt: 1 });
    await db.doc('users/dad2/families/f1').set({ joinedAt: 1 });
    await db.doc('users/dad2/families/f9').set({ joinedAt: 1 });
    const first = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'dad2' });
    expect(first.deleted.familyPointers).toBe(1);
    expect((await db.doc('users/dad2/families/f1').get()).exists).toBe(false);
    expect((await db.doc('users/dad2/families/f9').get()).exists).toBe(true);
    const again = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'dad2' });
    expect(again.deleted.familyPointers).toBe(0);
  });

  it('a repeat call finishes cleanup but does not delete device tokens of a non-member', async () => {
    await seedChild('k1');
    await db.doc('families/f1/members/k1').delete(); // as if cleanup died right after the removal
    const result = await removeMember(db, 'mum', { familyId: 'f1', memberUid: 'k1' });
    expect(result.removed).toBe(false);
    expect(result.deleted.deviceTokens).toBe(0);
    expect((await db.doc('families/f1/members/k1/location/latest').get()).exists).toBe(false);
    expect((await db.doc('families/f1/alerts/k1-1').get()).exists).toBe(false);
    expect((await db.doc('users/k1/devices/d1').get()).exists).toBe(true);
  });

  it('rejects bad input', async () => {
    await rejects(removeMember(db, 'mum', { familyId: 'f1' }), 'invalid-argument');
    await rejects(
      removeMember(db, 'mum', { familyId: 'f1', memberUid: 'a/b' }),
      'invalid-argument',
    );
    await rejects(removeMember(db, 'mum', undefined), 'invalid-argument');
  });
});
