import { SIGNAL, type SignalKind, type SignalStatus } from './schema';

// Child phone: the durable queue of SOS and check-in presses. Pure: no React, Firebase or Expo
// imports, so every rule is unit-tested. The app supplies the storage and the network call.
//
// Why a queue: `sendSignal` is a callable and a callable does not queue offline (docs/DECISIONS.md
// #24). A press is written here first, then sent. The phone makes up the id, so a retry, a
// timeout that actually landed, or a restart before the entry was removed never stores or pushes a
// second signal: the server answers a known id with the stored state.

/** At most this many unsent entries. Four small entries stay far below the 2 KB secure-store value size. */
export const QUEUE_CAP = 4;
/** A value in the phone's secure store should stay under 2 KB. */
export const STORE_LIMIT_BYTES = 2048;
/** The server refuses a press older than 24 h. Give up an hour earlier so the clock has room. */
export const QUEUE_MAX_AGE_MS = 23 * 60 * 60 * 1000;
/** Time given to one call before the phone treats it as failed and retries later with the same id. */
export const SEND_TIMEOUT_MS = 15_000;
/** The last press of each kind is shown for this long, then the card goes back to its idle text. */
export const STATUS_SHOW_MS = 24 * 60 * 60 * 1000;

/** A second press of the same kind inside this window shows the first press instead of sending another. */
export const REPEAT_GUARD_MS: Record<SignalKind, number> = {
  sos: 60_000,
  pickup: 60_000,
  ok: 10_000,
};

/** Why a press will not be sent (or was not). Shown to the child as plain text. */
export type Outcome = 'cancelled' | 'expired' | 'limited' | 'refused' | 'invalid' | 'dropped';

export interface QueuedSignal {
  id: string;
  kind: SignalKind;
  familyId: string;
  uid: string;
  pressedAt: number;
  /** Only for the "I'm safe" follow-up: the SOS or pick-up it answers. */
  resolvesId?: string;
  /** Never sent before this time. The local cancel window. Backoff and "send now" do not move it. */
  notBefore: number;
  attempts: number;
  /** Backoff. Moved forward after a failure, reset by "send now" (app comes to the front, new press). */
  nextAttemptAt: number;
}

/** What the server told this phone when a call succeeded. */
export interface Confirmed {
  status: SignalStatus;
  pushAttempted: boolean;
  receivedAt: number;
}

export interface LastPress {
  id: string;
  familyId: string;
  at: number;
  outcome?: Outcome;
  confirmed?: Confirmed;
}

export interface SignalState {
  v: 1;
  queue: QueuedSignal[];
  last: Partial<Record<SignalKind, LastPress>>;
}

export const emptyState = (): SignalState => ({ v: 1, queue: [], last: {} });

const KINDS: readonly SignalKind[] = ['sos', 'ok', 'pickup'];
const isKind = (v: unknown): v is SignalKind => KINDS.includes(v as SignalKind);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ID = /^[A-Za-z0-9_-]+$/;
const validId = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length >= SIGNAL.idMinLength &&
  v.length <= SIGNAL.idMaxLength &&
  ID.test(v);

function parseEntry(raw: unknown): QueuedSignal | null {
  const e = raw as Record<string, unknown> | null;
  if (!e || typeof e !== 'object') return null;
  if (!validId(e.id) || !isKind(e.kind)) return null;
  if (typeof e.familyId !== 'string' || typeof e.uid !== 'string') return null;
  if (!isNum(e.pressedAt) || !isNum(e.notBefore) || !isNum(e.attempts) || !isNum(e.nextAttemptAt))
    return null;
  if (e.resolvesId !== undefined && !validId(e.resolvesId)) return null;
  const out: QueuedSignal = {
    id: e.id,
    kind: e.kind,
    familyId: e.familyId,
    uid: e.uid,
    pressedAt: e.pressedAt,
    notBefore: e.notBefore,
    attempts: e.attempts,
    nextAttemptAt: e.nextAttemptAt,
  };
  if (typeof e.resolvesId === 'string') out.resolvesId = e.resolvesId;
  return out;
}

const OUTCOMES: readonly Outcome[] = [
  'cancelled',
  'expired',
  'limited',
  'refused',
  'invalid',
  'dropped',
];

