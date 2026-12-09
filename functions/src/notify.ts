import type { Firestore } from 'firebase-admin/firestore';
import type { PlaceAlert } from './location';

/** The part of firebase-admin messaging used here, so tests can pass a fake. */
export interface MessagingLike {
  sendEachForMulticast(message: {
    tokens: string[];
    notification: { title: string; body: string };
    data: Record<string, string>;
    android: { priority: 'high'; ttl: number; notification?: { channelId: string } };
  }): Promise<{ responses: { success: boolean; error?: { code?: string } }[] }>;
}

/** FCM error codes that mean the token will never work again. The record is deleted. */
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** FCM accepts 500 tokens per multicast. A family never gets near this; the cap is a bound. */
const MAX_TOKENS = 500;

export function alertText(alert: PlaceAlert): { title: string; body: string } {
  const verb = alert.kind === 'arrive' ? 'arrived at' : 'left';
  return {
    title: `${alert.childName} ${verb} ${alert.placeName}`,
    body: alert.late
      ? 'Reported late: the phone sent this some time after it happened. Place alerts are best effort.'
      : 'Place alerts are best effort and can arrive late or be missed.',
  };
}

export interface NotifyResult {
  tokens: number;
  sent: number;
  failed: number;
  pruned: number;
}

/** What to push to parents. `channelId` is set for SOS and pick-up only. */
export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
  channelId?: string;
  ttlMs?: number;
}

/**
 * Sends one place alert to every notification token of every parent in the family. FCM accepting a
 * message does not mean the phone showed it, so callers must not treat `sent` as "a parent saw it".
 * Tokens FCM reports as dead are deleted. Never throws: the alert document is already stored.
 */
export function notifyParents(
  db: Firestore,
  messaging: MessagingLike,
  familyId: string,
  alertId: string,
  alert: PlaceAlert,
): Promise<NotifyResult> {
  return pushToParents(db, messaging, familyId, {
    ...alertText(alert),
    data: { type: 'place', familyId, alertId, kind: alert.kind, at: String(alert.at) },
  });
}

/** The shared sender: every parent device token, dead tokens pruned, never throws. */
export async function pushToParents(
  db: Firestore,
  messaging: MessagingLike,
  familyId: string,
  message: PushMessage,
): Promise<NotifyResult> {
  const result: NotifyResult = { tokens: 0, sent: 0, failed: 0, pruned: 0 };
  try {
    const parents = await db
      .collection(`families/${familyId}/members`)
      .where('role', '==', 'parent')
      .get();
    const records: { token: string; ref: FirebaseFirestore.DocumentReference }[] = [];
    for (const parent of parents.docs) {
      const devices = await db.collection(`users/${parent.id}/devices`).get();
      for (const d of devices.docs) {
        const token = d.get('fcmToken');
        if (typeof token === 'string' && token) records.push({ token, ref: d.ref });
      }
    }
    const batch = records.slice(0, MAX_TOKENS);
    result.tokens = batch.length;
    if (batch.length === 0) return result;

    const response = await messaging.sendEachForMulticast({
      tokens: batch.map((r) => r.token),
      notification: { title: message.title, body: message.body },
      data: message.data,
      android: {
        priority: 'high',
        ttl: message.ttlMs ?? 60 * 60 * 1000,
        ...(message.channelId ? { notification: { channelId: message.channelId } } : {}),
      },
    });
    for (const [i, r] of response.responses.entries()) {
      if (r.success) result.sent++;
      else {
        result.failed++;
        if (r.error?.code && DEAD_TOKEN_CODES.has(r.error.code)) {
          await batch[i]!.ref.delete();
          result.pruned++;
        }
      }
    }
  } catch (error) {
    console.error('Parent notification failed:', error);
  }
  return result;
}
