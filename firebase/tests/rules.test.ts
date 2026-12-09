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
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CAPABILITIES } from '../../packages/shared/src/capabilities';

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
const HOUR = 60 * 60 * 1000;
const now = () => Date.now();
const state = () => ({ capabilities: { account: 'on' }, updatedAt: now() });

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
    await assertSucceeds(setDoc(doc(as('kid'), `${col}/e2`), { kind: 'x', at: now() }));
    await assertFails(setDoc(doc(as('mum'), `${col}/e3`), { kind: 'x', at: now() }));
    await assertFails(updateDoc(doc(as('kid'), `${col}/e1`), { at: 9 }));
    await assertFails(deleteDoc(doc(as('mum'), `${col}/e1`)));
  });
});

describe('monitoring state is visible to the child', () => {
  const path = `families/${F}/members/kid/monitoring/state`;
  it('child writes own state; child and parent read it', async () => {
    await assertSucceeds(setDoc(doc(as('kid'), path), state()));
    await assertSucceeds(getDoc(doc(as('kid'), path)));
    await assertSucceeds(getDoc(doc(as('mum'), path)));
  });
  it('a parent cannot change what the child sees as on or off', async () => {
    await assertFails(setDoc(doc(as('mum'), path), state()));
  });
  it('rejects unexpected fields', async () => {
    await assertFails(setDoc(doc(as('kid'), path), { ...state(), secret: true }));
  });
});

