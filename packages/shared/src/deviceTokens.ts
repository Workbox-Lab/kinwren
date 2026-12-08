/**
 * Notification token records at users/{uid}/devices/{deviceId}. No Firebase imports, so the logic
 * is unit-tested. firebase.ts supplies the real calls. This round only stores and removes tokens;
 * nothing sends a notification yet.
 */

export interface DeviceTokenDeps {
  getToken: () => Promise<string>;
  /** Invalidates the token on this install, so a copy of it stops working. */
  deleteToken: () => Promise<void>;
  saveDevice: (deviceId: string, record: { fcmToken: string; updatedAt: number }) => Promise<void>;
  deleteDevice: (deviceId: string) => Promise<void>;
  /** Calls back with each new token. Returns the unsubscribe function. */
  onTokenRefresh: (callback: (token: string) => void) => () => void;
  now: () => number;
}

/**
 * One record per install. FCM tokens look like `<installation id>:<secret>` and the first part
 * normally survives a refresh, so a refresh overwrites the record instead of adding another.
 * shortcut: relies on that token format, which Google does not document. If a refresh ever changes
 * the prefix, the old record is left behind until the sending function prunes it
 * (messaging/registration-token-not-registered). Verify on a real device.
 */
export function deviceIdFromToken(token: string): string {
  const prefix = token.split(':')[0] ?? '';
  const id = /^[A-Za-z0-9_-]{8,64}$/.test(prefix)
    ? prefix
    : token.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (id.length < 8) throw new Error('Unusable notification token.');
  return id;
}

export async function registerDeviceToken(deps: DeviceTokenDeps): Promise<string> {
  const token = await deps.getToken();
  const deviceId = deviceIdFromToken(token);
  await deps.saveDevice(deviceId, { fcmToken: token, updatedAt: deps.now() });
  return deviceId;
}

/** Parent (and child) apps keep the stored token current when Google rotates it. */
export function watchTokenRefresh(deps: DeviceTokenDeps): () => void {
  return deps.onTokenRefresh((token) => {
    void deps.saveDevice(deviceIdFromToken(token), { fcmToken: token, updatedAt: deps.now() });
  });
}

/**
 * Sign-out and removal: delete this phone's record first (needs the signed-in user), then the
 * token itself. If the record delete fails the token is still invalidated, which is what matters.
 * Other phones of the same user keep their records.
 */
export async function removeDeviceToken(deps: DeviceTokenDeps): Promise<void> {
  let failure: unknown;
  try {
    await deps.deleteDevice(deviceIdFromToken(await deps.getToken()));
  } catch (error) {
    failure = error;
  }
  await deps.deleteToken();
  if (failure) throw failure;
}
