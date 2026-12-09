import { PermissionsAndroid } from 'react-native';
import type { NotificationPermission } from './notificationRouting';

const PERMISSION = 'android.permission.POST_NOTIFICATIONS' as const;

/** Whether this app may show notifications. Android before 13 always answers granted. */
export async function readNotificationPermission(): Promise<NotificationPermission> {
  try {
    return (await PermissionsAndroid.check(PERMISSION)) ? 'granted' : 'denied';
  } catch {
    return 'unknown';
  }
}

/** Shows the Android permission dialog. After two refusals Android answers never_ask_again. */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  try {
    const result = await PermissionsAndroid.request(PERMISSION);
    return result === PermissionsAndroid.RESULTS.GRANTED
      ? 'granted'
      : result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
        ? 'never_ask_again'
        : 'denied';
  } catch {
    return 'unknown';
  }
}
