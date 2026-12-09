import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PERMISSIONS,
  APPS,
  CHILD_LOCATION,
  checkChildLocationConfig,
  checkParentHasNoLocation,
  checkSosChannel,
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
  it('the child app is allowed exactly the location and foreground-service permissions', () => {
    expect([...CHILD_LOCATION].sort()).toEqual([...LOCATION_AND_FGS].sort());
    for (const p of LOCATION_AND_FGS) expect(checkPermissions([p], 'child'), p).toEqual([]);
  });
  it('the child app gets no other location-adjacent permission', () => {
    for (const p of [
      'android.permission.ACTIVITY_RECOGNITION',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      'android.permission.FOREGROUND_SERVICE_CAMERA',
      'android.permission.ACCESS_MEDIA_LOCATION',
    ]) {
      expect(checkPermissions([p], 'child'), p).toHaveLength(1);
    }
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

describe('child location configuration (disclosure basics)', () => {
  const good = {
    plugins: [
      ['expo-build-properties', { android: { minSdkVersion: 26, targetSdkVersion: 36 } }],
      [
        'expo-location',
        { isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true },
      ],
    ],
  };
  it('accepts the shipped shape', () => {
    expect(checkChildLocationConfig(good)).toEqual([]);
  });
  it('requires the plugin with background location and the foreground service', () => {
    expect(checkChildLocationConfig({ plugins: [good.plugins[0]] })).toEqual([
      'expo-location plugin is missing',
    ]);
    const off = { plugins: [good.plugins[0], ['expo-location', {}]] };
    expect(checkChildLocationConfig(off)).toHaveLength(2);
  });
  it('requires minimum Android versions', () => {
    const low = {
      plugins: [
        ['expo-build-properties', { android: { minSdkVersion: 23, targetSdkVersion: 30 } }],
        good.plugins[1],
      ],
    };
    expect(checkChildLocationConfig(low)).toHaveLength(2);
    expect(checkChildLocationConfig({ plugins: [good.plugins[1]] })).toHaveLength(2);
  });
  it('the parent app may not use the location or task-manager plugins', () => {
    expect(checkParentHasNoLocation({ plugins: ['expo-router'] })).toEqual([]);
    expect(checkParentHasNoLocation({ plugins: [['expo-location', {}]] })).toHaveLength(1);
    expect(checkParentHasNoLocation({ plugins: ['expo-task-manager'] })).toHaveLength(1);
  });
});

describe('SOS notification channel (parent app)', () => {
  const require = createRequire(import.meta.url);
  const plugin = require('../apps/parent/plugins/withSosChannel.js');
  const main = `class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
  }
}
`;
  it('the plugin adds the channel once, before onConfigurationChanged, with high importance', () => {
    const out = plugin.addChannel(main);
    expect(out).toContain('createKinwrenAlertChannel()\n    loadReactNative');
    expect(out).toContain(`"${plugin.CHANNEL_ID}"`);
    expect(out).toContain('IMPORTANCE_HIGH');
    expect(out.indexOf('private fun createKinwrenAlertChannel')).toBeLessThan(
      out.indexOf('override fun onConfigurationChanged'),
    );
    expect(plugin.addChannel(out)).toBe(out); // running again changes nothing
    expect(checkSosChannel(out, plugin.CHANNEL_ID)).toEqual([]);
  });
  it('fails loudly when MainApplication has an unexpected shape', () => {
    expect(() => plugin.addChannel('class Other')).toThrow(/unexpected shape/);
  });
  it('the check names a missing channel or a low importance', () => {
    expect(checkSosChannel(main, 'sos_v1')).toHaveLength(2);
    expect(checkSosChannel('"sos_v1" IMPORTANCE_DEFAULT', 'sos_v1')).toHaveLength(1);
  });
});
