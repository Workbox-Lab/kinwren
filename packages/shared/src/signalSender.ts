import {
  QUEUE_CAP,
  SEND_TIMEOUT_MS,
  ageOut,
  dropEntry,
  dropOtherIdentity,
  dueEntries,
  emptyState,
  fitsStore,
  parseState,
  queuedEntry,
  recordFailure,
  recordSuccess,
  sendNow,
  serializeState,
  type Outcome,
  type QueuedSignal,
  type SignalState,
} from './signalQueue';
import type { SendSignalRequest, SendSignalResponse } from './schema';

// Child phone: the store that keeps the queue on disk and the sender that works through it. No
// React or Firebase imports. The app passes the storage and the real callable.

export interface QueueStorage {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
}

export interface SignalStore {
  /** The current state, loaded from disk on first use. */
  read: () => Promise<SignalState>;
  /**
   * Changes the state one step at a time and saves it before returning. Two callers never
   * overwrite each other: a press that arrives while the sender is working is not lost.
   * Rejects when the state could not be saved (the caller says so; it never claims "saved").
   */
  update: (fn: (s: SignalState) => SignalState) => Promise<SignalState>;
  /** Sign-out and removal: forget every queued press and every remembered status. */
  clear: () => Promise<void>;
  subscribe: (listener: (s: SignalState) => void) => () => void;
}

export function createSignalStore(storage: QueueStorage): SignalStore {
  let state: SignalState | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  const listeners = new Set<(s: SignalState) => void>();
  const notify = (s: SignalState) => listeners.forEach((l) => l(s));

  const load = async (): Promise<SignalState> => {
    if (state) return state;
    state = parseState(await storage.read().catch(() => null));
    return state;
  };

  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task, task);
    chain = run.catch(() => undefined);
    return run;
  };

  return {
    read: () => serial(load),
    update: (fn) =>
      serial(async () => {
        const before = await load();
        const next = fn(before);
        if (next === before) return before;
        if (!fitsStore(next)) throw new Error(`Queue larger than ${QUEUE_CAP} entries can hold.`);
        await storage.write(serializeState(next));
        state = next;
        notify(next);
        return next;
      }),
    clear: () =>
      serial(async () => {
        state = emptyState();
        await storage.remove();
        notify(state);
      }),
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
  };
}

const callCode = (e: unknown): string =>
  String((e as { code?: unknown } | null)?.code ?? '').replace(/^functions\//, '');

/**
 * What a failed call means. `retry`: nothing is wrong with the press, try again later with the
 * same id (offline, timeout, server busy, App Check or sign-in not ready yet). The others cannot
 * be fixed by waiting, so the press leaves the queue and says why.
 */
export function classifyFailure(error: unknown): 'retry' | Outcome {
  switch (callCode(error)) {
    case 'resource-exhausted':
      return 'limited';
    case 'permission-denied':
      return 'refused';
    case 'invalid-argument':
    case 'failed-precondition':
    case 'not-found':
      return 'invalid';
    default:
      return 'retry';
  }
}

export interface SenderDeps {
  store: SignalStore;
  /** The real callable. */
  send: (request: SendSignalRequest) => Promise<SendSignalResponse>;
  /** The saved family id and the signed-in uid right now. Either can be null. */
  identity: () => Promise<{ familyId: string | null; uid: string | null }>;
  now: () => number;
  timeoutMs?: number;
}

export type SendReport =
  | { id: string; result: 'sent'; duplicate: boolean }
  | { id: string; result: 'retry' }
  | { id: string; result: Outcome };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject({ code: 'deadline-exceeded' }), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}

export interface Sender {
  /** Sends what is due. `force` skips the backoff wait (not the cancel window). One run at a time. */
  flush: (force?: boolean) => Promise<SendReport[]>;
  /** Ids being sent right now. */
  inFlight: () => ReadonlySet<string>;
}

/**
 * Works through the queue. Only one run happens at a time; a call that arrives during a run waits
 * for that run and then runs once more, so a press made during a run is picked up and nothing is
 * sent twice at the same moment. Even so, a double send is harmless: the server answers a known
 * id with the stored state and pushes nothing new.
 */