describe('family recovery pointer', () => {
  const path = `users/mum/families/${F}`;
  beforeEach(() =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), { joinedAt: 1 })),
  );
  it('is readable by its owner only', async () => {
    await assertSucceeds(getDoc(doc(as('mum'), path)));
    await assertSucceeds(getDocs(collection(as('mum'), 'users/mum/families')));
    await assertFails(getDoc(doc(as('kid'), path)));
    await assertFails(getDoc(doc(as('stranger'), path)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), path)));
    await assertFails(getDocs(collection(as('kid'), 'users/mum/families')));
  });
  it('cannot be written, edited or deleted by any client, including its owner', async () => {
    await assertFails(setDoc(doc(as('mum'), `users/mum/families/other`), { joinedAt: 1 }));
    await assertFails(setDoc(doc(as('mum'), path), { joinedAt: 2 }));
    await assertFails(deleteDoc(doc(as('mum'), path)));
    await assertFails(setDoc(doc(as('kid'), `users/kid/families/${F}`), { joinedAt: 1 }));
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
    await assertFails(
      setDoc(doc(as('mum'), 'families/fam2/members/kid2/monitoring/state'), state()),
    );
  });
  it('a child cannot write another child state or activity', async () => {
    await assertFails(
      setDoc(doc(as('kid'), 'families/fam2/members/kid2/activity/x'), { kind: 'x', at: now() }),
    );
    await assertFails(
      setDoc(doc(as('kid2'), `families/${F}/members/kid/activity/x`), { kind: 'x', at: now() }),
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
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: 'on', updatedAt: now() }));
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: {}, updatedAt: 'now' }));
    await assertFails(setDoc(doc(as('kid'), path), { capabilities: {} }));
  });
  it('rejects bad activity events', async () => {
    await assertFails(setDoc(doc(as('kid'), `${col}/a`), { kind: 'x', at: now(), extra: true }));
    await assertFails(setDoc(doc(as('kid'), `${col}/b`), { kind: 5, at: now() }));
    await assertFails(setDoc(doc(as('kid'), `${col}/c`), { kind: 'x'.repeat(41), at: now() }));
    await assertFails(setDoc(doc(as('kid'), `${col}/d`), { kind: 'x', at: 'later' }));
    await assertFails(
      setDoc(doc(as('kid'), `${col}/e`), { kind: 'x', at: now(), data: 'not a map' }),
    );
    await assertSucceeds(
      setDoc(doc(as('kid'), `${col}/f`), { kind: 'x', at: now(), data: { count: 1 } }),
    );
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
      setDoc(doc(as('kid'), `families/${F}/members/kid/activity/z`), { kind: 'x', at: now() }),
    );
    await assertFails(
      setDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`), state()),
    );
  });
  it('a removed parent loses access to activity', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      deleteDoc(doc(ctx.firestore(), `families/${F}/members/mum`)),
    );
    await assertFails(getDoc(doc(as('mum'), `families/${F}/members/kid/activity/e1`)));
  });
});

describe('activity hardening: server time, allow-listed and bounded data', () => {
  const col = `families/${F}/members/kid/activity`;
  const write = (id: string, data: Record<string, unknown>) =>
    setDoc(doc(as('kid'), `${col}/${id}`), data);

  it('accepts an event close to server time, including one queued while offline', async () => {
    await assertSucceeds(write('t1', { kind: 'x', at: now() }));
    await assertSucceeds(write('t2', { kind: 'x', at: now() - 23 * HOUR }));
    await assertSucceeds(write('t3', { kind: 'x', at: now() + 60 * 1000 }));
  });
  it('rejects stale and future timestamps', async () => {
    await assertFails(write('s1', { kind: 'x', at: now() - 25 * HOUR }));
    await assertFails(write('s2', { kind: 'x', at: 1 }));
    await assertFails(write('f1', { kind: 'x', at: now() + 10 * 60 * 1000 }));
    await assertFails(write('f2', { kind: 'x', at: now() + 365 * 24 * HOUR }));
  });
  it('rejects an empty kind', async () => {
    await assertFails(write('k1', { kind: '', at: now() }));
  });
  it('accepts data inside the allow-list and size limits', async () => {
    await assertSucceeds(
      write('d1', {
        kind: 'x',
        at: now(),
        data: { code: 'c'.repeat(40), reason: 'r'.repeat(100), count: 3, detail: 'd'.repeat(200) },
      }),
    );
  });
  it('rejects unknown data keys, wrong types, nested values and oversize strings', async () => {
    const bad = [
      { secret: 'x' },
      { code: 5 },
      { count: 'many' },
      { code: 'c'.repeat(41) },
      { reason: 'r'.repeat(101) },
      { detail: 'd'.repeat(201) },
      { detail: { nested: 'x' } },
      { detail: ['a', 'b'] },
      { detail: 'x'.repeat(100000) },
    ];
    for (const [i, data] of bad.entries()) {
      await assertFails(write(`b${i}`, { kind: 'x', at: now(), data }));
    }
  });
  it('rejects an unknown top-level field on activity', async () => {
    await assertFails(write('x1', { kind: 'x', at: now(), blob: 'x'.repeat(5000) }));
  });
});

describe('monitoring state hardening: capability keys and values', () => {
  const path = `families/${F}/members/kid/monitoring/state`;
  const write = (data: Record<string, unknown>) => setDoc(doc(as('kid'), path), data);

  it('accepts every capability id the shared registry defines, in every allowed state', async () => {
    for (const value of ['off', 'on', 'not_available']) {
      const capabilities = Object.fromEntries(CAPABILITIES.map((c) => [c.id, value]));
      await assertSucceeds(write({ capabilities, updatedAt: now() }));
    }
  });
  it('rejects unknown capability keys', async () => {
    await assertFails(write({ capabilities: { ambientListening: 'on' }, updatedAt: now() }));
    await assertFails(write({ capabilities: { account: 'on', extra: 'on' }, updatedAt: now() }));
  });
  it('rejects values outside off, on and not_available, and non-string values', async () => {
    for (const value of ['yes', 'ON', '', true, 1, null, { a: 1 }, ['on']]) {
      await assertFails(write({ capabilities: { location: value }, updatedAt: now() }));
    }
  });
  it('rejects stale and future updatedAt', async () => {
    const capabilities = { account: 'on' };
    await assertFails(write({ capabilities, updatedAt: now() - 25 * HOUR }));
    await assertFails(write({ capabilities, updatedAt: now() + 10 * 60 * 1000 }));
    await assertFails(write({ capabilities, updatedAt: 1 }));
    await assertSucceeds(write({ capabilities, updatedAt: now() }));
  });
  it('rejects an extra top-level field', async () => {
    await assertFails(write({ capabilities: { account: 'on' }, updatedAt: now(), note: 'x' }));
  });
});

describe('collections used only by Cloud Functions', () => {
  it('denies every client, including parents, on pairing codes and rate limits', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'pairingCodes/abc'), { familyId: F, role: 'child' });
      await setDoc(doc(ctx.firestore(), 'rateLimits/redeem_uid_kid'), { count: 1 });
    });
    for (const who of ['mum', 'kid', 'stranger']) {
      for (const path of ['pairingCodes/abc', 'rateLimits/redeem_uid_kid']) {
        await assertFails(getDoc(doc(as(who), path)));
        await assertFails(setDoc(doc(as(who), path), { familyId: F, role: 'parent' }));
        await assertFails(deleteDoc(doc(as(who), path)));
      }
      await assertFails(getDocs(collection(as(who), 'pairingCodes')));
    }
    await assertFails(setDoc(doc(as('kid'), 'pairingCodes/mine'), { familyId: F, role: 'parent' }));
  });
});

describe('a removed member is denied everything at once', () => {
  it('a removed child cannot read the family, own state, or write state, activity or tokens for the family', async () => {
    await assertSucceeds(
      setDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`), state()),
    );
    await env.withSecurityRulesDisabled((ctx) =>
      deleteDoc(doc(ctx.firestore(), `families/${F}/members/kid`)),
    );
    await assertFails(getDoc(doc(as('kid'), `families/${F}`)));
    await assertFails(getDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`)));
    await assertFails(
      setDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`), state()),
    );
    await assertFails(
      setDoc(doc(as('kid'), `families/${F}/members/kid/activity/n1`), { kind: 'x', at: now() }),
    );
    await assertFails(getDocs(collection(as('kid'), `families/${F}/members`)));
  });
  it('a removed parent loses member list, state and activity', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      deleteDoc(doc(ctx.firestore(), `families/${F}/members/mum`)),
    );
    await assertFails(getDoc(doc(as('mum'), `families/${F}`)));
    await assertFails(getDoc(doc(as('mum'), `families/${F}/members/kid/monitoring/state`)));
    await assertFails(getDocs(collection(as('mum'), `families/${F}/members`)));
  });
});

