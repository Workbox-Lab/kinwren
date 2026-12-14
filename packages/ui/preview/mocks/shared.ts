// Stand-in for @kinwren/shared in the screen preview: the real pure modules, plus fixed answers
// for the few things that need Firebase. Preview only; never imported by the apps.
export * from '../../../shared/src/ui';
export * from '../../../shared/src/signalCopy';
export * from '../../../shared/src/signalFlow';
export * from '../../../shared/src/capabilities';
export * from '../../../shared/src/locationSharing';
export * from '../../../shared/src/childSession';
export * from '../../../shared/src/schema';
export * from '../../../shared/src/alertsModel';
export * from '../../../shared/src/shellCopy';
export * from '../../../shared/src/TransparencyCard';
export * from '../../../shared/src/signalQueue';
export * from '../../../shared/src/childCopy';
export * from '../../../shared/src/noticeLayout';

export const useFamilySession = () => 'preview-family';
export const waitForUid = async () => null;
export const watchLatestLocation = () => () => {};
export const redeemPairingCode = async () => ({});
export const setFamilySession = async () => {};
