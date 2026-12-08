import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PERMISSIONS,
  APPS,
  checkPermissions,
  findTrackedSecrets,
  parseManifestPermissions,
} from './android-policy.mjs';

const LOCATION_AND_FGS = [
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_LOCATION',
];

describe('permission allow-list', () => {
  it.each(APPS)('accepts the allowed %s permissions', (app) => {
    expect(checkPermissions(ALLOWED_PERMISSIONS[app], app)).toEqual([]);
  });
  it('has one list per app and nothing else', () => {
    expect([...APPS].sort()).toEqual(['child', 'parent']);
  });
  it('throws for an unknown app instead of passing everything', () => {
    expect(() => checkPermissions([], 'tablet')).toThrow(/Unknown app/);
    expect(() => checkPermissions([])).toThrow(/Unknown app/);
  });
  it('the parent app gets no location or foreground-service permission', () => {
    expect(ALLOWED_PERMISSIONS.parent.filter((p) => /LOCATION|FOREGROUND_SERVICE/.test(p))).toEqual(
      [],
    );
    for (const p of LOCATION_AND_FGS) {
      const problems = checkPermissions([p], 'parent');
      expect(problems, p).toHaveLength(1);
      expect(problems[0]).toMatch(/parent app only reads/);
    }
  });
  it('the child app does not have location or foreground-service permission yet', () => {
    for (const p of LOCATION_AND_FGS) expect(checkPermissions([p], 'child'), p).toHaveLength(1);
  });
  it('a permission added to the child list does not leak into the parent list', () => {
    expect(ALLOWED_PERMISSIONS.parent).not.toBe(ALLOWED_PERMISSIONS.child);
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
  ])('rejects %s in both apps', (p) => {
    expect(checkPermissions([p], 'parent').length).toBe(1);
    expect(checkPermissions([p], 'child').length).toBe(1);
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
