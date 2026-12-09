import { describe, expect, it, vi } from 'vitest';
import {
  DISCLOSURE,
  createStartGate,
  mergePermissions,
  tryStart,
  SERVICE_NOTIFICATION,
  describeSharing,
  handleLocationBatch,
  nextStep,
  registerLocationTask,
  type FlowInput,
  type LocationSample,
  type UploadDeps,
} from './locationSharing';
import { handleMembershipLost, type MemberRead } from './membership';

const T = 1_800_000_000_000;
const sample = (ts: number, extra: Partial<LocationSample> = {}): LocationSample => ({
  lat: 1,
  lng: 2,
  accuracy: 12,
  speed: 3,
  ts,
  ...extra,
});

function deps(over: Partial<UploadDeps> & { member?: MemberRead } = {}) {
  const calls: string[] = [];
  const base: UploadDeps = {
    getFamilyId: async () => 'fam',
    getGuard: async () => 'fam',
    getUid: async () => 'kid',
    permissions: async () => ({ foreground: true, background: true, notifications: true }),
    readMember: async () => over.member ?? 'exists',
    onLost: async () => void calls.push('lost'),
    battery: async () => 64,
    report: vi.fn(async () => ({ stored: true })),
    stopTask: async () => void calls.push('stop'),
    setLocationState: async (s) => void calls.push(`state:${s}`),
  };
  return { d: { ...base, ...over } as UploadDeps, calls };
}

describe('handleLocationBatch: the happy path', () => {
  it('sends only the newest sample, with battery and a valid speed', async () => {
    const { d } = deps();
    const out = await handleLocationBatch(d, [
      sample(T),
      sample(T + 5000, { speed: -1 }),
      sample(T + 1),
    ]);
    expect(out).toEqual({ kind: 'sent', stored: true });
    expect(d.report).toHaveBeenCalledTimes(1);
    expect(d.report).toHaveBeenCalledWith('fam', {
      lat: 1,
      lng: 2,
      accuracy: 12,
      speed: null,
      battery: 64,
      ts: T + 5000,
    });
  });
  it('sends the worst allowed accuracy when the phone gives none', async () => {
    const { d } = deps();
    await handleLocationBatch(d, [sample(T, { accuracy: null })]);
    expect((d.report as ReturnType<typeof vi.fn>).mock.calls[0]![1].accuracy).toBe(5000);
  });
  it('still sends when the battery cannot be read', async () => {
    const { d } = deps({ battery: async () => Promise.reject(new Error('no battery')) });
    await handleLocationBatch(d, [sample(T)]);
    expect((d.report as ReturnType<typeof vi.fn>).mock.calls[0]![1].battery).toBeNull();
  });
  it('does nothing for an empty batch', async () => {
    const { d } = deps();
    expect(await handleLocationBatch(d, [])).toEqual({ kind: 'empty' });
    expect(d.report).not.toHaveBeenCalled();
  });
});

describe('handleLocationBatch: checks before every write', () => {
  it('stops and never writes with no persisted family id (no in-memory fallback)', async () => {
    const { d, calls } = deps({ getFamilyId: async () => null });
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({
      kind: 'stopped',
      reason: 'not_paired',
    });
    expect(d.report).not.toHaveBeenCalled();
    expect(calls).toContain('stop');
  });
  it('stops when the task guard is missing or is for another family', async () => {
    for (const guard of [null, 'other']) {
      const { d, calls } = deps({ getGuard: async () => guard });
      expect(await handleLocationBatch(d, [sample(T)])).toEqual({
        kind: 'stopped',
        reason: 'not_started',
      });
      expect(d.report).not.toHaveBeenCalled();
      expect(calls).toContain('stop');
    }
  });
  it('stops after sign-out', async () => {
    const { d, calls } = deps({ getUid: async () => null });
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({
      kind: 'stopped',
      reason: 'signed_out',
    });
    expect(d.report).not.toHaveBeenCalled();
    expect(calls).toContain('stop');
  });
  it.each([
    ['background revoked', { foreground: true, background: false, notifications: true }],
    ['foreground revoked', { foreground: false, background: false, notifications: true }],
    ['approximate/foreground only', { foreground: false, background: true, notifications: true }],
    [
      'notifications revoked (Android then hides the sharing notice)',
      { foreground: true, background: true, notifications: false },
    ],
  ])('stops and tells the parents sharing is off when %s', async (_n, perms) => {
    const { d, calls } = deps({ permissions: async () => perms });
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({
      kind: 'stopped',
      reason: 'permission_revoked',
    });
    expect(d.report).not.toHaveBeenCalled();
    expect(calls).toEqual(['stop', 'state:off']);
  });
  it('stops cleanly when a permission change cannot be written (offline)', async () => {
    const { d } = deps({
      permissions: async () => ({ foreground: true, background: false, notifications: true }),
      setLocationState: async () => Promise.reject(new Error('offline')),
    });
    await expect(handleLocationBatch(d, [sample(T)])).resolves.toMatchObject({ kind: 'stopped' });
  });
  it.each(['missing', 'denied'] as const)(
    'runs the lost handler and stops when the member is %s',
    async (member) => {
      const { d, calls } = deps({ member });
      expect(await handleLocationBatch(d, [sample(T)])).toEqual({
        kind: 'stopped',
        reason: 'removed',
      });
      expect(d.report).not.toHaveBeenCalled();
      expect(calls).toEqual(['lost']);
    },
  );
  it.each(['error', 'exists'] as const)(
    'keeps going when the member read says %s',
    async (member) => {
      const { d } = deps({ member });
      expect(await handleLocationBatch(d, [sample(T)])).toMatchObject({ kind: 'sent' });
    },
  );
  it('a removed member read fails first, so nothing is sent even if report would succeed', async () => {
    const order: string[] = [];
    const { d } = deps({
      readMember: async () => (order.push('read'), 'missing'),
      report: vi.fn(async () => (order.push('report'), { stored: true })),
    });
    await handleLocationBatch(d, [sample(T)]);
    expect(order).toEqual(['read']);
  });
});

