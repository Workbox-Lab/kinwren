/**
 * The only place that imports React Native Firebase. Apps call these helpers.
 * Requires a development build with google-services.json (see docs/SETUP.md).
 */
import { getApp } from '@react-native-firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from '@react-native-firebase/auth';
import {
  getFirestore,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from '@react-native-firebase/firestore';
import {
  getFunctions,
  connectFunctionsEmulator,
  httpsCallable,
} from '@react-native-firebase/functions';
import {
  deleteToken,
  getMessaging,
  getInitialNotification,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import type { AlertWithId } from './alertsModel';
import { EMULATOR_PORTS, type RuntimeConfig } from './config';
import type { DeviceTokenDeps } from './deviceTokens';
import type { FamilyPointer } from './parentSession';
import { isMemberWatchDenied, type MemberRead, type MembershipWatchDeps } from './membership';
import {
  CALLABLES,
  paths,
  type AckSignalRequest,
  type AckSignalResponse,
  type CapabilityState,
  type CreateFamilyRequest,
  type CreateFamilyResponse,
  type CreatePairingCodeRequest,
  type CreatePairingCodeResponse,
  type RedeemPairingCodeRequest,
  type RedeemPairingCodeResponse,
  type DeletePlaceRequest,
  type LatestLocation,
  type Member,
  type Place,
  type RemoveMemberRequest,
  type RemoveMemberResponse,
  type SendSignalRequest,
  type SendSignalResponse,
  type SignalDoc,
  type ReportLocationRequest,
  type ReportLocationResponse,
  type SavePlaceRequest,
  type SavePlaceResponse,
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

/** Parent app. Creates a family and makes the signed-in email account its first parent. */
export const createFamily = (request: CreateFamilyRequest) =>
  call<CreateFamilyRequest, CreateFamilyResponse>(CALLABLES.createFamily, request);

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

/** Parent app: email account actions. The email stays in Firebase Auth and is never written to Firestore. */
export const signUpWithEmail = (email: string, password: string) =>
  createUserWithEmailAndPassword(auth(), email.trim(), password);
export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth(), email.trim(), password);
export const sendResetEmail = (email: string) => sendPasswordResetEmail(auth(), email.trim());

/**
 * Parent app: the families this account belongs to, from the recovery pointers. Read from the
 * server so a stale cache cannot hide a family. Throws when offline (the screen must not offer
 * "create family" then).
 */
export async function readFamilyPointers(uid: string): Promise<FamilyPointer[]> {
  const snap = await getDocsFromServer(collection(firestore(), paths.userFamilies(uid)));
  return snap.docs.map((d) => ({
    familyId: d.id,
    joinedAt: Number((d.data() as { joinedAt?: unknown }).joinedAt) || 0,
  }));
}

/**
 * The signed-in user's id. A background task can start before Firebase Auth has restored the
 * session, so wait for its first answer (at most `timeoutMs`) instead of reading currentUser once.
 */
export function waitForUid(timeoutMs = 8000): Promise<string | null> {
  const now = auth().currentUser;
  if (now) return Promise.resolve(now.uid);
  return new Promise((resolve) => {
    let done = false;
    let stop: () => void = () => undefined;
    const finish = (uid: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stop();
      resolve(uid);
    };
    const timer = setTimeout(() => finish(auth().currentUser?.uid ?? null), timeoutMs);
    stop = onAuthStateChanged(auth(), (user) => finish(user?.uid ?? null));
  });
}

/** Child app. One position. The function checks membership, the write limit and the data. */
export const reportLocation = (request: ReportLocationRequest) =>
  call<ReportLocationRequest, ReportLocationResponse>(CALLABLES.reportLocation, request);

/** Parent app. Adds a place, or edits one when `placeId` is set. */
export const savePlace = (request: SavePlaceRequest) =>
  call<SavePlaceRequest, SavePlaceResponse>(CALLABLES.savePlace, request);

export const deletePlace = (request: DeletePlaceRequest) =>
  call<DeletePlaceRequest, { deleted: boolean }>(CALLABLES.deletePlace, request);

/**
 * Child app. Records on the server whether location is on, so the parents see "off" instead of an
 * old position that looks current. Merges into monitoring/state (the rules check the keys).
 */
export function setLocationCapability(familyId: string, uid: string, state: CapabilityState) {
  return setDoc(
    doc(firestore(), paths.monitoringState(familyId, uid)),
    { capabilities: { location: state }, updatedAt: Date.now() },
    { merge: true },
  );
}

type Unsubscribe = () => void;
type OnError = (error: unknown) => void;

/** Parent app: everyone in the family with the name they typed, for the member list. */
export function watchMembers(
  familyId: string,
  onData: (
    members: { uid: string; name: string; role: Member['role']; joinedAt: number }[],
  ) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    collection(firestore(), paths.members(familyId)),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const m = d.data() as Member;
          return { uid: d.id, name: m.displayName, role: m.role, joinedAt: m.joinedAt };
        }),
      ),
    onError,
  );
}

