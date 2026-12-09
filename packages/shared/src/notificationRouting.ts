import type { AlertType } from './schema';

// Parent notifications: what a push means for the app. Pure, so the foreground banner, the tap
// route and the permission wording are tested without a phone.

/** The data keys the server puts in every parent push (functions/src/notify.ts, signals.ts). */
export interface PushData {
  type?: string;
  familyId?: string;
  alertId?: string;
}

const PUSH_TYPES: readonly AlertType[] = ['place', 'sos', 'pickup'];

export interface NotificationRoute {
  /** The Alerts tab. Every parent push opens it. */
  tab: 'alerts';
  alertId: string | null;
  type: AlertType;
}

/**
 * Where a tapped notification goes. Returns null for anything that is not a Kinwren alert push
 * or that names another family than the one this parent is signed in to.
 */
export function routeForNotification(
  data: Record<string, unknown> | undefined | null,
  currentFamilyId: string | null,
): NotificationRoute | null {
  if (!data) return null;
  const type = data.type;
  if (typeof type !== 'string' || !PUSH_TYPES.includes(type as AlertType)) return null;
  const familyId = data.familyId;
  if (typeof familyId !== 'string' || familyId !== currentFamilyId) return null;
  return {
    tab: 'alerts',
    alertId: typeof data.alertId === 'string' ? data.alertId : null,
    type: type as AlertType,
  };
}

export interface Banner {
  title: string;
  body: string;
  route: NotificationRoute;
  /** SOS and pick-up use the urgent look. */
  urgent: boolean;
}

/** A push that arrives while the app is open is not shown by Android, so the app shows a banner. */
export function bannerForMessage(
  message: { notification?: { title?: string; body?: string }; data?: Record<string, unknown> },
  currentFamilyId: string | null,
): Banner | null {
  const route = routeForNotification(message.data, currentFamilyId);
  const title = message.notification?.title;
  if (!route || !title) return null;
  return {
    title,
    body: message.notification?.body ?? '',
    route,
    urgent: route.type !== 'place',
  };
}

export type NotificationPermission = 'granted' | 'denied' | 'never_ask_again' | 'unknown';

export interface PermissionView {
  on: boolean;
  title: string;
  body: string;
  /** What the button does: ask again, open Android settings, or nothing. */
  action: 'request' | 'open_settings' | null;
  actionLabel: string | null;
}

/** Android 13 and later ask once or twice, then only Settings can turn notifications on. */
export function permissionView(state: NotificationPermission): PermissionView {
  switch (state) {
    case 'granted':
      return {
        on: true,
        title: 'Notifications are on',
        body: 'Alerts can show on this phone. Android settings can still mute them, and they can arrive late or be missed.',
        action: null,
        actionLabel: null,
      };
    case 'never_ask_again':
      return {
        on: false,
        title: 'Notifications are off',
        body: 'SOS and pick-up alerts will not pop up on this phone. Turn notifications on in Android settings. Until then, open the Alerts tab to check.',
        action: 'open_settings',
        actionLabel: 'Open Android settings',
      };
    default:
      return {
        on: false,
        title: 'Notifications are off',
        body: 'SOS and pick-up alerts will not pop up on this phone. Allow notifications so a parent sees them quickly.',
        action: 'request',
        actionLabel: 'Allow notifications',
      };
  }
}
