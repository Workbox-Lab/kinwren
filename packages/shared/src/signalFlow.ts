import {
  QUEUE_MAX_AGE_MS,
  STATUS_SHOW_MS,
  type LastPress,
  type Outcome,
  type QueuedSignal,
} from './signalQueue';
import { relativeTime } from './alertsModel';
import { SIGNAL, type CapabilityState, type SignalKind, type SignalStatus } from './schema';
import { SIGNAL_COPY } from './signalCopy';

// Child phone: what the SOS and check-in screens do and say. Pure, so the state machine and every
// sentence are unit-tested (docs/TEST-PLAN-ANDROID.md section I covers what only a phone can show).
// The child sees only what the family service confirmed: nothing here says a parent was alerted.

// ---------------------------------------------------------------------------------------------
// Arming: hold to arm, then a local cancel window. Nothing is sent by this machine; it only says
// when the press becomes a queued entry and when that entry may be cancelled.
//
//   idle    --pressIn-->                 arming
//   idle    --arm (screen reader)-->     armed       effect: enqueue (no hold; same cancel window)
//   arming  --pressOut before holdMs-->  idle        (a short tap sends nothing)
//   arming  --tick at holdMs-->          armed       effect: enqueue
//   armed   --queued (new)-->            armed       cancel window runs
//   armed   --queued (merged)-->         idle        (an earlier press exists: show it)
//   armed   --queueFailed-->             idle        (the phone could not save it: say so)
//   armed   --cancel-->                  idle        effect: cancel the queued entry (if the queue has
//                                                    not answered yet, cancel is remembered and applied)
//   armed   --tick at cancelWindowMs-->  idle        (the entry may now be sent)
//   any     --pressIn while not idle-->  unchanged   (double tap, rapid repeat)
// ---------------------------------------------------------------------------------------------

export type ArmState =
  | { s: 'idle' }
  | { s: 'arming'; since: number }
  | { s: 'armed'; armedAt: number; id: string | null; cancelWanted?: boolean };

export type ArmEvent =
  | { t: 'pressIn'; now: number }
  | { t: 'pressOut'; now: number }
  /** Screen-reader action: arms at once (no hold), then the same cancel window runs. */
  | { t: 'arm'; now: number }
  | { t: 'tick'; now: number }
  | { t: 'cancel'; now: number }
  /** The queue answered the `enqueue` effect. `created` false means an earlier press was reused. */
  | { t: 'queued'; id: string; created: boolean }
  /** The phone could not save the press. Nothing was queued. */
  | { t: 'queueFailed' };

export type ArmEffect = { e: 'none' } | { e: 'enqueue' } | { e: 'cancelEntry'; id: string };

export const IDLE: ArmState = { s: 'idle' };

export function armStep(
  state: ArmState,
  event: ArmEvent,
  holdMs: number = SIGNAL.holdMs,
  cancelWindowMs: number = SIGNAL.cancelWindowMs,
): { state: ArmState; effect: ArmEffect } {
  const none: ArmEffect = { e: 'none' };
  switch (state.s) {
    case 'idle':
      if (event.t === 'arm') {
        return { state: { s: 'armed', armedAt: event.now, id: null }, effect: { e: 'enqueue' } };
      }
      return event.t === 'pressIn'
        ? { state: { s: 'arming', since: event.now }, effect: none }
        : { state, effect: none };
    case 'arming':
      if (event.t === 'pressOut' || event.t === 'cancel') return { state: IDLE, effect: none };
      if (event.t === 'tick' && event.now - state.since >= holdMs) {
        return { state: { s: 'armed', armedAt: event.now, id: null }, effect: { e: 'enqueue' } };
      }
      return { state, effect: none };
    case 'armed':
      if (event.t === 'queueFailed') return { state: IDLE, effect: none };
      if (event.t === 'queued') {
        if (!event.created) return { state: IDLE, effect: none };
        // Cancel was pressed before the queue answered: cancel the entry that now exists.
        if (state.cancelWanted) return { state: IDLE, effect: { e: 'cancelEntry', id: event.id } };
        return { state: { ...state, id: event.id }, effect: none };
      }
      if (event.t === 'cancel') {
        if (!state.id) return { state: { ...state, cancelWanted: true }, effect: none };
        return { state: IDLE, effect: { e: 'cancelEntry', id: state.id } };
      }
      // The window only runs out once the entry exists (state.id set).
      if (event.t === 'tick' && state.id && event.now - state.armedAt >= cancelWindowMs) {
        return { state: IDLE, effect: none };
      }
      return { state, effect: none };
  }
}

