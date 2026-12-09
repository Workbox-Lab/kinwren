/**
 * Plain-language text for the errors the parent screens can show. No React or Firebase imports.
 * Works on the `code` of a React Native Firebase error: Auth codes look like `auth/wrong-password`
 * and callable codes like `functions/resource-exhausted`. The prefix is optional here.
 */

const NETWORK = 'No connection. Check the internet and try again.';
const GENERIC = 'Something went wrong. Try again.';

/** One message for a wrong password and an unknown email, so the screen never says which. */
export const BAD_SIGN_IN = 'The email or password is not right.';

const TABLE: Record<string, string> = {
  // Auth. Wrong password, unknown email and "invalid credential" (what Firebase returns when email
  // enumeration protection is on) all share one message.
  'invalid-credential': BAD_SIGN_IN,
  'wrong-password': BAD_SIGN_IN,
  'user-not-found': BAD_SIGN_IN,
  'invalid-login-credentials': BAD_SIGN_IN,
  'invalid-email': 'That does not look like an email address.',
  'missing-email': 'Enter your email address.',
  'missing-password': 'Enter your password.',
  'email-already-in-use':
    'An account with this email may already exist. Sign in instead, or reset your password.',
  'weak-password': 'Choose a password with at least 8 characters.',
  'user-disabled': 'This account has been turned off.',
  'too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'network-request-failed': NETWORK,
  'requires-recent-login': 'Sign in again to do this.',
  // Callable (functions). The server never says which part of a code was wrong.
  'resource-exhausted': 'Too many tries. Wait a few minutes and try again.',
  'not-found': 'This code is not valid or has expired. Ask for a new one.',
  'already-exists': 'This account is already in the family.',
  'permission-denied': 'This account is not allowed to do that. Sign in with your email account.',
  unauthenticated: 'Sign in again to continue.',
  'invalid-argument': 'Check what you typed and try again.',
  'failed-precondition': 'The only parent in a family cannot be removed.',
  unavailable: NETWORK,
  'deadline-exceeded': NETWORK,
};

/**
 * Maps any thrown value to text safe to show. Server text is never shown as it is. An unknown
 * code gives the generic message and never the raw error.
 */
export function friendlyError(error: unknown): string {
  const raw = (error as { code?: unknown } | null)?.code;
  if (typeof raw !== 'string') return GENERIC;
  const code = raw.replace(/^(auth|functions|firestore)\//, '');
  return TABLE[code] ?? GENERIC;
}

/** True for the "no connection" family, so a screen can offer Retry instead of blaming the user. */
export function isOfflineError(error: unknown): boolean {
  return friendlyError(error) === NETWORK;
}
