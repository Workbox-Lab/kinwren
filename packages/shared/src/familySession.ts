import { useSyncExternalStore } from 'react';
import { createFamilyStore, type FamilyStore } from './familyStore';
import { redeemPairingCode } from './firebase';
import type { FamilyStorage } from './membership';
import type { RedeemPairingCodeRequest } from './schema';

let store: FamilyStore | undefined;
let loaded = false;
const waiting = new Set<() => void>();

/** Call once at app start with the app's storage. Loads the saved family id. */
export async function initFamilySession(storage: FamilyStorage) {
  store = createFamilyStore(storage);
  store.subscribe(() => waiting.forEach((l) => l()));
  await store.init();
  loaded = true;
  waiting.forEach((l) => l());
}

/** False until the saved family id has been read from this phone. */
export function useFamilySessionLoaded(): boolean {
  return useSyncExternalStore(
    (listener) => {
      waiting.add(listener);
      return () => void waiting.delete(listener);
    },
    () => loaded,
  );
}

export const setFamilySession = (familyId: string | null, options?: { saveFirst?: boolean }) =>
  store?.set(familyId, options) ?? Promise.resolve();

export function useFamilySession(): string | null {
  return useSyncExternalStore(
    (listener) => {
      waiting.add(listener);
      return () => void waiting.delete(listener);
    },
    () => store?.get() ?? null,
  );
}

/** Child app: redeem the code typed on this phone and remember the family. */
export async function pairChild(request: RedeemPairingCodeRequest) {
  const result = await redeemPairingCode(request);
  await setFamilySession(result.familyId);
  return result;
}
