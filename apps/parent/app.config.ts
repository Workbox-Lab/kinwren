import type { ExpoConfig } from 'expo/config';

// Android is the only configured platform. There is no ios section on purpose.
// Application ids are part of Play, App Check and Firebase identity. Do not change them
// after a release; forks that publish their own build should change them once, here.
const config: ExpoConfig = {
  name: 'Kinwren Parent',
  slug: 'kinwren-parent',
  version: '0.1.0',
  orientation: 'portrait',
  // Follow the phone's light or dark setting. Needs expo-system-ui on Android.
  userInterfaceStyle: 'automatic',
  scheme: 'kinwren-parent',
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
    // Creates the high-importance channel for SOS and pick-up pushes. See the file for why.
    './plugins/withSosChannel',
  ],
  android: {
    package: 'org.workboxlab.kinwren.parent',
    // Each deployer supplies their own file. It is git-ignored; see docs/SETUP.md.
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? '../../google-services.json',
    permissions: ['android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS'],
    // Remove permissions that libraries add by default and this round does not need.
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.CAMERA',
    ],
  },
  experiments: { typedRoutes: false },
};

export default config;
