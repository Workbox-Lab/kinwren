/**
 * Child-side handling of "this phone is no longer in the family". No Firebase imports here, so it
 * is unit-tested without a device. firebase.ts and the child app supply the real actions.
 */

export const MEMBERSHIP_LOST_MESSAGE =
  'This phone was removed from the family. Kinwren has stopped sharing and signed you out. Ask a parent for a new code if this is a mistake.';

/** Shown on a parent phone whose account was removed from the family. */
export const PARENT_REMOVED_MESSAGE =
  'Your account was removed from this family, so you can no longer see it. Another parent removed you. Sign in again to create a new family or to use a code from another parent.';

type Task = () => Promise<void> | void;

const monitoringTasks = new Map<string, Task>();
const localStateCleaners = new Map<string, Task>();

/**
 * Anything that keeps running in the background for the family (a location task, a foreground
 * service, an alarm) registers its stop function here when it starts. Later rounds use this for
 * location. Registering the same name again replaces the earlier entry.
 */
export function registerMonitoringTask(name: string, stop: Task): () => void {
  monitoringTasks.set(name, stop);
  return () => void monitoringTasks.delete(name);
}

/** Local data that belongs to the family (cached ids, queued writes) registers a cleaner here. */
export function registerLocalStateCleaner(name: string, clear: Task): () => void {
  localStateCleaners.set(name, clear);
  return () => void localStateCleaners.delete(name);
}

/**
 * True when an error from the watch on this phone's own member document is a refusal. Only the
 * member-document watch calls this. A permission-denied from anything else (a location write, a
 * function call, App Check) must not use it: it proves nothing about membership.
 */
export function isMemberWatchDenied(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

/** How long token removal may take before it counts as failed and sign-out goes ahead. */
export const TOKEN_REMOVAL_TIMEOUT_MS = 5000;

export interface MembershipLostDeps {
  /**
   * Deletes this phone's notification token record and invalidates the token. A Firestore delete
   * does not finish while the phone is offline, so this step is time-limited.
   */
  removeDeviceToken: Task;
  signOut: Task;
  /** Override of TOKEN_REMOVAL_TIMEOUT_MS (tests). */
  tokenTimeoutMs?: number;
}

/** Rejects when `task` has not finished after `ms`. The task itself is not cancelled. */
function limited(task: Task, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    Promise.resolve()
      .then(task)
      .then(
        () => (clearTimeout(timer), resolve()),
        (e) => (clearTimeout(timer), reject(e)),
      );
  });
}

export interface MembershipLostResult {
  message: string;
  /** Names of the steps that threw. The others still ran. */
  failedSteps: string[];
}

function stepRunner() {
  const failedSteps: string[] = [];
  const run = async (name: string, task: Task) => {
    try {
      await task();
    } catch {
      failedSteps.push(name);
    }
  };
  return { failedSteps, run };
}

/**
 * Stops every registered monitoring task, clears local family state, removes this phone's
 * notification token, then signs out. A failing step never stops the next one: stopping sharing
 * matters more than tidy cleanup, and signing out last keeps the token delete authorised.
 */
export async function handleMembershipLost(
  deps: MembershipLostDeps,
  message: string = MEMBERSHIP_LOST_MESSAGE,
): Promise<MembershipLostResult> {
  const { failedSteps, run } = stepRunner();
  for (const [name, stop] of [...monitoringTasks]) await run(`stop:${name}`, stop);
  for (const [name, clear] of [...localStateCleaners]) await run(`clear:${name}`, clear);
  await run('removeDeviceToken', () =>
    limited(deps.removeDeviceToken, deps.tokenTimeoutMs ?? TOKEN_REMOVAL_TIMEOUT_MS),
  );
  await run('signOut', deps.signOut);
  return { message, failedSteps };
}

/**
 * Explicit sign-out and account switch on a parent phone. Same steps as removal, in this order:
 * clear the saved family id (so another account never watches this family), stop monitoring
 * tasks, remove the notification token while still signed in, then sign out. A failing step
 * never stops the next one.
 */
export async function handleSignOut(deps: MembershipLostDeps): Promise<{ failedSteps: string[] }> {
  const { failedSteps, run } = stepRunner();
  for (const [name, clear] of [...localStateCleaners]) await run(`clear:${name}`, clear);
  for (const [name, stop] of [...monitoringTasks]) await run(`stop:${name}`, stop);
  await run('removeDeviceToken', () =>
    limited(deps.removeDeviceToken, deps.tokenTimeoutMs ?? TOKEN_REMOVAL_TIMEOUT_MS),
  );
  await run('signOut', deps.signOut);
  return { failedSteps };
}

/** Runs handleMembershipLost at most once, however many permission errors arrive. */
export function onceMembershipLost(
  deps: MembershipLostDeps,
  show: (message: string) => void,
  message?: string,
): () => Promise<void> {
  let started = false;
  return async () => {
    if (started) return;
    started = true;
    show((await handleMembershipLost(deps, message)).message);
  };
}

/** What a read of this phone's member document straight from the server found. */
export type MemberRead = 'exists' | 'missing' | 'denied' | 'error';

export interface MembershipCheckDeps {
  /** Reads the member document from the server, never from the local cache. */
  readMember: () => Promise<MemberRead>;
  onLost: () => Promise<void>;
}

/**
 * Asks the server whether this phone is still a member and runs the lost handler only when the
 * member document is gone or the read of it is denied. Anything else (offline, server error, still
 * a member) does nothing. A background task that sees permission-denied on its own writes calls this
 * instead of signing out, because a denied write can have other causes. Returns true when lost.
 */
export async function verifyMembership(deps: MembershipCheckDeps): Promise<boolean> {
  const result = await deps.readMember().catch((): MemberRead => 'error');
  if (result === 'missing' || result === 'denied') {
    await deps.onLost();
    return true;
  }
  return false;
}

export interface MembershipWatchDeps extends MembershipCheckDeps {
  /**
   * Calls `onChange(exists, fromCache)` for the member document and `onError` when the listener
   * is refused.
   */
  watchMember: (
    onChange: (exists: boolean, fromCache: boolean) => void,
    onError: (error: unknown) => void,
  ) => () => void;
}

/**
 * Watches this phone's own member document. Lost means: the server says the document is gone, or
 * the listener was refused and a server read confirms it. A "missing" snapshot that came only from
 * the local cache (first start, offline) proves nothing and is ignored.
 */
export function watchMembership(deps: MembershipWatchDeps): () => void {
  return deps.watchMember(
    (exists, fromCache) => {
      if (!exists && !fromCache) void deps.onLost();
    },
    (error) => {
      if (isMemberWatchDenied(error)) void verifyMembership(deps);
    },
  );
}

/** Where the child phone keeps its family id between app starts. */
export interface FamilyStorage {
  get: () => Promise<string | null>;
  set: (familyId: string) => Promise<void>;
  remove: () => Promise<void>;
}
