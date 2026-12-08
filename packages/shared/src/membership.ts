/**
 * Child-side handling of "this phone is no longer in the family". No Firebase imports here, so it
 * is unit-tested without a device. firebase.ts and the child app supply the real actions.
 */

export const MEMBERSHIP_LOST_MESSAGE =
  'This phone was removed from the family. Kinwren has stopped sharing and signed you out. Ask a parent for a new code if this is a mistake.';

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

/** True when Firestore refused a read or write because the member document no longer exists. */
export function isMembershipLostError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

export interface MembershipLostDeps {
  /** Deletes this phone's notification token record and invalidates the token. */
  removeDeviceToken: Task;
  signOut: Task;
}

export interface MembershipLostResult {
  message: string;
  /** Names of the steps that threw. The others still ran. */
  failedSteps: string[];
}

/**
 * Stops every registered monitoring task, clears local family state, removes this phone's
 * notification token, then signs out. A failing step never stops the next one: stopping sharing
 * matters more than tidy cleanup, and signing out last keeps the token delete authorised.
 */
export async function handleMembershipLost(
  deps: MembershipLostDeps,
): Promise<MembershipLostResult> {
  const failedSteps: string[] = [];
  const run = async (name: string, task: Task) => {
    try {
      await task();
    } catch {
      failedSteps.push(name);
    }
  };
  for (const [name, stop] of [...monitoringTasks]) await run(`stop:${name}`, stop);
  for (const [name, clear] of [...localStateCleaners]) await run(`clear:${name}`, clear);
  await run('removeDeviceToken', deps.removeDeviceToken);
  await run('signOut', deps.signOut);
  return { message: MEMBERSHIP_LOST_MESSAGE, failedSteps };
}

/** Runs handleMembershipLost at most once, however many permission errors arrive. */
export function onceMembershipLost(
  deps: MembershipLostDeps,
  show: (message: string) => void,
): () => Promise<void> {
  let started = false;
  return async () => {
    if (started) return;
    started = true;
    show((await handleMembershipLost(deps)).message);
  };
}

export interface MembershipWatchDeps {
  /** Calls `onChange(exists)` for the member document, and `onError` when a read is refused. */
  watchMember: (
    onChange: (exists: boolean) => void,
    onError: (error: unknown) => void,
  ) => () => void;
  onLost: () => Promise<void>;
}

/** Watches this phone's own member document. A missing document or permission-denied means lost. */
export function watchMembership(deps: MembershipWatchDeps): () => void {
  return deps.watchMember(
    (exists) => {
      if (!exists) void deps.onLost();
    },
    (error) => {
      if (isMembershipLostError(error)) void deps.onLost();
    },
  );
}
