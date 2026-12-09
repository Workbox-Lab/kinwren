import { describe, expect, it, vi } from 'vitest';
import {
  MEMBERSHIP_LOST_MESSAGE,
  PARENT_REMOVED_MESSAGE,
  TOKEN_REMOVAL_TIMEOUT_MS,
  handleMembershipLost,
  handleSignOut,
  isMemberWatchDenied,
  verifyMembership,
  type MemberRead,
  onceMembershipLost,
  registerLocalStateCleaner,
  registerMonitoringTask,
  watchMembership,
} from './membership';

const deps = () => ({ removeDeviceToken: vi.fn(async () => {}), signOut: vi.fn(async () => {}) });

describe('membership lost handler', () => {
  it('stops every monitoring task, clears local state, removes the token, then signs out', async () => {
    const order: string[] = [];
    const un1 = registerMonitoringTask('location', () => void order.push('stop location'));
    const un2 = registerMonitoringTask('service', async () => void order.push('stop service'));
    const un3 = registerLocalStateCleaner('family', () => void order.push('clear family'));
    const result = await handleMembershipLost({
      removeDeviceToken: async () => void order.push('token'),
      signOut: async () => void order.push('signOut'),
    });
    expect(order).toEqual(['stop location', 'stop service', 'clear family', 'token', 'signOut']);
    expect(result).toEqual({ message: MEMBERSHIP_LOST_MESSAGE, failedSteps: [] });
    for (const un of [un1, un2, un3]) un();
  });

  it('keeps going when a step fails, and still signs out', async () => {
    const un = registerMonitoringTask('bad', () => {
      throw new Error('boom');
    });
    const d = deps();
    d.removeDeviceToken.mockRejectedValue(new Error('offline'));
    const result = await handleMembershipLost(d);
    expect(result.failedSteps).toEqual(['stop:bad', 'removeDeviceToken']);
    expect(d.signOut).toHaveBeenCalledOnce();
    un();
  });

  it('does not run a task that was unregistered', async () => {
    const stop = vi.fn();
    registerMonitoringTask('gone', stop)();
    await handleMembershipLost(deps());
    expect(stop).not.toHaveBeenCalled();
  });

  it('the message is plain and makes no promises', () => {
    expect(MEMBERSHIP_LOST_MESSAGE).toMatch(/removed from the family/);
    expect(MEMBERSHIP_LOST_MESSAGE).not.toMatch(/error|exception|permission-denied/i);
  });

  it('runs once however many errors arrive', async () => {
    const d = deps();
    const show = vi.fn();
    const lost = onceMembershipLost(d, show);
    await Promise.all([lost(), lost(), lost()]);
    await lost();
    expect(d.signOut).toHaveBeenCalledOnce();
    expect(show).toHaveBeenCalledOnce();
    expect(show).toHaveBeenCalledWith(MEMBERSHIP_LOST_MESSAGE);
  });
});

