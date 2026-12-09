/**
 * Pure decisions for the parent app's sign-in, family and code screens. No React or Firebase
 * imports, so they are unit-tested. The screens only draw what these return.
 */
import { MAX_NAME_LENGTH, PAIRING } from './schema';

export const MIN_PASSWORD_LENGTH = 8;

export type AuthMode = 'sign-up' | 'sign-in' | 'reset';

export interface AuthForm {
  mode: AuthMode;
  email: string;
  password: string;
}

/** Returns text to show next to the form, or null when the form can be sent. */
export function validateAuthForm(form: AuthForm): string | null {
  const email = form.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  if (form.mode === 'reset') return null;
  if (form.mode === 'sign-in') return form.password ? null : 'Enter your password.';
  if (form.password.length < MIN_PASSWORD_LENGTH) {
    return `Choose a password with at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

export function validateDisplayName(value: string, label: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `${label} cannot be empty.`;
  if (trimmed.length > MAX_NAME_LENGTH) return `${label} is too long.`;
  return null;
}

/** What a user object looks like to the router. Only what the decision needs. */
export interface SessionUser {
  uid: string;
  /** Firebase sign-in provider ids on the account, e.g. ['password'] or [] for anonymous. */
  providerIds: string[];
  isAnonymous: boolean;
}

export type ParentRoute = 'loading' | 'sign-in' | 'recovery-failed' | 'family-setup' | 'app';

export interface ParentRouteInput {
  /** False until Firebase Auth has reported the restored user (or none) once. */
  authReady: boolean;
  user: SessionUser | null;
  /** False until the saved family id has been read from this phone. */
  familyIdLoaded: boolean;
  familyId: string | null;
  /** False while the recovery pointer lookup is still running for this uid. */
  recoveryDone: boolean;
  /** True when the pointer lookup failed (offline, server error). */
  recoveryFailed: boolean;
}

/**
 * Which part of the parent app may be shown. An anonymous or non-email user (for example a
 * leftover child sign-in) is treated as signed out. The root layout feeds this to route guards.
 */
export function parentRoute(input: ParentRouteInput): ParentRoute {
  if (!input.authReady || !input.familyIdLoaded) return 'loading';
  const user = input.user;
  if (!user || user.isAnonymous || !user.providerIds.includes('password')) return 'sign-in';
  if (input.familyId) return 'app';
  // A failed lookup must never fall through to "create a family": that would orphan the real one.
  if (input.recoveryFailed) return 'recovery-failed';
  if (!input.recoveryDone) return 'loading';
  return 'family-setup';
}

export interface FamilyPointer {
  familyId: string;
  joinedAt: number;
}

/**
 * Picks the family to restore from the recovery pointers. shortcut: a parent in several families
 * gets the newest one, because the app shows one family at a time. Upgrade to a chooser when the
 * app supports more than one.
 */
export function pickRecoveredFamily(pointers: FamilyPointer[]): string | null {
  let best: FamilyPointer | null = null;
  for (const p of pointers) if (!best || p.joinedAt > best.joinedAt) best = p;
  return best?.familyId ?? null;
}

export interface CodeCountdown {
  expired: boolean;
  remainingMs: number;
  /** m:ss, for example 14:59. */
  label: string;
}

export function codeCountdown(expiresAt: number, now: number): CodeCountdown {
  const remainingMs = Math.max(0, expiresAt - now);
  const seconds = Math.ceil(remainingMs / 1000);
  const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return { expired: remainingMs === 0, remainingMs, label };
}

/** The wait the countdown starts from, so a screen can size a progress bar. */
export const CODE_LIFETIME_MS = PAIRING.ttlMs;

export interface MemberRow {
  uid: string;
  name: string;
  role: 'parent' | 'child';
  joinedAt: number;
}

export interface MemberListItem {
  uid: string;
  /** The name that person typed themselves. */
  name: string;
  /** Last 4 characters of the uid, so a parent can tell two phones with one name apart. */
  idTail: string;
  roleLabel: string;
  isSelf: boolean;
  canRemove: boolean;
}

/** Children first, then parents, each oldest first. The signed-in parent cannot remove themself here. */
export function memberList(members: MemberRow[], selfUid: string): MemberListItem[] {
  const order = (m: MemberRow) => (m.role === 'child' ? 0 : 1);
  return [...members]
    .sort((a, b) => order(a) - order(b) || a.joinedAt - b.joinedAt)
    .map((m) => ({
      uid: m.uid,
      name: m.name,
      idTail: m.uid.slice(-4),
      roleLabel: m.role === 'child' ? 'Child phone' : 'Parent',
      isSelf: m.uid === selfUid,
      canRemove: m.uid !== selfUid,
    }));
}

/** Text for the confirmation before a removal. Says what stops and what is deleted. */
export function removeConfirmation(item: Pick<MemberListItem, 'name' | 'idTail' | 'roleLabel'>) {
  const who = `${item.name} (ending ${item.idTail})`;
  return {
    title: `Remove ${item.name}?`,
    body:
      item.roleLabel === 'Parent'
        ? `${who} will lose access to this family. Their notification record and any unused codes they made are deleted. This cannot be undone.`
        : `${who} will stop sharing its location and be signed out of Kinwren. Its saved location, activity and alerts are deleted. This cannot be undone. To add the phone again, make a new code.`,
    confirmLabel: 'Remove',
  };
}