/** How long the one short vibration lasts, in ms. No sound is ever played. */
export const ARM_VIBRATION_MS = 40;

/**
 * True exactly once per press: when SOS has just armed (the hold finished, or the screen-reader
 * action was used). Never on a result: "stored", "push sent" and "a parent opened it" must not
 * buzz, because a buzz reads as "help is coming" and the copy says it is not promised.
 */
export const shouldVibrateOnArm = (prev: ArmState, next: ArmState): boolean =>
  prev.s !== 'armed' && next.s === 'armed';

/** Seconds left in the cancel window, rounded up, or null when it is not running. */
export function cancelSecondsLeft(
  state: ArmState,
  now: number,
  cancelWindowMs = SIGNAL.cancelWindowMs,
) {
  if (state.s !== 'armed') return null;
  return Math.max(0, Math.ceil((state.armedAt + cancelWindowMs - now) / 1000));
}

/** Seconds of holding still needed, rounded up, or null when not holding. */
export function holdSecondsLeft(state: ArmState, now: number, holdMs = SIGNAL.holdMs) {
  if (state.s !== 'arming') return null;
  return Math.max(0, Math.ceil((state.since + holdMs - now) / 1000));
}

// ---------------------------------------------------------------------------------------------
// What the child is told about one press.
// ---------------------------------------------------------------------------------------------

export type Stage =
  /** Written on this phone, not yet accepted by the family service. */
  | 'on_phone'
  /** A call is running now. */
  | 'sending'
  /** Stored by the family service. A push was handed to Google for at least one parent phone. */
  | 'pushed'
  /** Stored by the family service. No push was sent (none for I'm OK; none possible for the others). */
  | 'stored_no_push'
  | 'acknowledged'
  | 'not_acknowledged'
  /** The press ended without being stored. See `outcome`. */
  | 'not_sent';

export interface ServerView {
  status: SignalStatus;
  pushAttempted: boolean;
  receivedAt: number;
  ackAt: number | null;
  safeAt: number | null;
}

export interface SignalViewInput {
  kind: SignalKind;
  press: LastPress;
  queued: QueuedSignal | null;
  sending: boolean;
  /** The status document, when the phone has read it. Preferred over the send response. */
  server: ServerView | null;
  /** An "I'm safe" for this press is waiting in the queue. */
  safeQueued: boolean;
  now: number;
}

export interface SignalView {
  stage: Stage;
  headline: string;
  lines: string[];
  tone: 'urgent' | 'normal' | 'quiet';
  /** What the "I'm safe" / cancel button does for this press, if anything. */
  action: 'cancel_unsent' | 'im_safe' | null;
  safe: boolean;
}

/** The server's view of a press: the status document if read, else what the send call returned. */
export function serverViewOf(press: LastPress, doc: ServerView | null): ServerView | null {
  if (doc) return doc;
  if (!press.confirmed) return null;
  return {
    status: press.confirmed.status,
    pushAttempted: press.confirmed.pushAttempted,
    receivedAt: press.confirmed.receivedAt,
    ackAt: null,
    safeAt: null,
  };
}

const kindName = (k: SignalKind) => SIGNAL_COPY.kindName[k];

/** Whether the card for the last press of a kind is still shown. */
export const isPressShown = (press: LastPress, now: number): boolean =>
  now - press.at < STATUS_SHOW_MS;