describe('detecting a lost membership', () => {
  it('treats only a refusal as a refusal', () => {
    expect(isMemberWatchDenied({ code: 'permission-denied' })).toBe(true);
    expect(isMemberWatchDenied({ code: 'firestore/permission-denied' })).toBe(true);
    expect(isMemberWatchDenied({ code: 'unavailable' })).toBe(false);
    expect(isMemberWatchDenied(null)).toBe(false);
    expect(isMemberWatchDenied('x')).toBe(false);
  });

  function watcher(read: MemberRead | Error = 'exists') {
    let change!: (exists: boolean, fromCache: boolean) => void;
    let fail!: (e: unknown) => void;
    const onLost = vi.fn(async () => {});
    const readMember = vi.fn(async () => {
      if (read instanceof Error) throw read;
      return read;
    });
    watchMembership({
      watchMember: (c, e) => {
        change = c;
        fail = e;
        return () => {};
      },
      readMember,
      onLost,
    });
    return {
      change: (e: boolean, c: boolean) => change(e, c),
      fail: (e: unknown) => fail(e),
      onLost,
      readMember,
    };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('ignores a missing snapshot that came only from the local cache (review F-6)', async () => {
    const w = watcher();
    w.change(false, true);
    await settle();
    expect(w.onLost).not.toHaveBeenCalled();
  });

  it('runs the handler when the server says the member document is gone', async () => {
    const w = watcher();
    w.change(true, false);
    expect(w.onLost).not.toHaveBeenCalled();
    w.change(false, false);
    expect(w.onLost).toHaveBeenCalledTimes(1);
  });

  it('a refused listener signs out only after a server read confirms the removal', async () => {
    for (const confirmed of ['missing', 'denied'] as const) {
      const w = watcher(confirmed);
      w.fail({ code: 'permission-denied' });
      await settle();
      expect(w.onLost).toHaveBeenCalledTimes(1);
    }
  });

  it('an unrelated permission-denied does not sign the child out (review F-6)', async () => {
    for (const read of ['exists', 'error', new Error('offline')] as const) {
      const w = watcher(read);
      w.fail({ code: 'permission-denied' });
      await settle();
      expect(w.onLost, String(read)).not.toHaveBeenCalled();
    }
    const w = watcher('missing');
    w.fail({ code: 'unavailable' }); // not a refusal: no server read, no sign-out
    w.fail({ code: 'unauthenticated' });
    await settle();
    expect(w.readMember).not.toHaveBeenCalled();
    expect(w.onLost).not.toHaveBeenCalled();
  });

  it('verifyMembership (for a background task) acts only on a confirmed removal', async () => {
    const run = async (read: MemberRead | 'throws') => {
      const onLost = vi.fn(async () => {});
      const lost = await verifyMembership({
        readMember: async () => {
          if (read === 'throws') throw new Error('x');
          return read;
        },
        onLost,
      });
      return { lost, calls: onLost.mock.calls.length };
    };
    expect(await run('missing')).toEqual({ lost: true, calls: 1 });
    expect(await run('denied')).toEqual({ lost: true, calls: 1 });
    expect(await run('exists')).toEqual({ lost: false, calls: 0 });
    expect(await run('error')).toEqual({ lost: false, calls: 0 });
    expect(await run('throws')).toEqual({ lost: false, calls: 0 });
  });
});

describe('token removal that never finishes (offline)', () => {
  const never = () => new Promise<void>(() => {});

  it('sign-out still signs out, counting the token step as failed', async () => {
    const signOut = vi.fn(async () => {});
    const result = await handleSignOut({
      removeDeviceToken: never,
      signOut,
      tokenTimeoutMs: 20,
    });
    expect(signOut).toHaveBeenCalledOnce();
    expect(result.failedSteps).toEqual(['removeDeviceToken']);
  });

  it('removal handling still signs out too', async () => {
    const signOut = vi.fn(async () => {});
    const result = await handleMembershipLost({
      removeDeviceToken: never,
      signOut,
      tokenTimeoutMs: 20,
    });
    expect(signOut).toHaveBeenCalledOnce();
    expect(result.failedSteps).toEqual(['removeDeviceToken']);
  });

  it('a token removal that finishes in time is not a failure', async () => {
    const result = await handleSignOut({
      removeDeviceToken: async () => {},
      signOut: async () => {},
      tokenTimeoutMs: 1000,
    });
    expect(result.failedSteps).toEqual([]);
  });

  it('the default limit is 5 seconds', () => {
    expect(TOKEN_REMOVAL_TIMEOUT_MS).toBe(5000);
  });
});

describe('sign-out (parent sign-out and account switch)', () => {
  it('clears the family id, stops tasks, removes the token, then signs out, in that order', async () => {
    const order: string[] = [];
    const un1 = registerLocalStateCleaner('familyId', () => void order.push('clear familyId'));
    const un2 = registerMonitoringTask('location', () => void order.push('stop location'));
    const result = await handleSignOut({
      removeDeviceToken: async () => void order.push('token'),
      signOut: async () => void order.push('signOut'),
    });
    expect(order).toEqual(['clear familyId', 'stop location', 'token', 'signOut']);
    expect(result.failedSteps).toEqual([]);
    un1();
    un2();
  });

  it('a failing step never stops the next one', async () => {
    const order: string[] = [];
    const un1 = registerLocalStateCleaner('familyId', () => {
      throw new Error('storage');
    });
    const un2 = registerMonitoringTask('location', () => {
      order.push('stop');
      throw new Error('boom');
    });
    const d = {
      removeDeviceToken: vi.fn(async () => {
        order.push('token');
        throw new Error('offline');
      }),
      signOut: vi.fn(async () => void order.push('signOut')),
    };
    const result = await handleSignOut(d);
    expect(order).toEqual(['stop', 'token', 'signOut']);
    expect(result.failedSteps).toEqual(['clear:familyId', 'stop:location', 'removeDeviceToken']);
    un1();
    un2();
  });

  it('removal of a parent uses the parent wording, and the child text stays unchanged', async () => {
    const shown: string[] = [];
    await onceMembershipLost(deps(), (m) => shown.push(m), PARENT_REMOVED_MESSAGE)();
    await onceMembershipLost(deps(), (m) => shown.push(m))();
    expect(shown).toEqual([PARENT_REMOVED_MESSAGE, MEMBERSHIP_LOST_MESSAGE]);
    expect(PARENT_REMOVED_MESSAGE).not.toMatch(/phone was removed|new code/i);
  });
});
