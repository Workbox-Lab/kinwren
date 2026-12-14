/**
 * Single registry of everything Kinwren can observe or do on a child's device.
 * The child transparency card, docs/PRODUCT.md and the permission checks all derive from it,
 * so nothing can be collected without being listed here and shown to the child.
 */

export type CapabilityId =
  | 'account'
  | 'pushToken'
  | 'location'
  | 'sos'
  | 'checkIns'
  | 'screenTime'
  | 'appBlocking'
  | 'familyChat';

export type Availability = 'built' | 'planned';

export interface Capability {
  id: CapabilityId;
  /** Short name shown to the child. */
  title: string;
  /** Plain-language sentence for the child: what happens and who sees it. */
  childText: string;
  /** Who can see the data this produces. */
  visibleTo: 'child-and-parents' | 'parents-only';
  /** Android permission this needs, or null. */
  androidPermission: string | null;
  /** 'built' means the data flow exists in this version. */
  availability: Availability;
}

export const CAPABILITIES: readonly Capability[] = [
  {
    id: 'account',
    title: 'Your account',
    childText:
      'Your name and your family membership are stored so your parents can add you to the family.',
    visibleTo: 'child-and-parents',
    androidPermission: null,
    availability: 'built',
  },
  {
    id: 'pushToken',
    title: 'Notifications',
    childText:
      'This phone gets a notification address from Google (Firebase Cloud Messaging) so the app can notify you.',
    visibleTo: 'child-and-parents',
    androidPermission: 'android.permission.POST_NOTIFICATIONS',
    availability: 'built',
  },
  {
    id: 'location',
    title: 'Location',
    childText:
      'Your parents can see where this phone is, how fast it is moving and its battery level, even when the app is closed. There is no pause button. A parent can stop it by removing this phone from the family. A notification shows while it is on.',
    visibleTo: 'child-and-parents',
    androidPermission: 'android.permission.ACCESS_FINE_LOCATION',
    availability: 'built',
  },
  {
    id: 'sos',
    title: 'SOS button',
    childText:
      'Hold the SOS button for 2 seconds, then you have 5 seconds to cancel. It stores an alert for your parents and sends a push to their phones when it can. It is best effort, needs mobile data or Wi-Fi, and does not call emergency services. Nothing is sent unless you hold it.',
    visibleTo: 'child-and-parents',
    androidPermission: null,
    availability: 'built',
  },
  {
    id: 'checkIns',
    title: "Check-ins (I'm OK, Pick me up)",
    childText:
      "I'm OK is stored for your parents to see and sends no push. Pick me up is stored and sends a push to their phones. Both are best effort and are sent only when you tap them.",
    visibleTo: 'child-and-parents',
    androidPermission: null,
    availability: 'built',
  },
  {
    id: 'screenTime',
    title: 'Screen time',
    childText: 'Your parents will see how long you use apps on this phone. Not built yet.',
    visibleTo: 'parents-only',
    androidPermission: 'android.permission.PACKAGE_USAGE_STATS',
    availability: 'planned',
  },
  {
    id: 'appBlocking',
    title: 'App limits',
    childText: 'Your parents will be able to limit or block apps. You will see when a limit is on.',
    visibleTo: 'child-and-parents',
    androidPermission: null,
    availability: 'planned',
  },
  {
    id: 'familyChat',
    title: 'Family chat',
    childText: 'Messages in the family chat are visible to the family members in that chat.',
    visibleTo: 'child-and-parents',
    androidPermission: null,
    availability: 'planned',
  },
];

export function describeCapability(
  capability: Capability,
  state: 'not_available' | 'off' | 'on',
): string {
  if (capability.availability === 'planned') return 'Not in this version';
  return state === 'on' ? 'On' : 'Off';
}
