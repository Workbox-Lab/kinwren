import { useSyncExternalStore } from 'react';
import { redeemPairingCode } from './firebase';
import type { RedeemPairingCodeRequest } from './schema';

/**
 * The family this child phone belongs to, for the running session.
 * shortcut: in memory only. Persisting it across restarts needs a storage dependency and comes
 * with the pairing screens. Until then the membership guard covers only the running session.
 */
let current: string | null = null;
const listeners = new Set<() => void>();

export function setFamilySession(familyId: string | null) {
  current = familyId;
  listeners.forEach((l) => l());
}

export function useFamilySession(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => current,
  );
}

/** Child app: redeem the code typed on this phone and remember the family for this session. */
export async function pairChild(request: RedeemPairingCodeRequest) {
  const result = await redeemPairingCode(request);
  setFamilySession(result.familyId);
  return result;
}
