import {
  bannerForMessage,
  onForegroundMessage,
  onNotificationOpened,
  readInitialNotification,
  readNotificationPermission,
  requestNotificationPermission,
  routeForNotification,
  useFamilySession,
  type Banner,
  type NotificationPermission,
} from '@kinwren/shared';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

/** The notification permission as Android says it now. Re-read when the app comes back to the front. */
export function useNotificationPermission() {
  const [state, setState] = useState<NotificationPermission>('unknown');
  const refresh = useCallback(() => {
    readNotificationPermission().then(setState);
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);
  const request = useCallback(async () => setState(await requestNotificationPermission()), []);
  const openSettings = useCallback(() => void Linking.openSettings(), []);
  return { state, request, openSettings };
}

function openAlerts() {
  router.navigate('/(tabs)/alerts');
}

/**
 * Parent app, mounted once while signed in to a family:
 * - asks for the notification permission once per launch when it is not granted,
 * - shows a banner for a push that arrives while the app is open (Android shows none then),
 * - sends a tap on a notification to the Alerts tab, from the background and from a closed app.
 * Only the Alerts tab opens: the alert itself is read from Firestore, never from the push.
 */
export function useParentNotifications(enabled: boolean) {
  const familyId = useFamilySession();
  const [banner, setBanner] = useState<Banner | null>(null);
  const asked = useRef(false);
  const handledInitial = useRef(false);

  useEffect(() => {
    if (!enabled || asked.current) return;
    asked.current = true;
    void readNotificationPermission().then((s) => {
      if (s !== 'granted') void requestNotificationPermission();
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !familyId) return;
    const stopMessage = onForegroundMessage((m) => setBanner(bannerForMessage(m, familyId)));
    const stopOpened = onNotificationOpened((m) => {
      if (routeForNotification(m.data, familyId)) openAlerts();
    });
    if (!handledInitial.current) {
      handledInitial.current = true;
      readInitialNotification()
        .then((m) => m && routeForNotification(m.data, familyId) && openAlerts())
        .catch((e) => console.warn('Initial notification read failed:', e));
    }
    return () => {
      stopMessage();
      stopOpened();
    };
  }, [enabled, familyId]);

  return {
    banner,
    dismiss: () => setBanner(null),
    open: () => {
      setBanner(null);
      openAlerts();
    },
  };
}
