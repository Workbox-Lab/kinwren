import { onAuthStateChanged } from '@react-native-firebase/auth';
import { useEffect, useState } from 'react';
import { auth } from './firebase';
import { useFamilySession, useFamilySessionLoaded } from './familySession';
import { handleSignOut } from './membership';
import { childRoute, type ChildRoute, type ChildUser } from './childSession';

/** Child app. Follows Firebase Auth and returns the signed-in user once Auth has reported. */
export function useAuthUser(): { authReady: boolean; user: ChildUser | null } {
  const [state, setState] = useState<{ authReady: boolean; user: ChildUser | null }>({
    authReady: false,
    user: null,
  });
  useEffect(
    () =>
      onAuthStateChanged(auth(), (u) =>
        setState({ authReady: true, user: u ? { uid: u.uid, isAnonymous: u.isAnonymous } : null }),
      ),
    [],
  );
  return state;
}

/** Which part of the child app may be shown. `removedMessage` comes from useMembershipGuard. */
export function useChildRoute(removedMessage: string | null): ChildRoute {
  const { authReady, user } = useAuthUser();
  return childRoute({
    authReady,
    familyIdLoaded: useFamilySessionLoaded(),
    user,
    familyId: useFamilySession(),
    removedMessage,
  });
}

/**
 * "Enter a new code" from the signed-out state: stops monitoring tasks and clears the saved family
 * id and sharing guard, the same clearing path as removal. There is no user, so no token to remove
 * and nothing to sign out of.
 */
export const forgetFamilyOnThisPhone = () =>
  handleSignOut({ removeDeviceToken: async () => {}, signOut: async () => {} });
