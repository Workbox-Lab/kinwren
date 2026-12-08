import { describe, expect, it, vi } from 'vitest';
import {
  MEMBERSHIP_LOST_MESSAGE,
  handleMembershipLost,
  isMembershipLostError,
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
  it('treats permission-denied as lost and other errors as not', () => {
    expect(isMembershipLostError({ code: 'permission-denied' })).toBe(true);
    expect(isMembershipLostError({ code: 'firestore/permission-denied' })).toBe(true);
    expect(isMembershipLostError({ code: 'unavailable' })).toBe(false);
    expect(isMembershipLostError(null)).toBe(false);
    expect(isMembershipLostError('x')).toBe(false);
  });

  it('watchMembership fires when the member document disappears or reads are refused', () => {
    let change!: (exists: boolean) => void;
    let fail!: (e: unknown) => void;
    const onLost = vi.fn(async () => {});
    const unsub = vi.fn();
    const stop = watchMembership({
      watchMember: (c, e) => {
        change = c;
        fail = e;
        return unsub;
      },
      onLost,
    });
    change(true);
    fail({ code: 'unavailable' });
    expect(onLost).not.toHaveBeenCalled();
    change(false);
    expect(onLost).toHaveBeenCalledTimes(1);
    fail({ code: 'permission-denied' });
    expect(onLost).toHaveBeenCalledTimes(2);
    stop();
    expect(stop).toBeDefined();
  });
});