function parseLast(raw: unknown): LastPress | null {
  const l = raw as Record<string, unknown> | null;
  if (!l || typeof l !== 'object') return null;
  if (!validId(l.id) || typeof l.familyId !== 'string' || !isNum(l.at)) return null;
  const out: LastPress = { id: l.id, familyId: l.familyId, at: l.at };
  if (OUTCOMES.includes(l.outcome as Outcome)) out.outcome = l.outcome as Outcome;
  const c = l.confirmed as Record<string, unknown> | undefined;
  if (c && typeof c === 'object' && isNum(c.receivedAt) && typeof c.pushAttempted === 'boolean') {
    const s = c.status;
    if (s === 'accepted' || s === 'acknowledged' || s === 'cancelled') {
      out.confirmed = { status: s, pushAttempted: c.pushAttempted, receivedAt: c.receivedAt };
    }
  }
  return out;
}

/** Reads what the secure store holds. Anything unreadable becomes an empty state, never a crash. */
export function parseState(raw: string | null): SignalState {
  if (!raw) return emptyState();
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (j.v !== 1) return emptyState();
    const queue = (Array.isArray(j.queue) ? j.queue : [])
      .map(parseEntry)
      .filter((e): e is QueuedSignal => e !== null);
    const last: SignalState['last'] = {};
    const l = (j.last ?? {}) as Record<string, unknown>;
    for (const k of KINDS) {
      const p = parseLast(l[k]);
      if (p) last[k] = p;
    }
    return { v: 1, queue: dedupeById(queue), last };
  } catch {
    return emptyState();
  }
}

export const serializeState = (s: SignalState): string => JSON.stringify(s);

/** True when the serialised state fits the store's value size. The cap keeps it true. */
export const fitsStore = (s: SignalState): boolean => serializeState(s).length <= STORE_LIMIT_BYTES;

function dedupeById(queue: QueuedSignal[]): QueuedSignal[] {
  const seen = new Set<string>();
  return queue.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/** Retry delay after `attempts` failed calls: 5 s, 15 s, 30 s, 1 min, 2 min, then 5 min. */
export function backoffMs(attempts: number): number {
  const steps = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];
  return steps[Math.min(Math.max(attempts, 1), steps.length) - 1] ?? 300_000;
}

export interface StartInput {
  kind: SignalKind;
  familyId: string;
  uid: string;
  /** Press time. */
  now: number;
  /** A fresh id made up by the phone. Only used when a new entry is created. */
  id: string;
  /** Local cancel window: not sent before `now + holdMs`. */
  holdMs?: number;
  resolvesId?: string;
}

export interface StartResult {
  state: SignalState;
  id: string;
  /** False when the press was merged into an earlier one (nothing new will be sent). */
  created: boolean;
}

/**
 * Adds a press to the queue, or merges it into the earlier press of the same kind: a double tap,
 * a rapid repeat, or a press while the first is still waiting to send returns the first id and
 * creates nothing. An "I'm safe" is merged by the signal it answers.
 */
export function startSignal(state: SignalState, input: StartInput): StartResult {
  const { kind, familyId, now } = input;
  const queued = state.queue.find(
    (e) =>
      e.kind === kind &&
      e.familyId === familyId &&
      (e.resolvesId ?? null) === (input.resolvesId ?? null),
  );
  if (queued) return { state, id: queued.id, created: false };

  if (!input.resolvesId) {
    const last = state.last[kind];
    if (
      last &&
      last.familyId === familyId &&
      !last.outcome &&
      now - last.at < REPEAT_GUARD_MS[kind]
    ) {
      return { state, id: last.id, created: false };
    }
  }

  const entry: QueuedSignal = {
    id: input.id,
    kind,
    familyId,
    uid: input.uid,
    pressedAt: now,
    notBefore: now + (input.holdMs ?? 0),
    attempts: 0,
    nextAttemptAt: now,
  };
  if (input.resolvesId) entry.resolvesId = input.resolvesId;

  const queue = capQueue([...state.queue, entry], entry.id);
  const last = { ...state.last };
  if (!input.resolvesId) last[kind] = { id: entry.id, familyId, at: now };
  return { state: { v: 1, queue, last }, id: entry.id, created: true };
}

/**
 * Keeps at most QUEUE_CAP entries. An SOS is dropped last; an "I'm OK" first, then a pick-up,
 * oldest first. The new entry is never the one dropped.
 */
