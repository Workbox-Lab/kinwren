import type { ExpoConfig } from 'expo/config';

// Android is the only configured platform. There is no ios section on purpose.
// Application ids are part of Play, App Check and Firebase identity. Do not change them
// after a release; forks that publish their own build should change them once, here.
const config: ExpoConfig = {
  name: 'Kinwren',
  slug: 'kinwren-child',
  version: '0.1.0',
  orientation: 'portrait',
  // Follow the phone's light or dark setting. Needs expo-system-ui on Android.
  userInterfaceStyle: 'automatic',
  scheme: 'kinwren-child',
  platforms: ['android'],
  plugins: [
    'expo-router',
    'expo-dev-client',
    [
      'expo-build-properties',
      {
        android: {
          compileSdkVersion: 37,
          targetSdkVersion: 36,
          minSdkVersion: 26,
          kotlinVersion: '2.4.0',
        },
      },
    ],
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/app-check',
    // Location sharing (child app only). Background location and a location foreground service,
    // so sharing keeps running while the app is closed, with a notification that stays visible.
    [
      'expo-location',
      { isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true },
    ],
  ],
  android: {
    package: 'org.workboxlab.kinwren.child',
    // Each deployer supplies their own file. It is git-ignored; see docs/SETUP.md.
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? '../../google-services.json',
    // Location and foreground-service entries are child-only (scripts/android-policy.mjs).
    permissions: [
      'android.permission.INTERNET',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_LOCATION',
    ],
    // Remove permissions that libraries add by default and this round does not need.
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.CAMERA',
      // Libraries add this to restart tasks after a reboot. Android 14 does not allow starting a
      // location foreground service from boot, and a phone that restarted must not resume sharing
      // before the child has opened the app. See docs/DECISIONS.md.
      'android.permission.RECEIVE_BOOT_COMPLETED',
    ],
  },
  experiments: { typedRoutes: false },
};

export default config;
