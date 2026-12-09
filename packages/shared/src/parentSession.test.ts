import { describe, expect, it } from 'vitest';
import {
  codeCountdown,
  memberList,
  parentRoute,
  pickRecoveredFamily,
  removeConfirmation,
  validateAuthForm,
  validateDisplayName,
  type ParentRouteInput,
} from './parentSession';
import { PAIRING } from './schema';

const form = (over: Partial<Parameters<typeof validateAuthForm>[0]> = {}) => ({
  mode: 'sign-up' as const,
  email: 'ana@example.com',
  password: 'longenough1',
  ...over,
});

describe('validateAuthForm', () => {
  it('accepts a good sign-up and a good sign-in', () => {
    expect(validateAuthForm(form())).toBeNull();
    expect(validateAuthForm(form({ mode: 'sign-in' }))).toBeNull();
    expect(validateAuthForm(form({ mode: 'reset', password: '' }))).toBeNull();
  });
  it('rejects a bad email in every mode', () => {
    for (const mode of ['sign-up', 'sign-in', 'reset'] as const) {
      expect(validateAuthForm(form({ mode, email: 'nope' }))).toMatch(/email/);
    }
  });
  it('enforces the password length on sign-up only', () => {
    expect(validateAuthForm(form({ password: 'short' }))).toMatch(/8 characters/);
    expect(validateAuthForm(form({ mode: 'sign-in', password: 'short' }))).toBeNull();
    expect(validateAuthForm(form({ mode: 'sign-in', password: '' }))).toMatch(/password/);
  });
  it('checks names for the family screen', () => {
    expect(validateDisplayName('  ', 'Your name')).toMatch(/empty/);
    expect(validateDisplayName('x'.repeat(61), 'Your name')).toMatch(/too long/);
    expect(validateDisplayName(' Ana ', 'Your name')).toBeNull();
  });
});

const mum = { uid: 'mum', providerIds: ['password'], isAnonymous: false };
const input = (over: Partial<ParentRouteInput> = {}): ParentRouteInput => ({
  authReady: true,
  user: mum,
  familyIdLoaded: true,
  familyId: 'f1',
  recoveryDone: true,
  recoveryFailed: false,
  ...over,
});

describe('parentRoute', () => {
  it('waits until Auth and the saved id have both answered', () => {
    expect(parentRoute(input({ authReady: false }))).toBe('loading');
    expect(parentRoute(input({ familyIdLoaded: false }))).toBe('loading');
  });
  it('signed out, anonymous and non-email users go to sign-in', () => {
    expect(parentRoute(input({ user: null }))).toBe('sign-in');
    expect(parentRoute(input({ user: { uid: 'k', providerIds: [], isAnonymous: true } }))).toBe(
      'sign-in',
    );
    expect(
      parentRoute(input({ user: { uid: 'g', providerIds: ['google.com'], isAnonymous: false } })),
    ).toBe('sign-in');
  });
  it('an email user with a family sees the app', () => {
    expect(parentRoute(input())).toBe('app');
  });
  it('an email user with no family waits for recovery, then sets one up', () => {
    expect(parentRoute(input({ familyId: null, recoveryDone: false }))).toBe('loading');
    expect(parentRoute(input({ familyId: null }))).toBe('family-setup');
  });
  it('a failed recovery lookup offers retry and never create-family', () => {
    expect(parentRoute(input({ familyId: null, recoveryDone: true, recoveryFailed: true }))).toBe(
      'recovery-failed',
    );
    expect(parentRoute(input({ familyId: null, recoveryDone: false, recoveryFailed: true }))).toBe(
      'recovery-failed',
    );
  });
  it('never shows the app without a family id', () => {
    expect(parentRoute(input({ familyId: null, recoveryDone: true }))).not.toBe('app');
  });
});

describe('pickRecoveredFamily', () => {
  it('finds nothing, one, or the newest family', () => {
    expect(pickRecoveredFamily([])).toBeNull();
    expect(pickRecoveredFamily([{ familyId: 'a', joinedAt: 5 }])).toBe('a');
    expect(
      pickRecoveredFamily([
        { familyId: 'a', joinedAt: 5 },
        { familyId: 'b', joinedAt: 9 },
        { familyId: 'c', joinedAt: 1 },
      ]),
    ).toBe('b');
  });
});

describe('codeCountdown', () => {
  const t0 = 1_000_000;
  it('starts at 15:00 and counts down', () => {
    expect(codeCountdown(t0 + PAIRING.ttlMs, t0).label).toBe('15:00');
    expect(codeCountdown(t0 + PAIRING.ttlMs, t0 + 1000).label).toBe('14:59');
    expect(codeCountdown(t0 + 61_000, t0).label).toBe('1:01');
    expect(codeCountdown(t0 + 500, t0).label).toBe('0:01');
  });
  it('is expired at and after the expiry time, never negative', () => {
    expect(codeCountdown(t0, t0)).toEqual({ expired: true, remainingMs: 0, label: '0:00' });
    expect(codeCountdown(t0, t0 + 10_000).remainingMs).toBe(0);
    expect(codeCountdown(t0 + 1, t0).expired).toBe(false);
  });
});

describe('memberList', () => {
  const members = [
    { uid: 'mum', name: 'Mum', role: 'parent' as const, joinedAt: 1 },
    { uid: 'kid-aaaa1234', name: 'Sam', role: 'child' as const, joinedAt: 5 },
    { uid: 'kid-bbbb1234', name: 'Sam', role: 'child' as const, joinedAt: 3 },
  ];
  it('lists children first, shows the typed name and the last 4 of the uid', () => {
    const list = memberList(members, 'mum');
    expect(list.map((m) => m.uid)).toEqual(['kid-bbbb1234', 'kid-aaaa1234', 'mum']);
    expect(list[0]).toMatchObject({ name: 'Sam', idTail: '1234', roleLabel: 'Child phone' });
  });
  it('tells two children with the same name apart by the uid tail', () => {
    const tails = memberList(
      [
        { uid: 'x-1111', name: 'Sam', role: 'child', joinedAt: 1 },
        { uid: 'x-2222', name: 'Sam', role: 'child', joinedAt: 2 },
      ],
      'mum',
    ).map((m) => m.idTail);
    expect(new Set(tails).size).toBe(2);
  });
  it('offers Remove for everyone except the signed-in parent', () => {
    const list = memberList(members, 'mum');
    expect(list.find((m) => m.uid === 'mum')).toMatchObject({ isSelf: true, canRemove: false });
    expect(list.filter((m) => m.canRemove)).toHaveLength(2);
  });
});

describe('removeConfirmation', () => {
  it('names the person, the uid tail and what stops', () => {
    const c = removeConfirmation({ name: 'Sam', idTail: '1234', roleLabel: 'Child phone' });
    expect(c.title).toBe('Remove Sam?');
    expect(c.body).toContain('ending 1234');
    expect(c.body).toMatch(/stop sharing its location/);
    expect(c.body).toMatch(/cannot be undone/);
  });
});