export function capQueue(queue: QueuedSignal[], keepId: string): QueuedSignal[] {
  const out = [...queue];
  const rank: Record<SignalKind, number> = { ok: 0, pickup: 1, sos: 2 };
  while (out.length > QUEUE_CAP) {
    const victim = out
      .filter((e) => e.id !== keepId)
      .sort((a, b) => rank[a.kind] - rank[b.kind] || a.pressedAt - b.pressedAt)[0];
    if (!victim) break;
    out.splice(out.indexOf(victim), 1);
  }
  return out;
}

/** Removes an entry and records why on the press it belonged to. */
export function dropEntry(state: SignalState, id: string, outcome: Outcome): SignalState {
  const entry = state.queue.find((e) => e.id === id);
  if (!entry) return state;
  const last = { ...state.last };
  const l = last[entry.kind];
  if (l && l.id === id) last[entry.kind] = { ...l, outcome };
  return { v: 1, queue: state.queue.filter((e) => e.id !== id), last };
}

/**
 * The local cancel of a press that has not been tried yet. Refused once a call has started or
 * failed: that call may have reached the family service, so "nothing was sent" would be untrue.
 */
export function cancelEntry(state: SignalState, id: string, inFlight: boolean): SignalState {
  const entry = state.queue.find((e) => e.id === id);
  if (!entry || inFlight || entry.attempts > 0) return state;
  return dropEntry(state, id, 'cancelled');
}

/** A call succeeded: the entry leaves the queue and the press keeps what the server said. */
export function recordSuccess(state: SignalState, id: string, confirmed: Confirmed): SignalState {
  const entry = state.queue.find((e) => e.id === id);
  const queue = state.queue.filter((e) => e.id !== id);
  const last = { ...state.last };
  if (entry) {
    const l = last[entry.kind];
    if (l && l.id === id) last[entry.kind] = { ...l, confirmed };
  }
  return { v: 1, queue, last };
}

/** A call failed in a way a retry can fix (offline, timeout, server busy, App Check): back off. */
export function recordFailure(state: SignalState, id: string, now: number): SignalState {
  return {
    ...state,
    queue: state.queue.map((e) => {
      if (e.id !== id) return e;
      const attempts = e.attempts + 1;
      return { ...e, attempts, nextAttemptAt: now + backoffMs(attempts) };
    }),
  };
}

/** "Send now": the app came to the front or the child pressed again. The cancel window stays. */
export function sendNow(state: SignalState, now: number): SignalState {
  if (!state.queue.some((e) => e.nextAttemptAt > now)) return state;
  return {
    ...state,
    queue: state.queue.map((e) => (e.nextAttemptAt > now ? { ...e, nextAttemptAt: now } : e)),
  };
}

/** Entries that are too old for the server to accept. They leave the queue as `expired`. */
export function ageOut(state: SignalState, now: number): SignalState {
  let s = state;
  for (const e of state.queue) {
    if (now - e.pressedAt >= QUEUE_MAX_AGE_MS) s = dropEntry(s, e.id, 'expired');
  }
  return s;
}

/** Entries that belong to another family or sign-in than this phone has now. They are dropped. */
export function dropOtherIdentity(state: SignalState, familyId: string, uid: string): SignalState {
  let s = state;
  for (const e of state.queue) {
    if (e.familyId !== familyId || e.uid !== uid) s = dropEntry(s, e.id, 'dropped');
  }
  return s;
}

/**
 * Entries that may be sent now, in send order: SOS first, then pick-up, then I'm OK; an "I'm safe"
 * follow-up always after the signal it answers. Entries in their cancel window or backoff wait.
 */
export function dueEntries(state: SignalState, now: number): QueuedSignal[] {
  const rank: Record<SignalKind, number> = { sos: 0, pickup: 1, ok: 2 };
  return state.queue
    .filter((e) => e.notBefore <= now && e.nextAttemptAt <= now)
    .filter((e) => !e.resolvesId || !state.queue.some((o) => o.id === e.resolvesId))
    .sort((a, b) => rank[a.kind] - rank[b.kind] || a.pressedAt - b.pressedAt);
}

/** The queued entry for a press, if it has not been sent yet. */
export const queuedEntry = (state: SignalState, id: string): QueuedSignal | null =>
  state.queue.find((e) => e.id === id) ?? null;

/** Makes up a signal id: kind, time in base 36 and random letters. 16 to 64 characters, safe in a path. */
export function makeSignalId(kind: SignalKind, now: number, random: () => number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let r = '';
  for (let i = 0; i < 12; i++)
    r += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return `${kind}-${now.toString(36)}-${r}`;
}
