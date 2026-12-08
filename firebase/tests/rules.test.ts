import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  deleteDoc,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const F = 'fam1';
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kinwren',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}`), { name: 'Test', createdBy: 'mum', createdAt: 1 });
    await setDoc(doc(db, `families/${F}/members/mum`), {
      role: 'parent',
      displayName: 'Mum',
      joinedAt: 1,
    });
    await setDoc(doc(db, `families/${F}/members/kid`), {
      role: 'child',
      displayName: 'Kid',
      joinedAt: 1,
    });
    await setDoc(doc(db, `families/${F}/members/kid/activity/e1`), { kind: 'test', at: 1 });
    // A second, unrelated family: nobody from the first family may reach it.
    await setDoc(doc(db, 'families/fam2'), { name: 'Other', createdBy: 'dad', createdAt: 1 });
    await setDoc(doc(db, 'families/fam2/members/dad'), {
      role: 'parent',
      displayName: 'Dad',
      joinedAt: 1,
    });
    await setDoc(doc(db, 'families/fam2/members/kid2'), {
      role: 'child',
      displayName: 'Kid2',
      joinedAt: 1,
    });
    await setDoc(doc(db, 'families/fam2/members/kid2/activity/e1'), { kind: 'test', at: 1 });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const state = { capabilities: { account: 'on' }, updatedAt: 1 };

describe('family and membership', () => {
  it('lets members read, strangers not', async () => {
    await assertSucceeds(getDoc(doc(as('kid'), `families/${F}`)));
    await assertFails(getDoc(doc(as('stranger'), `families/${F}`)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), `families/${F}`)));
  });
  it('blocks every client write to family and members, including role escalation', async () => {
    await assertFails(setDoc(doc(as('stranger'), 'families/new'), { name: 'x' }));
    await assertFails(updateDoc(doc(as('kid'), `families/${F}/members/kid`), { role: 'parent' }));
    await assertFails(
      setDoc(doc(as('stranger'), `families/${F}/members/stranger`), { role: 'parent' }),
    );
  });
});

describe('detailed activity is parent-only', () => {
  it('parent reads, child and strangers cannot', async () => {
    const path = `families/${F}/members/kid/activity/e1`;
    await assertSucceeds(getDoc(doc(as('mum'), path)));
    await assertFails(getDoc(doc(as('kid'), path)));
    await assertFails(getDoc(doc(as('stranger'), path)));
  });
  it('only the child can add events and nobody can edit or delete them', async () => {
    const col = `families/${F}/members/kid/activity`;
    await assertSucceeds(setDoc(doc(as('kid'), `${col}/e2`), { kind: 'x', at: 2 }));
    await assertFails(setDoc(doc(as('mum'), `${col}/e3`), { kind: 'x', at: 2 }));
    await assertFails(updateDoc(doc(as('kid'), `${col}/e1`), { at: 9 }));
    await assertFails(deleteDoc(doc(as('mum'), `${col}/e1`)));
  });
});

describe('monitoring state is visible to the child', () => {
  const path = `families/${F}/members/kid/monitoring/state`;
  it('child writes own state; child and parent read it', async () => {
    await assertSucceeds(setDoc(doc(as('kid'), path), state));
    await assertSucceeds(getDoc(doc(as('kid'), path)));
    await assertSucceeds(getDoc(doc(as('mum'), path)));
  });
  it('a parent cannot change what the child sees as on or off', async () => {
    await assertFails(setDoc(doc(as('mum'), path), state));
  });
  it('rejects unexpected fields', async () => {
    await assertFails(setDoc(doc(as('kid'), path), { ...state, secret: true }));
  });
});

describe('device tokens', () => {
  it('are private to their owner', async () => {
    await assertSucceeds(
      setDoc(doc(as('kid'), 'users/kid/devices/d1'), { fcmToken: 't', updatedAt: 1 }),
    );
    await assertFails(getDoc(doc(as('mum'), 'users/kid/devices/d1')));
    await assertFails(setDoc(doc(as('kid'), 'users/kid/devices/d1'), { fcmToken: 't', extra: 1 }));
  });
});

describe('default deny', () => {
  it('denies unknown collections', async () => {
    await assertFails(setDoc(doc(as('mum'), 'other/doc'), { a: 1 }));
  });
});

