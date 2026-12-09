/**
 * Pure decisions for the child app's notice, code entry and route gating. No React, Firebase or
 * Expo imports, so they are unit-tested. The screens only draw what these return.
 */
import { MAX_NAME_LENGTH, PAIRING, type CapabilityState } from './schema';
import { friendlyError } from './authErrors';

/**
 * Text shown before the code field. It must match DISCLOSURE (locationSharing.ts) and
 * docs/PRODUCT.md; a test checks the key facts against DISCLOSURE. There is
 * no parent pause or child pause and the copy must not claim one.
 */
export const PAIRING_NOTICE = {
  title: 'Before you join a family',
  lines: [
    'Joining lets the parents in this family see where this phone is, how fast it is moving and its battery level. They can see this even when the app is closed. Only your family sees it. Only the latest position is kept.',
    'Android shows a notification the whole time sharing is on.',
    'There is no pause button in Kinwren. A parent can stop sharing by removing this phone from the family. You can also stop it in Android settings, and your parents will see that it is off.',
    'Kinwren does not listen, record audio or video, or take screenshots.',
    'Only continue if you know and trust the person who gave you this code.',
  ],
  accept: 'I understand, continue',
} as const;

/** Shown when the code is typed. Covers the case no screen can fix, see docs/TEST-PLAN-ANDROID.md. */
export const PAIRING_LOST_RESULT_HELP =
  'If you are not sure whether it worked, tell a parent. They can check the family list, remove this phone and make a new code.';

export const CODE_LOCKOUT_MESSAGE =
  'Too many wrong tries. Wait 15 minutes, then try again with a code from a parent.';
export const CODE_INVALID_MESSAGE =
  'This code is not valid, was already used, or has expired. Check it, or ask a parent for a new one.';

/** Removes spaces and dashes and upper-cases. Does not validate. Safe to run on every keystroke. */
export function cleanCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, '');
}

/** The code as the server expects it, or null when it cannot be a code (same rules as the server). */
export function parseCode(raw: string): string | null {
  const code = cleanCodeInput(raw);
  if (code.length !== PAIRING.codeLength) return null;
  return [...code].every((c) => PAIRING.alphabet.includes(c)) ? code : null;
}

export interface ChildEntryForm {
  displayName: string;
  /** Exactly what is in the field. Spaces, dashes and lower case are fine. */
  code: string;
}

/** Text for the form, or null when it can be sent. Says nothing about whether the code exists. */
export function validateChildEntry(form: ChildEntryForm): string | null {
  const name = form.displayName.trim();
  if (!name) return 'Type your name. Your parents will see it.';
  if (name.length > MAX_NAME_LENGTH) return 'That name is too long.';
  if (!parseCode(form.code)) return 'Check the code. It has 10 letters and numbers.';
  return null;
}

/**
 * Text for a failed pairing attempt. Wrong, used and expired codes share one message. Errors that
 * do not prove anything about the code (offline, App Check, permission, unknown) never say the
 * code is wrong, and say that the redeem may have worked.
 */
export function pairingErrorMessage(error: unknown): string {
  const raw = (error as { code?: unknown } | null)?.code;
  const code = typeof raw === 'string' ? raw.replace(/^(auth|functions|firestore)\//, '') : '';
  if (code === 'resource-exhausted') return CODE_LOCKOUT_MESSAGE;
  if (code === 'not-found') return CODE_INVALID_MESSAGE;
  if (code === 'already-exists') return 'This phone is already in the family.';
  return `${friendlyError(error)} ${PAIRING_LOST_RESULT_HELP}`;
}

export type EntryResult = { ok: true; familyId: string } | { ok: false; message: string };

/**
 * Sends the form. On failure the typed values are kept (the screen keeps its own state) and the
 * result carries only text. On success the screen clears the code. `redeem` signs in anonymously
 * and calls the server; `saveFamilyId` stores the id on this phone.
 * A failed attempt is never passed to the "removed from the family" handler: a refusal from a
 * callable proves nothing about membership (docs/DECISIONS.md #20).
 */
export async function submitPairing(
  form: ChildEntryForm,
  deps: {
    redeem: (req: { code: string; displayName: string }) => Promise<{ familyId: string }>;
    saveFamilyId: (familyId: string) => Promise<void>;
  },
): Promise<EntryResult> {
  const problem = validateChildEntry(form);
  if (problem) return { ok: false, message: problem };
  const code = parseCode(form.code) as string;
  let familyId: string;
  try {
    familyId = (await deps.redeem({ code, displayName: form.displayName.trim() })).familyId;
  } catch (error) {
    return { ok: false, message: pairingErrorMessage(error) };
  }
  try {
    await deps.saveFamilyId(familyId);
  } catch {
    // The server has the member. Without the id this phone cannot use it: residual risk, see TEST-PLAN.
    return {
      ok: false,
      message: `The code worked but this phone could not save it, so it is not paired. ${PAIRING_LOST_RESULT_HELP}`,
    };
  }
  return { ok: true, familyId };
}

/** What a user object looks like to the router. */
export interface ChildUser {
  uid: string;
  isAnonymous: boolean;
}

export type ChildRoute = 'loading' | 'unpaired' | 'paired' | 'removed' | 'signed-out';

export interface ChildRouteInput {
  authReady: boolean;
  familyIdLoaded: boolean;
  user: ChildUser | null;
  familyId: string | null;
  /** The message the membership guard returned, or null. Not dismissed yet means 'removed'. */
  removedMessage: string | null;
}

/**
 * Which part of the child app may be shown.
 * - removed: the guard has a message to show; the child must press "Enter a new code".
 * - signed-out: this phone has a saved family but no sign-in. Nothing can be written. A way back.
 * - paired: signed in anonymously and a family id is saved.
 * - unpaired: everything else, including a leftover email account (a child app never uses one).
 */
export function childRoute(input: ChildRouteInput): ChildRoute {
  if (!input.authReady || !input.familyIdLoaded) return 'loading';
  if (input.removedMessage) return 'removed';
  if (input.familyId && !input.user) return 'signed-out';
  if (input.familyId && input.user?.isAnonymous) return 'paired';
  return 'unpaired';
}

/**
 * The "account" line of the child's transparency card. On only when signed in and a family id is
 * saved and the member watch has not reported a loss (a loss clears the saved id and sets the
 * removed message). SOS and check-in lines are not derived here: that is the SOS round.
 */
export function accountCapability(input: {
  user: ChildUser | null;
  familyId: string | null;
  removedMessage: string | null;
}): CapabilityState {
  return input.user && input.familyId && !input.removedMessage ? 'on' : 'off';
}
