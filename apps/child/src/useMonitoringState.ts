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
 * The SOS and check-in lines follow the account line: the buttons exist while this phone is
 * signed in and paired. Planned capabilities stay 'off'.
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
  const account = accountCapability({ user, familyId, removedMessage: null });
  return {
    // A loss clears the saved id, so a removed phone reads 'off' here too.
    account,
    pushToken: notifications,
    location,
    // Available on this phone: signed in, paired and not removed. It says nothing about sending.
    sos: account,
    checkIns: account,
    screenTime: 'off',
    appBlocking: 'off',
    familyChat: 'off',
  };
}