describe('handleLocationBatch: errors from the write', () => {
  const failing = (code: string, member: MemberRead = 'exists') =>
    deps({
      member,
      report: vi.fn(async () => Promise.reject(Object.assign(new Error(code), { code }))),
    });
  it('permission-denied plus a server read showing removal stops with the lost handler', async () => {
    let reads = 0;
    const { d, calls } = deps({
      readMember: async () => (++reads === 1 ? 'exists' : 'missing'),
      report: vi.fn(async () => Promise.reject({ code: 'functions/permission-denied' })),
    });
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({
      kind: 'stopped',
      reason: 'removed',
    });
    expect(calls).toEqual(['lost']);
  });
  it('permission-denied while still a member does NOT sign out', async () => {
    const { d, calls } = failing('permission-denied');
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({ kind: 'denied_still_member' });
    expect(calls).toEqual([]);
  });
  it('resource-exhausted is a back-off, not a stop', async () => {
    const { d, calls } = failing('resource-exhausted');
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({ kind: 'rate_limited' });
    expect(calls).toEqual([]);
  });
  it('a network error is "offline" and keeps the task running', async () => {
    const { d, calls } = failing('unavailable');
    expect(await handleLocationBatch(d, [sample(T)])).toEqual({ kind: 'offline' });
    expect(calls).toEqual([]);
  });
});

describe('the registered task is stopped by the membership-lost handler', () => {
  it('stops the location task, then signs out', async () => {
    const order: string[] = [];
    const unregister = registerLocationTask(async () => void order.push('stop-task'));
    const r = await handleMembershipLost({
      removeDeviceToken: async () => void order.push('token'),
      signOut: async () => void order.push('signout'),
    });
    unregister();
    expect(order).toEqual(['stop-task', 'token', 'signout']);
    expect(r.failedSteps).toEqual([]);
  });
});

const flow = (over: Partial<FlowInput> = {}): FlowInput => ({
  paired: true,
  disclosureAccepted: true,
  notifications: true,
  foreground: true,
  background: true,
  serviceRunning: true,
  ...over,
});

describe('permission order and child-facing status', () => {
  it('walks the steps in the policy order', () => {
    const steps = [
      nextStep(flow({ paired: false })),
      nextStep(flow({ disclosureAccepted: false, notifications: false })),
      nextStep(flow({ notifications: false, foreground: false })),
      nextStep(flow({ foreground: false, background: false })),
      nextStep(flow({ background: false })),
      nextStep(flow({ serviceRunning: false })),
      nextStep(flow()),
    ];
    expect(steps).toEqual([
      'not_paired',
      'disclosure',
      'notifications',
      'foreground',
      'background',
      'ready',
      'sharing',
    ]);
  });
  it('reports on only while sharing, off in every other state', () => {
    for (const over of [
      { paired: false },
      { disclosureAccepted: false },
      { notifications: false },
      { foreground: false },
      { background: false },
      { serviceRunning: false },
    ]) {
      expect(describeSharing(flow(over), null, T).capability).toBe('off');
    }
    expect(describeSharing(flow(), T - 5 * 60_000, T)).toMatchObject({
      capability: 'on',
      headline: 'Sharing with your family',
    });
  });
  it('says plainly how a parent stops sharing and that it is best effort', () => {
    const text = describeSharing(flow(), null, T).detail;
    expect(text).toMatch(/removing this phone from the family/i);
    expect(text).toMatch(/best effort/i);
    expect(text).toMatch(/Waiting for the first position/);
  });
  it('offers no pause or stop control in any state', () => {
    for (const over of [{}, { background: false }, { serviceRunning: false }, { paired: false }]) {
      const s = describeSharing(flow(over), T, T);
      expect(`${s.headline} ${s.detail}`).not.toMatch(/\b(pause|stop sharing|turn off sharing)\b/i);
    }
  });
});