export function describeSignal(input: SignalViewInput): SignalView {
  const { kind, press, queued, sending, server, now } = input;
  const c = SIGNAL_COPY;
  const lines: string[] = [];
  const name = kindName(kind);
  const safe = server?.safeAt != null;
  const callNow = kind === 'ok' ? [] : [c.callNow];

  if (press.outcome) {
    lines.push(c.notSent[press.outcome as Outcome](name));
    if (kind !== 'ok' && press.outcome !== 'cancelled') lines.push(c.callNow);
    return {
      stage: 'not_sent',
      headline: c.headline.not_sent(name),
      lines,
      tone: press.outcome === 'cancelled' ? 'quiet' : 'urgent',
      action: null,
      safe: false,
    };
  }

  if (!server) {
    // Not confirmed by the family service. Say exactly that.
    if (queued && queued.notBefore > now) {
      const secs = Math.ceil((queued.notBefore - now) / 1000);
      lines.push(c.cancelWindow(secs));
      return {
        stage: 'on_phone',
        headline: c.headline.on_phone(name),
        lines,
        tone: 'normal',
        action: 'cancel_unsent',
        safe,
      };
    }
    lines.push(c.onPhone);
    if (sending) lines.push(c.sendingNow);
    else if (queued && queued.attempts > 0) lines.push(c.retrying(queued.attempts));
    if (queued && now - queued.pressedAt > QUEUE_MAX_AGE_MS - 60 * 60 * 1000)
      lines.push(c.almostTooOld);
    lines.push(c.appMustStayOpen);
    lines.push(...callNow);
    return {
      stage: sending ? 'sending' : 'on_phone',
      headline: sending ? c.headline.sending(name) : c.headline.on_phone(name),
      lines,
      tone: kind === 'ok' ? 'normal' : 'urgent',
      action: queued && !sending && queued.attempts === 0 ? 'cancel_unsent' : null,
      safe,
    };
  }

  lines.push(c.stored);
  if (kind === 'ok') {
    lines.push(c.okNoPush);
    return {
      stage: 'stored_no_push',
      headline: c.headline.stored_ok,
      lines,
      tone: 'quiet',
      action: null,
      safe,
    };
  }

  let stage: Stage;
  if (server.status === 'acknowledged') {
    stage = 'acknowledged';
    lines.push(c.pushOrNone(server.pushAttempted));
    lines.push(c.parentOpened);
  } else if (server.status === 'cancelled') {
    stage = server.pushAttempted ? 'pushed' : 'stored_no_push';
    lines.push(c.pushOrNone(server.pushAttempted));
  } else if (now - server.receivedAt >= SIGNAL.unacknowledgedAfterMs) {
    stage = 'not_acknowledged';
    lines.push(c.pushOrNone(server.pushAttempted));
    lines.push(c.notAcknowledged(SIGNAL.unacknowledgedAfterMs / 60_000));
    lines.push(c.callNow);
  } else if (server.pushAttempted) {
    stage = 'pushed';
    lines.push(c.pushOrNone(true));
    lines.push(c.waiting);
  } else {
    stage = 'stored_no_push';
    lines.push(c.pushOrNone(false));
    lines.push(c.callNow);
  }
  if (safe) lines.push(c.youSaidSafe);
  else if (input.safeQueued) lines.push(c.safeQueued);
  const open = server.status === 'accepted' || server.status === 'acknowledged';
  return {
    stage,
    headline: c.headline[stage](name),
    lines,
    tone: stage === 'acknowledged' || safe ? 'normal' : 'urgent',
    action: open && !safe && !input.safeQueued ? 'im_safe' : null,
    safe,
  };
}

// ---------------------------------------------------------------------------------------------
// Latest-position age, shown on the SOS screen before and after a press.
// ---------------------------------------------------------------------------------------------

export function describeLocationForSos(input: {
  stored: { ts: number } | null;
  sharing: CapabilityState | null;
  now: number;
}): string[] {
  const c = SIGNAL_COPY;
  const lines: string[] = [];
  if (input.sharing === 'off' || input.sharing === 'not_available') lines.push(c.sharingOff);
  if (input.stored) lines.push(c.positionAge(relativeTime(input.now - input.stored.ts)));
  else lines.push(c.noPosition);
  return lines;
}
