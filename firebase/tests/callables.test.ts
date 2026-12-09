// The deployed onCall wrappers in functions/src/index.ts, run against the Firestore emulator with
// `.run(request)`: this exercises uidOf, the sign-in provider read, guard and the error mapping.
// It does NOT exercise App Check enforcement, the HTTP layer or ID-token verification, which the
// Functions runtime does before the handler runs (see docs/PRIVACY.md, "What the tests do not prove").
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CallableRequest } from 'firebase-functions/v2/https';
import { RATE_LIMITS } from '../../functions/src/contract';

const PROJECT = 'demo-kinwren';
type Fn = { run: (request: CallableRequest) => Promise<unknown> };
let fns: Record<'createFamily' | 'createPairingCode' | 'redeemPairingCode' | 'removeMember', Fn>;
let db: FirebaseFirestore.Firestore;

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Run through `npm run test:rules` so the Firestore emulator is running.');
  }
  process.env.GCLOUD_PROJECT = PROJECT;
  fns = (await import('../../functions/src/index')) as unknown as typeof fns;
  const { getFirestore } = await import('firebase-admin/firestore');
  db = getFirestore();
});

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
});

const req = (provider: string | null, data: unknown, uid = 'u1'): CallableRequest =>
  ({
    data,
    rawRequest: {},
    auth:
      provider === null ? undefined : { uid, token: { firebase: { sign_in_provider: provider } } },
  }) as unknown as CallableRequest;

const failsWith = (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toMatchObject({ code, httpErrorCode: expect.anything() });

const input = { familyName: 'Smiths', displayName: 'Ana' };

describe('createFamily wrapper', () => {
  it('refuses a caller who is not signed in', async () => {
    await failsWith(fns.createFamily.run(req(null, input)), 'unauthenticated');
  });
  it('refuses an anonymous account', async () => {
    await failsWith(fns.createFamily.run(req('anonymous', input)), 'permission-denied');
    expect((await db.collection('families').get()).empty).toBe(true);
  });
  it('refuses another sign-in provider', async () => {
    await failsWith(fns.createFamily.run(req('google.com', input)), 'permission-denied');
  });
  it('accepts a password account and returns the family id and pointer', async () => {
    const result = (await fns.createFamily.run(req('password', input))) as { familyId: string };
    expect(result.familyId).toEqual(expect.any(String));
    expect((await db.doc(`families/${result.familyId}/members/u1`).get()).get('role')).toBe(
      'parent',
    );
    expect((await db.doc(`users/u1/families/${result.familyId}`).get()).exists).toBe(true);
  });
  it('maps bad input to invalid-argument', async () => {
    await failsWith(
      fns.createFamily.run(req('password', { familyName: '', displayName: 'A' })),
      'invalid-argument',
    );
  });
  it('answers resource-exhausted after the hourly limit', async () => {
    for (let i = 0; i < RATE_LIMITS.createFamilyPerUidPerHour; i++) {
      await fns.createFamily.run(req('password', input));
    }
    await failsWith(fns.createFamily.run(req('password', input)), 'resource-exhausted');
  });
});

describe('pairing wrappers', () => {
  async function parentWithFamily() {
    const { familyId } = (await fns.createFamily.run(req('password', input, 'mum'))) as {
      familyId: string;
    };
    return familyId;
  }

  it('createPairingCode needs a signed-in parent of that family', async () => {
    const familyId = await parentWithFamily();
    await failsWith(
      fns.createPairingCode.run(req(null, { familyId, role: 'child' })),
      'unauthenticated',
    );
    await failsWith(
      fns.createPairingCode.run(req('anonymous', { familyId, role: 'child' }, 'kid')),
      'permission-denied',
    );
    await expect(
      fns.createPairingCode.run(req('password', { familyId, role: 'child' }, 'mum')),
    ).resolves.toHaveProperty('code');
  });

  it('redeemPairingCode: anonymous child code works, password account is refused', async () => {
    const familyId = await parentWithFamily();
    const { code } = (await fns.createPairingCode.run(
      req('password', { familyId, role: 'child' }, 'mum'),
    )) as { code: string };
    await failsWith(
      fns.redeemPairingCode.run(req(null, { code, displayName: 'K' }, 'kid')),
      'unauthenticated',
    );
    await failsWith(
      fns.redeemPairingCode.run(req('password', { code, displayName: 'K' }, 'dad')),
      'permission-denied',
    );
    await expect(
      fns.redeemPairingCode.run(req('anonymous', { code, displayName: 'K' }, 'kid')),
    ).resolves.toEqual({ familyId, role: 'child' });
  });

  it('redeemPairingCode refuses a parent code for anonymous and other providers', async () => {
    const familyId = await parentWithFamily();
    const { code } = (await fns.createPairingCode.run(
      req('password', { familyId, role: 'parent' }, 'mum'),
    )) as { code: string };
    await failsWith(
      fns.redeemPairingCode.run(req('anonymous', { code, displayName: 'K' }, 'kid')),
      'permission-denied',
    );
    await failsWith(
      fns.redeemPairingCode.run(req('google.com', { code, displayName: 'G' }, 'g1')),
      'permission-denied',
    );
    await expect(
      fns.redeemPairingCode.run(req('password', { code, displayName: 'Dad' }, 'dad')),
    ).resolves.toEqual({ familyId, role: 'parent' });
    expect((await db.doc(`users/dad/families/${familyId}`).get()).exists).toBe(true);
  });

  it('redeemPairingCode maps a wrong code to not-found and then to resource-exhausted', async () => {
    for (let i = 0; i < RATE_LIMITS.redeemFailuresPerUid; i++) {
      await failsWith(
        fns.redeemPairingCode.run(req('anonymous', { code: 'AAAAAAAAAA', displayName: 'K' }, 'k')),
        'not-found',
      );
    }
    await failsWith(
      fns.redeemPairingCode.run(req('anonymous', { code: 'AAAAAAAAAA', displayName: 'K' }, 'k')),
      'resource-exhausted',
    );
  });

  it('removeMember through the wrapper deletes the recovery pointer', async () => {
    const familyId = await parentWithFamily();
    const { code } = (await fns.createPairingCode.run(
      req('password', { familyId, role: 'parent' }, 'mum'),
    )) as { code: string };
    await fns.redeemPairingCode.run(req('password', { code, displayName: 'Dad' }, 'dad'));
    await failsWith(
      fns.removeMember.run(req(null, { familyId, memberUid: 'dad' })),
      'unauthenticated',
    );
    await fns.removeMember.run(req('password', { familyId, memberUid: 'dad' }, 'mum'));
    expect((await db.doc(`users/dad/families/${familyId}`).get()).exists).toBe(false);
    expect((await db.doc(`users/mum/families/${familyId}`).get()).exists).toBe(true);
  });

  it('maps a bad id to invalid-argument through the guard', async () => {
    // A request with data that makes the logic throw a non-FlowError is not reachable from the
    // public input shape, so check the mapping on the guard path with an oversized id instead.
    await failsWith(
      fns.removeMember.run(req('password', { familyId: 'x'.repeat(500), memberUid: 'a' }, 'mum')),
      'invalid-argument',
    );
  });
});