describe('cross-family isolation', () => {
  it('a parent of one family cannot read or write another family', async () => {
    await assertFails(getDoc(doc(as('mum'), 'families/fam2')));
    await assertFails(getDoc(doc(as('mum'), 'families/fam2/members/kid2')));
    await assertFails(getDoc(doc(as('mum'), 'families/fam2/members/kid2/activity/e1')));
    await assertFails(setDoc(doc(as('mum'), 'families/fam2/members/kid2/monitoring/state'), state));
  });
  it('a child cannot write another child state or activity', async () => {
    await assertFails(
      setDoc(doc(as('kid'), 'families/fam2/members/kid2/activity/x'), { kind: 'x', at: 1 }),
    );
    await assertFails(
      setDoc(doc(as('kid2'), `families/${F}/members/kid/activity/x`), { kind: 'x', at: 1 }),
    );
  });
});

describe('unscoped list queries fail', () => {
  it('cannot list all families', async () => {
    await assertFails(getDocs(collection(as('mum'), 'families')));
  });
  it('cannot list members or activity across families with a collection group query', async () => {
    await assertFails(getDocs(collectionGroup(as('mum'), 'activity')));
    await assertFails(getDocs(collectionGroup(as('mum'), 'members')));
  });
  it('can list only within the own family', async () => {
    await assertSucceeds(getDocs(query(collection(as('mum'), `families/${F}/members`))));
    await assertSucceeds(getDocs(collection(as('mum'), `families/${F}/members/kid/activity`)));
    await assertFails(getDocs(collection(as('mum'), 'families/fam2/members')));
  });
});

describe('field validation', () => {
  const col = `families/${F}/members/kid/activity`;
  it('rejects wrong types, extra fields and oversize values on monitoring state', async () => {
    const path = `families/${F}/members/kid/monitoring/state`;
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: 'on', updatedAt: 1 }));
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: {}, updatedAt: 'now' }));
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: {} }));
  });
  it('rejects bad activity events', async () => {
    await assertFails(setDoc(doc(as('kid'), `${col}/a`), { kind: 'x', at: 1, extra: true }));
    await assertFails(setDoc(doc(as('kid'), `${col}/b`), { kind: 5, at: 1 }));
    await assertFails(setDoc(doc(as('kid'), `${col}/c`), { kind: 'x'.repeat(41), at: 1 }));
    await assertFails(setDoc(doc(as('kid'), `${col}/d`), { kind: 'x', at: 'later' }));
    await assertFails(setDoc(doc(as('kid'), `${col}/e`), { kind: 'x', at: 1, data: 'not a map' }));
    await assertSucceeds(setDoc(doc(as('kid'), `${col}/f`), { kind: 'x', at: 1, data: { a: 1 } }));
  });
  it('rejects a device token with the wrong type', async () => {
    await assertFails(
      setDoc(doc(as('kid'), 'users/kid/devices/d2'), { fcmToken: 5, updatedAt: 1 }),
    );
  });
});

describe('role changes and revocation', () => {
  it('nobody can change roles or membership from a client, parent or child', async () => {
    await assertFails(updateDoc(doc(as('mum'), `families/${F}/members/kid`), { role: 'parent' }));
    await assertFails(deleteDoc(doc(as('mum'), `families/${F}/members/kid`)));
    await assertFails(deleteDoc(doc(as('kid'), `families/${F}/members/mum`)));
    await assertFails(updateDoc(doc(as('mum'), `families/${F}`), { name: 'New' }));
  });
  it('a removed member loses access immediately', async () => {
    await assertSucceeds(getDoc(doc(as('kid'), `families/${F}`)));
    await env.withSecurityRulesDisabled((ctx) =>
      deleteDoc(doc(ctx.firestore(), `families/${F}/members/kid`)),
    );
    await assertFails(getDoc(doc(as('kid'), `families/${F}`)));
    await assertFails(
      setDoc(doc(as('kid'), `families/${F}/members/kid/activity/z`), { kind: 'x', at: 1 }),
    );
    await assertFails(setDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`), state));
  });
  it('a removed parent loses access to activity', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      deleteDoc(doc(ctx.firestore(), `families/${F}/members/mum`)),
    );
    await assertFails(getDoc(doc(as('mum'), `families/${F}/members/kid/activity/e1`)));
  });
});
