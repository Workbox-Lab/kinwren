import { registerLocalStateCleaner, type FamilyStorage } from './membership';

/**
 * The family this child phone belongs to: in memory for the running app and saved through
 * FamilyStorage so it survives restarts. No React or Firebase imports, so it is unit-tested.
 */
export interface FamilyStore {
  /** Loads the saved id (null when none) and registers the cleaner the lost handler runs. */
  init: () => Promise<string | null>;
  get: () => string | null;
  set: (familyId: string | null) => Promise<void>;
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
    async set(familyId) {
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
