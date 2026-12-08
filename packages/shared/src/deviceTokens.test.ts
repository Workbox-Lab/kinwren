import { describe, expect, it, vi } from 'vitest';
import {
  deviceIdFromToken,
  registerDeviceToken,
  removeDeviceToken,
  watchTokenRefresh,
  type DeviceTokenDeps,
} from './deviceTokens';

const TOKEN = 'dQw4w9WgXcQ_abc-123:APA91bSecretPart';

function fake(overrides: Partial<DeviceTokenDeps> = {}) {
  let refresh: (t: string) => void = () => {};
  const deps = {
    getToken: vi.fn(async () => TOKEN),
    deleteToken: vi.fn(async () => {}),
    saveDevice: vi.fn(async () => {}),
    deleteDevice: vi.fn(async () => {}),
    onTokenRefresh: vi.fn((cb: (t: string) => void) => {
      refresh = cb;
      return () => {};
    }),
    now: () => 42,
    ...overrides,
  };
  return { deps: deps as DeviceTokenDeps, fire: (t: string) => refresh(t), mocks: deps };
}

describe('device token records', () => {
  it('uses the part before the colon as the record id, never the secret part', () => {
    expect(deviceIdFromToken(TOKEN)).toBe('dQw4w9WgXcQ_abc-123');
    expect(deviceIdFromToken(TOKEN)).not.toContain('APA91b');
    expect(() => deviceIdFromToken('x')).toThrow();
  });

  it('registers the current token', async () => {
    const { deps, mocks } = fake();
    expect(await registerDeviceToken(deps)).toBe('dQw4w9WgXcQ_abc-123');
    expect(mocks.saveDevice).toHaveBeenCalledWith('dQw4w9WgXcQ_abc-123', {
      fcmToken: TOKEN,
      updatedAt: 42,
    });
  });

  it('writes the refreshed token over the same record', () => {
    const { deps, fire, mocks } = fake();
    watchTokenRefresh(deps);
    fire('dQw4w9WgXcQ_abc-123:NewSecretPart');
    expect(mocks.saveDevice).toHaveBeenCalledWith('dQw4w9WgXcQ_abc-123', {
      fcmToken: 'dQw4w9WgXcQ_abc-123:NewSecretPart',
      updatedAt: 42,
    });
  });

  it('on sign-out deletes this phone record then invalidates the token', async () => {
    const order: string[] = [];
    const { deps } = fake({
      deleteDevice: async (id) => void order.push(`record:${id}`),
      deleteToken: async () => void order.push('token'),
    });
    await removeDeviceToken(deps);
    expect(order).toEqual(['record:dQw4w9WgXcQ_abc-123', 'token']);
  });

  it('still invalidates the token when the record delete fails, and reports the failure', async () => {
    const { deps, mocks } = fake({
      deleteDevice: vi.fn(async () => Promise.reject(new Error('denied'))),
    });
    await expect(removeDeviceToken(deps)).rejects.toThrow('denied');
    expect(mocks.deleteToken).toHaveBeenCalledOnce();
  });
});
