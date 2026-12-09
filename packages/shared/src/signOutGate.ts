/**
 * "A sign-out is in progress" flag. The parent session's recovery step must not restore the saved
 * family id from the server while this is set, or it would write back the id that sign-out just
 * cleared and the next account on the phone would inherit it. No React or Firebase imports.
 * The flag is read at the moment of the write, so the result does not depend on timing.
 */
export interface SignOutGate {
  /** Call before handleSignOut, with the uid that is signing out. */
  begin: (uid: string) => void;
  /** Call from the auth listener with the current uid (or null). Clears the flag when it is not the uid that was signing out. */
  authChanged: (uid: string | null) => void;
  /** Clears the flag, for a sign-out that failed and left the user signed in. */
  cancel: () => void;
  active: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

export function createSignOutGate(): SignOutGate {
  let uid: string | null = null;
  const listeners = new Set<() => void>();
  const set = (next: string | null) => {
    if (next === uid) return;
    uid = next;
    listeners.forEach((l) => l());
  };
  return {
    begin: (who) => set(who),
    authChanged: (now) => {
      if (uid !== null && now !== uid) set(null);
    },
    cancel: () => set(null),
    active: () => uid !== null,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The one gate the parent app uses. */
export const signOutGate = createSignOutGate();

export interface RecoveryDeps {
  readPointers: () => Promise<{ familyId: string; joinedAt: number }[]>;
  save: (familyId: string) => Promise<void>;
  pick: (pointers: { familyId: string; joinedAt: number }[]) => string | null;
  /** The effect was cleaned up. */
  cancelled: () => boolean;
  gate: Pick<SignOutGate, 'active'>;
}

/**
 * The recovery step of useParentSession: read the pointers and restore the family id. The id is
 * saved only if, at the moment of saving, the effect is still current and no sign-out is running.
 * Returns what happened, so the hook can update its state and tests can check it.
 */
export async function runRecovery(deps: RecoveryDeps): Promise<'restored' | 'none' | 'skipped'> {
  const found = deps.pick(await deps.readPointers());
  if (deps.cancelled() || deps.gate.active()) return 'skipped';
  if (!found) return 'none';
  await deps.save(found);
  return 'restored';
}
