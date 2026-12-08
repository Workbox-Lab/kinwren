import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PERMISSIONS,
  checkPermissions,
  findTrackedSecrets,
  parseManifestPermissions,
} from './android-policy.mjs';

describe('permission allow-list', () => {
  it('accepts the allowed permissions', () => {
    expect(checkPermissions(ALLOWED_PERMISSIONS)).toEqual([]);
  });
  it.each([
    'android.permission.RECORD_AUDIO',
    'android.permission.CAMERA',
    'android.permission.SEND_SMS',
    'android.permission.READ_SMS',
    'android.permission.RECEIVE_SMS',
    'android.permission.BIND_ACCESSIBILITY_SERVICE',
    'android.permission.BIND_VPN_SERVICE',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.PACKAGE_USAGE_STATS',
  ])('rejects %s', (p) => {
    expect(checkPermissions([p]).length).toBe(1);
  });
});

describe('manifest parsing', () => {
  it('ignores removals and reads requests', () => {
    const xml = `
      <uses-permission android:name="android.permission.INTERNET"/>
      <uses-permission android:name="android.permission.CAMERA" tools:node="remove"/>
      <uses-permission android:name="android.permission.RECORD_AUDIO"/>`;
    expect(parseManifestPermissions(xml)).toEqual([
      'android.permission.INTERNET',
      'android.permission.RECORD_AUDIO',
    ]);
  });
});

describe('tracked secrets', () => {
  it('flags credentials and passes examples', () => {
    expect(
      findTrackedSecrets([
        'google-services.json',
        'apps/parent/google-services.json',
        'GoogleService-Info.plist',
        'keys/my-app-adminsdk-abc.json',
        '.env',
        '.env.local',
        '.firebaserc',
        'a/release.keystore',
      ]).length,
    ).toBe(8);
    expect(
      findTrackedSecrets(['.env.example', '.firebaserc.example', 'google-services.example.json']),
    ).toEqual([]);
  });
});
