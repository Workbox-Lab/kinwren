import { onAuthStateChanged } from '@react-native-firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { removeDeviceToken } from './deviceTokens';
import { auth, deviceTokenDeps, readFamilyPointers, signOutUser } from './firebase';
import { setFamilySession, useFamilySession, useFamilySessionLoaded } from './familySession';
import { handleSignOut } from './membership';
import {
  parentRoute,
  pickRecoveredFamily,
  type ParentRoute,
  type SessionUser,
} from './parentSession';

/**
 * Parent app. Follows Firebase Auth, restores the family id from the recovery pointer when this
 * phone has none (reinstall, new phone), and returns which part of the app may be shown.
 */
export function useParentSession(): {
  route: ParentRoute;
  user: SessionUser | null;
  retry: () => void;
} {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const familyId = useFamilySession();
  const familyIdLoaded = useFamilySessionLoaded();
  const [recovery, setRecovery] = useState<{ uid: string; done: boolean; failed: boolean } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(
    () =>
      onAuthStateChanged(auth(), (u) => {
        setUser(
          u
            ? {
                uid: u.uid,
                isAnonymous: u.isAnonymous,
                providerIds: u.providerData.map((p) => p.providerId),
              }
            : null,
        );
        setAuthReady(true);
      }),
    [],
  );

  const uid = user && !user.isAnonymous && user.providerIds.includes('password') ? user.uid : null;
  useEffect(() => {
    if (!uid || !familyIdLoaded || familyId) {
      setRecovery(null);
      return;
    }
    let cancelled = false;
    setRecovery({ uid, done: false, failed: false });
    readFamilyPointers(uid)
      .then(async (pointers) => {
        if (cancelled) return;
        const found = pickRecoveredFamily(pointers);
        if (found) await setFamilySession(found);
        if (!cancelled) setRecovery({ uid, done: true, failed: false });
      })
      .catch(() => {
        if (!cancelled) setRecovery({ uid, done: true, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [uid, familyIdLoaded, familyId, attempt]);

  const mine = recovery && recovery.uid === uid ? recovery : null;
  const route = parentRoute({
    authReady,
    user,
    familyIdLoaded,
    familyId,
    recoveryDone: mine?.done ?? false,
    recoveryFailed: mine?.failed ?? false,
  });
  return { route, user, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Explicit sign-out and account switch. Uses the same clearing path as removal (handleSignOut). */
export function signOutAndClear(uid: string) {
  return handleSignOut({
    removeDeviceToken: () => removeDeviceToken(deviceTokenDeps(uid)),
    signOut: signOutUser,
  });
}
