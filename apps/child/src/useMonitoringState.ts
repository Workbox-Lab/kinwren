import {
  accountCapability,
  useAuthUser,
  useFamilySession,
  type CapabilityId,
  type CapabilityState,
} from '@kinwren/shared';
import { useEffect, useState } from 'react';
import { PermissionsAndroid } from 'react-native';
import { useLocationSharing } from './useLocationSharing';

/**
 * Reads the real state on this phone. The account line is on only when signed in and paired.
 * Planned capabilities stay 'off'. The SOS and check-in lines are left for the SOS round.
 */
export function useMonitoringState(): Record<CapabilityId, CapabilityState> {
  const [notifications, setNotifications] = useState<CapabilityState>('off');
  const location = useLocationSharing().capability;
  const { user } = useAuthUser();
  const familyId = useFamilySession();
  useEffect(() => {
    PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS')
      .then((granted) => setNotifications(granted ? 'on' : 'off'))
      .catch(() => setNotifications('off'));
  }, []);
  return {
    // A loss clears the saved id, so a removed phone reads 'off' here too.
    account: accountCapability({ user, familyId, removedMessage: null }),
    pushToken: notifications,
    location,
    sos: 'off',
    checkIns: 'off',
    screenTime: 'off',
    appBlocking: 'off',
    familyChat: 'off',
  };
}
