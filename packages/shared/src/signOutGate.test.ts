import { describe, expect, it, vi } from 'vitest';
import { createFamilyStore } from './familyStore';
import { handleSignOut } from './membership';
import { createSignOutGate, runRecovery } from './signOutGate';

const pointers = [{ familyId: 'old-family', joinedAt: 1 }];
const pick = (p: typeof pointers) => p[0]?.familyId ?? null;

describe('sign-out gate', () => {
  it('is active from begin until the auth state moves off that uid', () => {
    const gate = createSignOutGate();
    expect(gate.active()).toBe(false);
    gate.begin('mum');
    gate.authChanged('mum'); // same user still signed in
    expect(gate.active()).toBe(true);
    gate.authChanged(null);
    expect(gate.active()).toBe(false);
  });
  it('clears when another account signs in, and on cancel', () => {
    const gate = createSignOutGate();
    gate.begin('mum');
    gate.authChanged('dad');
    expect(gate.active()).toBe(false);
    gate.begin('mum');
    gate.cancel();
    expect(gate.active()).toBe(false);
  });
  it('tells listeners when it changes', () => {
    const gate = createSignOutGate();
    const l = vi.fn();
    gate.subscribe(l);
    gate.begin('mum');
    gate.cancel();
    expect(l).toHaveBeenCalledTimes(2);
  });
});

describe('runRecovery (the recovery step of useParentSession)', () => {
  it('restores the family id when nothing is signing out', async () => {
    const save = vi.fn(async () => {});
    const gate = createSignOutGate();
    await expect(
      runRecovery({ readPointers: async () => pointers, save, pick, cancelled: () => false, gate }),
    ).resolves.toBe('restored');
    expect(save).toHaveBeenCalledWith('old-family');
  });

  it('does not save when a sign-out starts while the pointer read is in flight (MF-1)', async () => {
    const gate = createSignOutGate();
    const save = vi.fn(async () => {});
    let release: () => void = () => {};
    const read = new Promise<typeof pointers>((resolve) => {
      release = () => resolve(pointers);
    });
    const running = runRecovery({
      readPointers: () => read,
      save,
      pick,
      cancelled: () => false,
      gate,
    });
    gate.begin('mum'); // sign-out begins, effect cleanup has not run yet
    release(); // the read answers anyway
    await expect(running).resolves.toBe('skipped');
    expect(save).not.toHaveBeenCalled();
  });

  it('does not save when the effect was cleaned up', async () => {
    const save = vi.fn(async () => {});
    await expect(
      runRecovery({
        readPointers: async () => pointers,
        save,
        pick,
        cancelled: () => true,
        gate: createSignOutGate(),
      }),
    ).resolves.toBe('skipped');
    expect(save).not.toHaveBeenCalled();
  });

  it('full sequence: after sign-out the saved family id stays empty for the next account', async () => {
    const saved: { id: string | null } = { id: 'old-family' };
    const store = createFamilyStore({
      get: async () => saved.id,
      set: async (id) => void (saved.id = id),
      remove: async () => void (saved.id = null),
    });
    await store.init();
    const gate = createSignOutGate();
    // Recovery is already reading the pointer when the parent taps Sign out.
    let release: () => void = () => {};
    const read = new Promise<typeof pointers>((r) => (release = () => r(pointers)));
    const recovery = runRecovery({
      readPointers: () => read,
      save: store.set,
      pick,
      cancelled: () => false,
      gate,
    });
    gate.begin('mum');
    const signOut = handleSignOut({
      removeDeviceToken: async () => {
        release(); // the pointer read answers while the token is being removed
        await recovery;
      },
      signOut: async () => gate.authChanged(null),
    });
    await signOut;
    expect(store.get()).toBeNull();
    expect(saved.id).toBeNull();
    expect(gate.active()).toBe(false);
  });

  it('without the gate the same sequence leaks the id (what the gate prevents)', async () => {
    const store = createFamilyStore({
      get: async () => 'old-family',
      set: async () => {},
      remove: async () => {},
    });
    await store.init();
    let release: () => void = () => {};
    const read = new Promise<typeof pointers>((r) => (release = () => r(pointers)));
    const recovery = runRecovery({
      readPointers: () => read,
      save: store.set,
      pick,
      cancelled: () => false,
      gate: { active: () => false },
    });
    await handleSignOut({
      removeDeviceToken: async () => {
        release();
        await recovery;
      },
      signOut: async () => {},
    });
    expect(store.get()).toBe('old-family');
  });
});