describe('location, places and place alerts (functions write, clients only read)', () => {
  const latest = (f = F, uid = 'kid') => `families/${f}/members/${uid}/location/latest`;
  const fix = { lat: 1, lng: 2, accuracy: 10, speed: null, battery: 80, ts: 1, receivedAt: 1 };

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, latest()), fix);
      await setDoc(doc(db, latest('fam2', 'kid2')), fix);
      await setDoc(doc(db, `families/${F}/places/home`), {
        name: 'Home',
        kind: 'home',
        lat: 1,
        lng: 2,
        radiusM: 150,
      });
      await setDoc(doc(db, `families/fam2/places/home`), { name: 'Other home' });
      await setDoc(doc(db, `families/${F}/alerts/a1`), { childUid: 'kid', kind: 'arrive', at: 1 });
      await setDoc(doc(db, `families/fam2/alerts/a1`), { childUid: 'kid2', kind: 'arrive', at: 1 });
      await setDoc(doc(db, `families/${F}/members/kid/internal/places`), { home: {} });
    });
  });

  it('a parent and the child read the latest position; a sibling, a stranger and another family do not', async () => {
    await assertSucceeds(getDoc(doc(as('mum'), latest())));
    await assertSucceeds(getDoc(doc(as('kid'), latest())));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `families/${F}/members/kid3`), {
        role: 'child',
        displayName: 'Sib',
        joinedAt: 1,
      });
    });
    await assertFails(getDoc(doc(as('kid3'), latest())));
    await assertFails(getDoc(doc(as('stranger'), latest())));
    await assertFails(getDoc(doc(as('dad'), latest())));
    await assertFails(getDoc(doc(as('mum'), latest('fam2', 'kid2'))));
    await assertFails(getDoc(doc(as('kid'), latest('fam2', 'kid2'))));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), latest())));
  });

  it('no client can write the latest position: not the child, a parent, a stranger or another family', async () => {
    for (const uid of ['kid', 'mum', 'stranger', 'dad']) {
      await assertFails(setDoc(doc(as(uid), latest()), fix));
      await assertFails(updateDoc(doc(as(uid), latest()), { lat: 5 }));
      await assertFails(deleteDoc(doc(as(uid), latest())));
    }
    // Nor can a child create history under the location path.
    await assertFails(setDoc(doc(as('kid'), `families/${F}/members/kid/location/h1`), fix));
    await assertFails(setDoc(doc(as('kid'), `families/${F}/members/kid/location/latest`), fix));
  });

  it('a removed child and a removed parent cannot read the position', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), `families/${F}/members/kid`));
      await deleteDoc(doc(ctx.firestore(), `families/${F}/members/mum`));
    });
    await assertFails(getDoc(doc(as('kid'), latest())));
    await assertFails(getDoc(doc(as('mum'), latest())));
  });

  it('places are readable by every member of that family only, and never writable by a client', async () => {
    const p = `families/${F}/places/home`;
    await assertSucceeds(getDoc(doc(as('mum'), p)));
    await assertSucceeds(getDoc(doc(as('kid'), p)));
    await assertSucceeds(getDocs(collection(as('kid'), `families/${F}/places`)));
    await assertFails(getDoc(doc(as('stranger'), p)));
    await assertFails(getDoc(doc(as('mum'), 'families/fam2/places/home')));
    await assertFails(getDocs(collection(as('mum'), 'families/fam2/places')));
    for (const uid of ['mum', 'kid']) {
      await assertFails(setDoc(doc(as(uid), `families/${F}/places/new`), { name: 'x' }));
      await assertFails(updateDoc(doc(as(uid), p), { radiusM: 5 }));
      await assertFails(deleteDoc(doc(as(uid), p)));
    }
  });

  it('place alerts are parent-only to read, in their own family, and never client-writable', async () => {
    const a = `families/${F}/alerts/a1`;
    await assertSucceeds(getDoc(doc(as('mum'), a)));
    await assertSucceeds(getDocs(collection(as('mum'), `families/${F}/alerts`)));
    await assertFails(getDoc(doc(as('kid'), a)));
    await assertFails(getDoc(doc(as('stranger'), a)));
    await assertFails(getDoc(doc(as('mum'), 'families/fam2/alerts/a1')));
    await assertFails(getDocs(collection(as('mum'), 'families/fam2/alerts')));
    await assertFails(getDocs(collectionGroup(as('mum'), 'alerts')));
    // Forged alerts: a child or parent cannot create, edit or delete.
    for (const uid of ['kid', 'mum']) {
      await assertFails(
        setDoc(doc(as(uid), `families/${F}/alerts/forged`), { childUid: 'kid', kind: 'leave' }),
      );
      await assertFails(updateDoc(doc(as(uid), a), { kind: 'leave' }));
      await assertFails(deleteDoc(doc(as(uid), a)));
    }
  });

  it('the server-side tracking state is unreadable and unwritable for every client', async () => {
    const p = `families/${F}/members/kid/internal/places`;
    for (const uid of ['kid', 'mum']) {
      await assertFails(getDoc(doc(as(uid), p)));
      await assertFails(setDoc(doc(as(uid), p), { home: { status: 'inside' } }));
    }
  });

  it('the child can still read what the parent sees about its own location state', async () => {
    await assertSucceeds(getDoc(doc(as('kid'), `families/${F}/members/kid/monitoring/state`)));
  });
});

