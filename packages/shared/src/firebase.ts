/**
 * The only place that imports React Native Firebase. Apps call these helpers.
 * Requires a development build with google-services.json (see docs/SETUP.md).
 */
import { getApp } from '@react-native-firebase/app';
import { getAuth, connectAuthEmulator } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator } from '@react-native-firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from '@react-native-firebase/functions';
import { getMessaging } from '@react-native-firebase/messaging';
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import { EMULATOR_PORTS, type RuntimeConfig } from './config';

let initialised = false;

/** Call once at app start. Safe to call again. */
export async function initFirebase(config: RuntimeConfig, appCheckDebugToken?: string) {
  if (initialised) return;
  initialised = true;
  const app = getApp();

  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    android: {
      // Play Integrity in release builds; the debug provider only in development builds.
      provider: __DEV__ ? 'debug' : 'playIntegrity',
      debugToken: appCheckDebugToken,
    },
  });
  await initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });

  if (config.useEmulators) {
    connectAuthEmulator(getAuth(app), `http://${config.emulatorHost}:${EMULATOR_PORTS.auth}`);
    connectFirestoreEmulator(getFirestore(app), config.emulatorHost, EMULATOR_PORTS.firestore);
    connectFunctionsEmulator(getFunctions(app), config.emulatorHost, EMULATOR_PORTS.functions);
  }
}

export const auth = () => getAuth(getApp());
export const firestore = () => getFirestore(getApp());
export const functions = () => getFunctions(getApp());
export const messaging = () => getMessaging(getApp());
