import { registerLocalStateCleaner, type FamilyStorage } from './membership';

/**
 * The family this child phone belongs to: in memory for the running app and saved through
 * FamilyStorage so it survives restarts. No React or Firebase imports, so it is unit-tested.
 */
export interface FamilyStore {
  /** Loads the saved id (null when none) and registers the cleaner the lost handler runs. */
  init: () => Promise<string | null>;
  get: () => string | null;
  /**
   * Sets the id. By default it is published first and then saved (the parent app relies on this:
   * the id is also kept on the server). With `{ saveFirst: true }` a non-null id is saved first and
   * published only when the save worked, so a failed save throws and leaves the old state. Null
   * is always published first, so a removal stops sharing even when the delete fails.
   */
  set: (familyId: string | null, options?: { saveFirst?: boolean }) => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

export function createFamilyStore(storage: FamilyStorage): FamilyStore {
  let current: string | null = null;
  const listeners = new Set<() => void>();
  const publish = (id: string | null) => {
    current = id;
    listeners.forEach((l) => l());
  };
  const store: FamilyStore = {
    async init() {
      registerLocalStateCleaner('familyId', () => store.set(null));
      publish(await storage.get().catch(() => null));
      return current;
    },
    get: () => current,
    async set(familyId, options) {
      if (familyId && options?.saveFirst) {
        await storage.set(familyId);
        publish(familyId);
        return;
      }
      publish(familyId);
      if (familyId) await storage.set(familyId);
      else await storage.remove();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return store;
}