/** Parent app: the children in the family, with their names. */
export function watchChildren(
  familyId: string,
  onData: (children: { uid: string; name: string }[]) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    collection(firestore(), paths.members(familyId)),
    (snap) =>
      onData(
        snap.docs
          .filter((d) => (d.data() as Member).role === 'child')
          .map((d) => ({ uid: d.id, name: (d.data() as Member).displayName })),
      ),
    onError,
  );
}

export function watchLatestLocation(
  familyId: string,
  childUid: string,
  onData: (latest: LatestLocation | null) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    doc(firestore(), paths.latestLocation(familyId, childUid)),
    (snap) => onData(snap.exists() ? (snap.data() as LatestLocation) : null),
    onError,
  );
}

export function watchLocationSharing(
  familyId: string,
  childUid: string,
  onData: (state: CapabilityState | null) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    doc(firestore(), paths.monitoringState(familyId, childUid)),
    (snap) =>
      onData(
        snap.exists()
          ? ((snap.data() as { capabilities?: Record<string, CapabilityState> }).capabilities
              ?.location ?? null)
          : null,
      ),
    onError,
  );
}

export function watchPlaces(
  familyId: string,
  onData: (places: (Place & { id: string })[]) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    collection(firestore(), paths.places(familyId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Place) }))),
    onError,
  );
}

export function watchAlerts(
  familyId: string,
  onData: (alerts: AlertWithId[]) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    query(collection(firestore(), paths.alerts(familyId)), orderBy('at', 'desc'), limit(50)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AlertWithId)),
    onError,
  );
}

/**
 * Parent app: SOS nobody has acknowledged. A separate query, so an old open SOS stays visible
 * after 50 newer alerts have pushed it out of the ordinary feed. Two equality filters need no
 * composite index.
 */
export function watchOpenSos(
  familyId: string,
  onData: (alerts: AlertWithId[]) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(firestore(), paths.alerts(familyId)),
      where('type', '==', 'sos'),
      where('status', '==', 'accepted'),
    ),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AlertWithId)),
    onError,
  );
}

/** Parent app. "I've seen this" for an SOS or pick-up. The first acknowledgement wins. */
export const ackSignal = (request: AckSignalRequest) =>
  call<AckSignalRequest, AckSignalResponse>(CALLABLES.ackSignal, request);

/**
 * Child app. SOS, Pick me up or I'm OK. Call it through the queue (signalSender.ts), never
 * directly: a callable does not queue offline, and the queue keeps the id that makes a retry safe.
 */
export const sendSignal = (request: SendSignalRequest) =>
  call<SendSignalRequest, SendSignalResponse>(CALLABLES.sendSignal, request);

/**
 * Child app: the status document of one signal this phone sent. Missing until the family service
 * stores it. Written only by functions, so what it says was confirmed by the server.
 */
export function watchSignal(
  familyId: string,
  childUid: string,
  signalId: string,
  onData: (signal: SignalDoc | null, fromCache: boolean) => void,
  onError: OnError,
): Unsubscribe {
  return onSnapshot(
    doc(firestore(), `${paths.signals(familyId, childUid)}/${signalId}`),
    (snap) => onData(snap.exists() ? (snap.data() as SignalDoc) : null, snap.metadata.fromCache),
    onError,
  );
}

type PushMessage = {
  notification?: { title?: string; body?: string };
  data?: Record<string, unknown>;
};

/** A push that arrives while the app is open. Android does not show it, so the app must. */
export const onForegroundMessage = (callback: (message: PushMessage) => void) =>
  onMessage(messaging(), callback);

/** The user tapped a notification while the app was in the background. */
export const onNotificationOpened = (callback: (message: PushMessage) => void) =>
  onNotificationOpenedApp(messaging(), callback);

/** The notification that started the app from a closed state (null when it was not a tap). */
export const readInitialNotification = (): Promise<PushMessage | null> =>
  getInitialNotification(messaging());