export function createSender(deps: SenderDeps): Sender {
  const flying = new Set<string>();
  let running: Promise<SendReport[]> | null = null;
  let again = false;
  let againForce = false;

  const once = async (force: boolean): Promise<SendReport[]> => {
    const reports: SendReport[] = [];
    const { familyId, uid } = await deps.identity();
    const t0 = deps.now();
    await deps.store.update((s) => {
      let n = ageOut(s, t0);
      if (familyId && uid) n = dropOtherIdentity(n, familyId, uid);
      return force ? sendNow(n, t0) : n;
    });
    // Without a family and a sign-in nothing can be sent. Entries wait (the sign-out path clears them).
    if (!familyId || !uid) return reports;

    const due = dueEntries(await deps.store.read(), deps.now());
    for (const entry of due) {
      reports.push(await sendOne(entry));
    }
    return reports;
  };

  const sendOne = async (entry: QueuedSignal): Promise<SendReport> => {
    // Mark it in flight inside the store's own queue of steps, so a cancel either happens first
    // (the entry is gone and nothing is sent) or sees it in flight and is refused.
    let present = false;
    await deps.store.update((s) => {
      if (queuedEntry(s, entry.id)) {
        flying.add(entry.id);
        present = true;
      }
      return s;
    });
    if (!present) return { id: entry.id, result: 'dropped' };
    try {
      const request: SendSignalRequest = {
        familyId: entry.familyId,
        id: entry.id,
        kind: entry.kind,
        pressedAt: entry.pressedAt,
      };
      if (entry.resolvesId) request.resolvesId = entry.resolvesId;
      const res = await withTimeout(deps.send(request), deps.timeoutMs ?? SEND_TIMEOUT_MS);
      await deps.store.update((s) =>
        recordSuccess(s, entry.id, {
          status: res.status,
          pushAttempted: res.pushAttempted,
          receivedAt: res.receivedAt,
        }),
      );
      return { id: entry.id, result: 'sent', duplicate: res.duplicate === true };
    } catch (error) {
      const verdict = classifyFailure(error);
      if (verdict === 'retry') {
        await deps.store
          .update((s) => recordFailure(s, entry.id, deps.now()))
          .catch(() => undefined);
        return { id: entry.id, result: 'retry' };
      }
      await deps.store.update((s) => dropEntry(s, entry.id, verdict)).catch(() => undefined);
      return { id: entry.id, result: verdict };
    } finally {
      flying.delete(entry.id);
    }
  };

  const flush = (force = false): Promise<SendReport[]> => {
    if (running) {
      again = true;
      againForce = againForce || force;
      return running;
    }
    running = (async () => {
      const all: SendReport[] = [];
      let f = force;
      do {
        again = false;
        againForce = false;
        all.push(...(await once(f).catch(() => [] as SendReport[])));
        f = againForce;
      } while (again);
      return all;
    })().finally(() => {
      running = null;
    });
    return running;
  };

  return { flush, inFlight: () => flying };
}

export interface SyncDeps {
  sender: Sender;
  store: SignalStore;
  /** Calls `callback` each time the app comes to the front. Returns the unsubscribe function. */
  onForeground: (callback: () => void) => () => void;
  /** How often a waiting entry is tried (its own backoff still applies). */
  tickMs?: number;
}

/**
 * Starts the work that sends queued presses: one send now (an app start with a saved press sends
 * at once, whichever screen is open), one each time the app comes to the front, and a tick while
 * any entry waits. The child app calls this once from the root layout when signed in and paired,
 * not from a screen, so a press saved before the app was stopped does not wait for a tab visit.
 * Returns the function that stops it.
 */
export function startSignalSync(deps: SyncDeps): () => void {
  let waiting = false;
  void deps.sender.flush(true);
  const off = deps.onForeground(() => void deps.sender.flush(true));
  const unsubscribe = deps.store.subscribe((s) => {
    waiting = s.queue.length > 0;
  });
  void deps.store.read().then((s) => {
    waiting = s.queue.length > 0;
  });
  const timer = setInterval(() => {
    if (waiting) void deps.sender.flush(false);
  }, deps.tickMs ?? 1000);
  return () => {
    off();
    unsubscribe();
    clearInterval(timer);
  };
}
