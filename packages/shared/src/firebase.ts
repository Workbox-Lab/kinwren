/**
 * The only place that imports React Native Firebase. Apps call these helpers.
 * Requires a development build with google-services.json (see docs/SETUP.md).
 */
import { getApp } from '@react-native-firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  signOut,
} from '@react-native-firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  setDoc,
} from '@react-native-firebase/firestore';
import {
  getFunctions,
  connectFunctionsEmulator,
  httpsCallable,
} from '@react-native-firebase/functions';
import {
  deleteToken,
  getMessaging,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import { EMULATOR_PORTS, type RuntimeConfig } from './config';
import type { DeviceTokenDeps } from './deviceTokens';
import { isMemberWatchDenied, type MemberRead, type MembershipWatchDeps } from './membership';
import {
  CALLABLES,
  paths,
  type CreatePairingCodeRequest,
  type CreatePairingCodeResponse,
  type RedeemPairingCodeRequest,
  type RedeemPairingCodeResponse,
  type RemoveMemberRequest,
  type RemoveMemberResponse,
} from './schema';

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

async function call<Req, Res>(name: string, data: Req): Promise<Res> {
  const result = await httpsCallable<Req, Res>(functions(), name)(data);
  return result.data;
}

/** Parent app. Returns a code to show once and read out to the child. */
export const createPairingCode = (request: CreatePairingCodeRequest) =>
  call<CreatePairingCodeRequest, CreatePairingCodeResponse>(CALLABLES.createPairingCode, request);

/** Child app. Signs in anonymously if needed, then redeems the code typed on this phone. */
export async function redeemPairingCode(request: RedeemPairingCodeRequest) {
  if (!auth().currentUser) await signInAnonymously(auth());
  return call<RedeemPairingCodeRequest, RedeemPairingCodeResponse>(
    CALLABLES.redeemPairingCode,
    request,
  );
}

/** Parent app. Removes a member and the data that belonged to them. */
export const removeMember = (request: RemoveMemberRequest) =>
  call<RemoveMemberRequest, RemoveMemberResponse>(CALLABLES.removeMember, request);

/** Real notification-token actions for the signed-in user on this phone. */
export function deviceTokenDeps(uid: string): DeviceTokenDeps {
  const record = (deviceId: string) => doc(firestore(), paths.device(uid, deviceId));
  return {
    getToken: () => getToken(messaging()),
    deleteToken: () => deleteToken(messaging()),
    saveDevice: (deviceId, data) => setDoc(record(deviceId), data),
    deleteDevice: (deviceId) => deleteDoc(record(deviceId)),
    onTokenRefresh: (callback) => onTokenRefresh(messaging(), callback),
    now: () => Date.now(),
  };
}

/** Watches this user's own member document in one family. */
export function memberWatch(familyId: string, uid: string): MembershipWatchDeps['watchMember'] {
  return (onChange, onError) =>
    onSnapshot(
      doc(firestore(), paths.member(familyId, uid)),
      (snapshot) => onChange(snapshot.exists(), snapshot.metadata.fromCache),
      onError,
    );
}

/** One read of this user's member document from the server, for confirming a removal. */
export async function readMemberFromServer(familyId: string, uid: string): Promise<MemberRead> {
  try {
    const snapshot = await getDocFromServer(doc(firestore(), paths.member(familyId, uid)));
    return snapshot.exists() ? 'exists' : 'missing';
  } catch (error) {
    return isMemberWatchDenied(error) ? 'denied' : 'error';
  }
}

export const signOutUser = () => signOut(auth());
