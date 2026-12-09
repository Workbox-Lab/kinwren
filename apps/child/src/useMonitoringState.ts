import type { CapabilityId, CapabilityState } from '@kinwren/shared';
import { useEffect, useState } from 'react';
import { PermissionsAndroid } from 'react-native';
import { useLocationSharing } from './useLocationSharing';

/** Reads the real Android permission state on this phone. Planned capabilities stay 'off'. */
export function useMonitoringState(): Record<CapabilityId, CapabilityState> {
  const [notifications, setNotifications] = useState<CapabilityState>('off');
  const location = useLocationSharing().capability;
  useEffect(() => {
    PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS')
      .then((granted) => setNotifications(granted ? 'on' : 'off'))
      .catch(() => setNotifications('off'));
  }, []);
  return {
    account: 'on',
    pushToken: notifications,
    location,
    sos: 'off',
    checkIns: 'off',
    screenTime: 'off',
    appBlocking: 'off',
    familyChat: 'off',
  };
}