describe('disclosure and notification wording', () => {
  const all = [
    DISCLOSURE.title,
    ...DISCLOSURE.body,
    SERVICE_NOTIFICATION.title,
    SERVICE_NOTIFICATION.body,
  ].join(' ');
  it('names background collection, who sees it and the retention', () => {
    expect(all).toMatch(/app is closed/);
    expect(all).toMatch(/Your parents can see this/);
    expect(all).toMatch(/Only the latest position is kept/);
  });
  it('does not claim a parent switch or a notice that cannot be hidden', () => {
    expect(all).not.toMatch(/parents? (choose|control)/i);
    expect(all).not.toMatch(/cannot be hidden|can't be hidden|always on/i);
    expect(DISCLOSURE.body.join(' ')).toMatch(/removing this phone from the family/);
  });
  it('says what turning off notifications or using the Task Manager does', () => {
    const t = DISCLOSURE.body.join(' ');
    expect(t).toMatch(/notifications/);
    expect(t).toMatch(/Task Manager/);
    expect(t).toMatch(/does not start again until you open Kinwren/);
  });
  it('the sharing status does not claim parent control either', () => {
    const d = describeSharing(flow(), T, T).detail;
    expect(d).not.toMatch(/parents? (choose|control)/i);
    expect(d).toMatch(/removing this phone from the family/);
  });
  it('states the non-goals and makes no emergency or guarantee claim', () => {
    expect(all).toMatch(/does not listen, record audio or video, or take screenshots/);
    expect(all).not.toMatch(/emergency|guarantee|always|alerted/i);
  });
  it('the foreground notification names Kinwren and what is shared', () => {
    expect(SERVICE_NOTIFICATION.title).toMatch(/Kinwren is sharing/);
    expect(SERVICE_NOTIFICATION.title).toMatch(/location/);
  });
});

describe('start loop regression (review M3)', () => {
  const p = { foreground: true, background: true, notifications: true };
  it('equal permission values keep the same object, so state set from them does not re-render', () => {
    expect(mergePermissions(p, { ...p })).toBe(p);
    const changed = { ...p, background: false };
    expect(mergePermissions(p, changed)).toBe(changed);
  });
  it('allows one start attempt per foreground', () => {
    const gate = createStartGate();
    expect(gate.take()).toBe(true);
    for (let i = 0; i < 5; i++) expect(gate.take()).toBe(false); // a failed start and refreshes
    gate.reset(); // app comes to the front again
    expect(gate.take()).toBe(true);
  });
  it('a start that throws clears the guard and reports failure, without throwing', async () => {
    const clearGuard = vi.fn(async () => undefined);
    const out = await tryStart({
      start: () => Promise.reject(new Error('fgs refused')),
      clearGuard,
    });
    expect(out).toBe('failed');
    expect(clearGuard).toHaveBeenCalledTimes(1);
  });
  it('a start that works leaves the guard alone', async () => {
    const clearGuard = vi.fn(async () => undefined);
    expect(await tryStart({ start: async () => undefined, clearGuard })).toBe('started');
    expect(clearGuard).not.toHaveBeenCalled();
  });
  it('still reports failure when clearing the guard also fails', async () => {
    const out = await tryStart({
      start: () => Promise.reject(new Error('x')),
      clearGuard: () => Promise.reject(new Error('y')),
    });
    expect(out).toBe('failed');
  });
});

describe('sampling policy (arrive after stopping)', () => {
  it('uses time only: a distance filter would stop updates for a child who stands still', async () => {
    const { SAMPLING } = await import('./schema');
    expect(SAMPLING.distanceIntervalM).toBe(0);
    expect(SAMPLING.timeIntervalMs).toBeLessThanOrEqual(5 * 60_000);
  });
});
