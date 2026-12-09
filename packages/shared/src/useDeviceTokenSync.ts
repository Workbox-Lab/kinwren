import { onAuthStateChanged } from '@react-native-firebase/auth';
import { useEffect } from 'react';
import { auth, deviceTokenDeps } from './firebase';
import { registerDeviceToken, watchTokenRefresh } from './deviceTokens';

/**
 * Keeps this phone's notification token record current for whoever is signed in: saves it after
 * sign-in, rewrites it when Google rotates the token. Removal on sign-out is signOutAndClear
 * (the record delete needs the user to still be signed in).
 * Nothing is sent to this token in this version.
 */
export function useDeviceTokenSync() {
  useEffect(() => {
    let uid: string | null = null;
    let stopRefresh: (() => void) | undefined;
    const unsubscribe = onAuthStateChanged(auth(), (user) => {
      stopRefresh?.();
      stopRefresh = undefined;
      uid = user?.uid ?? null;
      if (uid) {
        const deps = deviceTokenDeps(uid);
        registerDeviceToken(deps).catch((e) => console.warn('Token register failed:', e));
        stopRefresh = watchTokenRefresh(deps);
      }
    });
    return () => {
      stopRefresh?.();
      unsubscribe();
    };
  }, []);
}