describe('signals (SOS, pick-up, I\u2019m OK) and the alerts they create', () => {
  const sig = (uid = 'kid', fam = F, id = 's1') => `families/${fam}/members/${uid}/signals/${id}`;
  const forged = { kind: 'sos', status: 'acknowledged', pressedAt: 1, receivedAt: 1 };
  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, sig()), {
        kind: 'sos',
        status: 'accepted',
        pressedAt: 1,
        receivedAt: 1,
      });
      await setDoc(doc(db, sig('kid2', 'fam2')), { kind: 'ok', status: 'accepted' });
      await setDoc(doc(db, `families/${F}/alerts/sig_kid_s1`), {
        type: 'sos',
        childUid: 'kid',
        status: 'accepted',
        at: 1,
      });
    }),
  );

  it('the child and the parents of that family read the status', async () => {
    await assertSucceeds(getDoc(doc(as('kid'), sig())));
    await assertSucceeds(getDoc(doc(as('mum'), sig())));
    await assertSucceeds(getDocs(collection(as('kid'), `families/${F}/members/kid/signals`)));
    await assertSucceeds(getDocs(collection(as('mum'), `families/${F}/members/kid/signals`)));
  });
  it('strangers, other families, unauthenticated users and unscoped queries are refused', async () => {
    await assertFails(getDoc(doc(as('stranger'), sig())));
    await assertFails(getDoc(doc(as('dad'), sig())));
    await assertFails(getDoc(doc(as('kid2'), sig())));
    await assertFails(getDoc(doc(as('mum'), sig('kid2', 'fam2'))));
    await assertFails(getDoc(doc(as('kid'), sig('kid2', 'fam2'))));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), sig())));
    await assertFails(getDocs(collectionGroup(as('mum'), 'signals')));
    await assertFails(getDocs(collectionGroup(as('kid'), 'signals')));
  });
  it('a sibling child cannot read another child\u2019s status', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), `families/${F}/members/kid9`), {
        role: 'child',
        displayName: 'Nine',
        joinedAt: 1,
      }),
    );
    await assertFails(getDoc(doc(as('kid9'), sig())));
  });
  it('nobody can create, edit or delete a status: not the child, a parent, a stranger or another family', async () => {
    for (const uid of ['kid', 'mum', 'stranger', 'dad']) {
      await assertFails(setDoc(doc(as(uid), sig('kid', F, 'forged-1234567890')), forged));
      await assertFails(updateDoc(doc(as(uid), sig()), { status: 'acknowledged' }));
      await assertFails(deleteDoc(doc(as(uid), sig())));
    }
    // A child cannot plant a signal under a sibling or into another family.
    await assertFails(setDoc(doc(as('kid'), sig('kid2', 'fam2', 'forged-1234567890')), forged));
  });
  it('a removed child and a removed parent lose read access', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), `families/${F}/members/kid`));
      await deleteDoc(doc(ctx.firestore(), `families/${F}/members/mum`));
    });
    await assertFails(getDoc(doc(as('kid'), sig())));
    await assertFails(getDoc(doc(as('mum'), sig())));
  });
  it('the child cannot read the parent alert for its own SOS, and cannot forge or edit one', async () => {
    const a = `families/${F}/alerts/sig_kid_s1`;
    await assertSucceeds(getDoc(doc(as('mum'), a)));
    await assertFails(getDoc(doc(as('kid'), a)));
    for (const uid of ['kid', 'mum', 'stranger']) {
      await assertFails(
        setDoc(doc(as(uid), `families/${F}/alerts/sig_kid_forged`), {
          type: 'sos',
          status: 'accepted',
        }),
      );
      await assertFails(updateDoc(doc(as(uid), a), { status: 'acknowledged' }));
      await assertFails(deleteDoc(doc(as(uid), a)));
    }
  });
  it('a parent can run the open-SOS query used by the Alerts tab, in its own family only', async () => {
    const open = (uid: string, fam = F) =>
      getDocs(
        query(
          collection(as(uid), `families/${fam}/alerts`),
          where('type', '==', 'sos'),
          where('status', '==', 'accepted'),
        ),
      );
    await assertSucceeds(open('mum'));
    await assertFails(open('kid'));
    await assertFails(open('mum', 'fam2'));
  });
});
