// Stand-in for @kinwren/shared in the screen preview: the real pure modules, plus fixed answers
// for the few things that need Firebase. Preview only; never imported by the apps.
// Old UI and old transparency card: removed from the tree. The build script resolves these two
// names to copies taken from git, so the old (before) screens can still be drawn.
export * from 'old-shared-ui';
export * from '../../../shared/src/signalCopy';
export * from '../../../shared/src/signalFlow';
export * from '../../../shared/src/capabilities';
export * from '../../../shared/src/locationSharing';
export * from '../../../shared/src/childSession';
export * from '../../../shared/src/schema';
export * from '../../../shared/src/alertsModel';
export * from '../../../shared/src/shellCopy';
export * from 'old-transparency-card';
export * from '../../../shared/src/signalQueue';
export * from '../../../shared/src/childCopy';
export * from '../../../shared/src/noticeLayout';
export * from '../../../shared/src/parentCopy';
export * from '../../../shared/src/placesForm';
export * from '../../../shared/src/parentSession';
export * from '../../../shared/src/authErrors';
export * from '../../../shared/src/locationView';
export * from '../../../shared/src/notificationRouting';

export const useFamilySession = () => 'preview-family';
export const waitForUid = async () => null;
export const watchLatestLocation = () => () => {};
export const redeemPairingCode = async () => ({});
export const setFamilySession = async () => {};

// Parent app calls that need Firebase.
export const auth = () => ({ currentUser: { uid: 'me-uid-123456', email: 'sam@example.com' } });
export const createPairingCode = async () => ({ code: 'K7M2Q9XD4P', expiresAt: Date.now() + 14 * 60_000 });
export const removeMember = async () => {};
export const signOutAndClear = async () => {};
export const ackSignal = async () => {};
export const savePlace = async () => {};
export const deletePlace = async () => {};
export const createFamily = async () => ({ familyId: 'f' });
export const signInWithEmail = async () => {};
export const signUpWithEmail = async () => {};
export const sendResetEmail = async () => {};
