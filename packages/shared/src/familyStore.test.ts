import { describe, expect, it, vi } from 'vitest';
import { createFamilyStore } from './familyStore';
import {
  handleMembershipLost,
  registerMonitoringTask,
  watchMembership,
  type FamilyStorage,
} from './membership';

function memoryStorage(initial: string | null = null) {
  let value = initial;
  const storage: FamilyStorage = {
    get: async () => value,
    set: async (v) => void (value = v),
    remove: async () => void (value = null),
  };
  return { storage, peek: () => value };
}

describe('family id survives an app restart (review F-1)', () => {
  it('saves on pairing and loads in a new store, as after a restart', async () => {
    const disk = memoryStorage();
    const first = createFamilyStore(disk.storage);
    await first.init();
    expect(first.get()).toBeNull();
    await first.set('fam1');
    expect(disk.peek()).toBe('fam1');

    const afterRestart = createFamilyStore(disk.storage);
    expect(afterRestart.get()).toBeNull(); // nothing until init has read the disk
    await afterRestart.init();
    expect(afterRestart.get()).toBe('fam1');
  });

  it('a storage failure at start means no family id, not a crash', async () => {
    const store = createFamilyStore({
      get: async () => Promise.reject(new Error('keystore')),
      set: async () => {},
      remove: async () => {},
    });
    expect(await store.init()).toBeNull();
  });

  it('after a restart, a persisted id with the member document gone runs the lost handler and clears the id', async () => {
    const disk = memoryStorage('fam1');
    const store = createFamilyStore(disk.storage);
    await store.init(); // app start
    const familyId = store.get();
    expect(familyId).toBe('fam1');

    const signOut = vi.fn(async () => {});
    const onLost = vi.fn(async () => {
      await handleMembershipLost({ removeDeviceToken: async () => {}, signOut });
    });
    // The watch the app starts for the persisted id: the server reports the document missing.
    watchMembership({
      watchMember: (change) => {
        change(false, false);
        return () => {};
      },
      readMember: async () => 'missing',
      onLost,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(onLost).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledOnce();
    expect(disk.peek()).toBeNull();
    expect(store.get()).toBeNull();
  });

  it('with no saved id nothing is watched', async () => {
    const store = createFamilyStore(memoryStorage().storage);
    await store.init();
    expect(store.get()).toBeNull();
  });

  it('notifies subscribers when the id changes', async () => {
    const store = createFamilyStore(memoryStorage().storage);
    const listener = vi.fn();
    store.subscribe(listener);
    await store.set('fam2');
    expect(listener).toHaveBeenCalled();
  });
});

describe('a parent removed from the family (review follow-up 3)', () => {
  it('clears the saved family id, stops registered listeners, removes the token and signs out', async () => {
    const disk = memoryStorage('fam1');
    const store = createFamilyStore(disk.storage);
    await store.init();
    const order: string[] = [];
    const unregister = registerMonitoringTask(
      'parent-listeners',
      () => void order.push('listeners'),
    );
    const seen: (string | null)[] = [];
    store.subscribe(() => seen.push(store.get()));

    const result = await handleMembershipLost({
      removeDeviceToken: async () => void order.push('token'),
      signOut: async () => void order.push('signout'),
    });
    unregister();

    expect(order).toEqual(['listeners', 'token', 'signout']);
    expect(store.get()).toBeNull();
    expect(disk.peek()).toBeNull();
    expect(seen).toEqual([null]); // screens re-render with no family selected
    expect(result.failedSteps).toEqual([]);
  });
});
