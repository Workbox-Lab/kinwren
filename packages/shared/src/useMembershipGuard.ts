import { useEffect, useState } from 'react';
import { auth, deviceTokenDeps, memberWatch, signOutUser } from './firebase';
import { removeDeviceToken } from './deviceTokens';
import { onceMembershipLost, watchMembership } from './membership';

/**
 * Child app. While `familyId` is set, watches this phone's member document. When it disappears or
 * reads are refused, stops monitoring tasks, clears local family state, removes the notification
 * token, signs out, and returns a plain message to show.
 *
 * Not built yet: remembering `familyId` across app restarts (needs a storage dependency, to be
 * added with the pairing screens). Until then the guard only covers the running session.
 */
export function useMembershipGuard(familyId: string | null): string | null {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!familyId || !uid) return;
    const lost = onceMembershipLost(
      { removeDeviceToken: () => removeDeviceToken(deviceTokenDeps(uid)), signOut: signOutUser },
      setMessage,
    );
    return watchMembership({ watchMember: memberWatch(familyId, uid), onLost: lost });
  }, [familyId]);
  return message;
}
