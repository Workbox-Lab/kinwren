import type { Outcome } from './signalQueue';
import type { SignalKind } from './schema';

// Every sentence the child app shows about SOS and check-ins, in one place so one test can scan
// them all. Rule: say only what the family service confirmed. Never say a parent "has been
// alerted", never promise delivery, help or a reply, and always leave the way out: call someone.

export const SIGNAL_COPY = {
  kindName: { sos: 'SOS', pickup: 'Pick me up', ok: "I'm OK" } as Record<SignalKind, string>,

  headline: {
    on_phone: (n: string) => `${n}: saved on this phone, not sent yet`,
    sending: (n: string) => `${n}: sending`,
    pushed: (n: string) => `${n}: stored, push sent to parent phones`,
    stored_no_push: (n: string) => `${n}: stored, no push sent`,
    acknowledged: (n: string) => `${n}: a parent opened it`,
    not_acknowledged: (n: string) => `${n}: not opened yet`,
    not_sent: (n: string) => `${n}: not sent`,
    stored_ok: "I'm OK: stored",
  },

  onPhone:
    'Saved on this phone. The family service has not confirmed it yet, so it has not reached your parents.',
  sendingNow: 'Sending now.',
  retrying: (n: number) =>
    `Tried ${n} time${n === 1 ? '' : 's'}. Kinwren keeps trying while it is open.`,
  almostTooOld:
    'This has waited almost a day. After 23 hours it is dropped, because the family service refuses an older press.',
  appMustStayOpen:
    'It sends only while Kinwren can run and this phone has mobile data or Wi-Fi. If Android stops Kinwren, it waits until you open it again.',
  cancelWindow: (secs: number) =>
    `It is saved on this phone and sends in ${secs} second${secs === 1 ? '' : 's'}. Press Cancel to stop it. Nothing has left this phone yet.`,

  stored: 'Stored by the family service.',
  okNoPush:
    'Your parents can see it in their app. It does not send a push, so it will not make their phones buzz.',
  pushOrNone: (pushed: boolean) =>
    pushed
      ? 'A push was sent to parent phones. That means Google accepted it. It does not mean a parent has seen it.'
      : 'No push was sent. No parent phone may be set up to get one.',
  waiting: 'Waiting for a parent to open it.',
  parentOpened: 'A parent opened it.',
  notAcknowledged: (min: number) => `No parent has opened it after ${min} minutes.`,
  callNow: 'Call a parent or your local emergency number now.',
  youSaidSafe: 'You told your family you are safe.',
  safeQueued: 'Your "I\'m safe" is saved on this phone and will send when it can.',

  notSent: {
    cancelled: (n: string) => `You cancelled this ${n}. Nothing was sent.`,
    expired: (n: string) =>
      `This ${n} waited on this phone for almost a day and could not be sent, so it was dropped.`,
    limited: (n: string) =>
      `You have already sent several ${n} in the last hour. The earlier ones are stored by the family service.`,
    refused: (n: string) =>
      `The family service refused this ${n}. This phone may have been removed from the family.`,
    invalid: (n: string) => `The family service could not accept this ${n}. It was not stored.`,
    dropped: (n: string) => `This ${n} belonged to another sign-in on this phone and was not sent.`,
  } as Record<Outcome, (name: string) => string>,

  // The SOS screen.
  sosIntro:
    'Hold the button for 2 seconds. You then have 5 seconds to cancel before it is sent. Nothing is sent unless you hold it.',
  sosBestEffort:
    'Best effort. It needs mobile data or Wi-Fi, can be delayed by battery settings or by Android stopping Kinwren, and parents may not see it in time. Kinwren does not call emergency services. In an emergency, call your local emergency number.',
  holdLabel: 'Hold for SOS',
  holdHint: 'Press and hold for 2 seconds. You then have 5 seconds to cancel.',
  savingOnPhone: 'Saving on this phone.',
  howSosWorks: 'How SOS works',
  positionHeading: 'Your last position',
  /** Time lines on a status card: the exact time, and how long ago. Both are shown. */
  pressedAt: (time: string) => `Pressed ${time}`,
  timeAgo: (rel: string) => `${rel} ago`,
  detailsShow: 'Show details',
  detailsHide: 'Hide details',
  armActionLabel: 'Send SOS (starts the 5 second cancel window)',
  armedAnnounce: 'SOS is saved on this phone and sends in 5 seconds. Press Cancel to stop it.',
  holding: (secs: number) => `Keep holding. ${secs} second${secs === 1 ? '' : 's'} to go.`,
  cancelLabel: 'Cancel',
  safeLabel: "I'm safe now",
  cancelUnsentLabel: 'Cancel this, it is not sent yet',

  // Where the position comes from. The child cannot send one: the family service copies the last
  // stored position.
  positionAge: (rel: string) =>
    `The last position stored for this phone is ${rel} old. An SOS includes it, copied by the family service.`,
  noPosition:
    'No position is stored for this phone, so an SOS would say there is none. Call a parent too.',
  sharingOff: 'Location sharing is off on this phone, so the stored position may be old.',

  // The check-in screen.
  checkInIntro:
    "I'm OK is stored for your parents to see. Pick me up also sends a push to their phones. Both are sent only when you tap them, and both are best effort.",
  okLabel: "I'm OK",
  pickupLabel: 'Pick me up',
  pickupConfirm: 'Send Pick me up? It is stored, and a push is sent to parent phones if possible.',
  pickupConfirmYes: 'Yes, send it',
  pickupConfirmNo: 'No, do not send',
  saveFailed:
    'This phone could not save the press, so it was not queued. Try again. If it is urgent, call a parent.',
} as const;

/**
 * Phrases no child or parent SOS or check-in text may contain. They claim a result Kinwren cannot
 * know. Matched case-insensitively against whole strings. docs/DECISIONS.md #24.
 */
export const FORBIDDEN_PHRASES: readonly RegExp[] = [
  /\b(have|has) been (alerted|notified|informed|told)\b/i,
  /\b(parents?|family) (is|are) (alerted|notified|informed)\b/i,
  /\byour (parents?|family) (know|knows|got|received|saw|will come)\b/i,
  /\bhelp is (on (the|its) way|coming)\b/i,
  /\b(guarantee|guaranteed|guarantees)\b/i,
  /\balways\b/i,
  /\bwill (arrive|come|answer|respond|reply)\b/i,
  /\bemergency services (will|are|have)\b/i,
  /\bdelivered\b/i,
  /\bsafe and sound\b/i,
  /\bno need to call\b/i,
  /\bsent to your (parents?|family)\b/i,
];

/** Returns the forbidden patterns that match `text` (empty means clean). */
export const forbiddenIn = (text: string): string[] =>
  FORBIDDEN_PHRASES.filter((r) => r.test(text)).map((r) => r.source);
