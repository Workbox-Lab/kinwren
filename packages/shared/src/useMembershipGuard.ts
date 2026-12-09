import { onAuthStateChanged } from '@react-native-firebase/auth';
import { useEffect, useState } from 'react';
import { removeDeviceToken } from './deviceTokens';
import { auth, deviceTokenDeps, memberWatch, readMemberFromServer, signOutUser } from './firebase';
import { onceMembershipLost, watchMembership } from './membership';

/**
 * Child app. While a saved `familyId` exists and a user is signed in, watches this phone's member
 * document, including right after an app start (the id is loaded from storage by
 * initFamilySession). When the server says the document is gone, or refuses access and a server
 * read confirms it, stops monitoring tasks, clears local family state (including the saved id),
 * removes the notification token, signs out, and returns a plain message to show. `dismiss`
 * clears the message so the app can go back to its sign-in or code screen.
 */
export function useMembershipGuard(
  familyId: string | null,
  removedMessage?: string,
): { message: string | null; dismiss: () => void } {
  const [message, setMessage] = useState<string | null>(null);
  // Firebase Auth restores the user a moment after start, so wait for it instead of reading once.
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => onAuthStateChanged(auth(), (user) => setUid(user?.uid ?? null)), []);

  useEffect(() => {
    if (!familyId || !uid) return;
    const lost = onceMembershipLost(
      { removeDeviceToken: () => removeDeviceToken(deviceTokenDeps(uid)), signOut: signOutUser },
      setMessage,
      removedMessage,
    );
    return watchMembership({
      watchMember: memberWatch(familyId, uid),
      readMember: () => readMemberFromServer(familyId, uid),
      onLost: lost,
    });
  }, [familyId, uid]);
  return { message, dismiss: () => setMessage(null) };
}
