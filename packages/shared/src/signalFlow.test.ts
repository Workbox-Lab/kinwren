import { describe, expect, it } from 'vitest';
import {
  ARM_VIBRATION_MS,
  IDLE,
  armStep,
  cancelSecondsLeft,
  describeLocationForSos,
  describeSignal,
  holdSecondsLeft,
  isPressShown,
  serverViewOf,
  shouldVibrateOnArm,
  type ArmEvent,
  type ArmState,
  type ServerView,
  type SignalViewInput,
} from './signalFlow';
import { STATUS_SHOW_MS, type LastPress, type QueuedSignal } from './signalQueue';
import { SIGNAL, type SignalKind } from './schema';

const T = 1_800_000_000_000;
const HOLD = SIGNAL.holdMs;
const WIN = SIGNAL.cancelWindowMs;

// ---------------------------------------------------------------------------------------------
// The arming state machine, as a table: state, event, expected next state and effect.
// ---------------------------------------------------------------------------------------------

type Row = [name: string, from: ArmState, event: ArmEvent, to: ArmState, effect: string];

const ARMING: ArmState = { s: 'arming', since: T };
const ARMED_NEW: ArmState = { s: 'armed', armedAt: T + HOLD, id: null };
const ARMED: ArmState = { s: 'armed', armedAt: T + HOLD, id: 'sos-id-0000000000' };

const TABLE: Row[] = [
  ['idle ignores a release', IDLE, { t: 'pressOut', now: T }, IDLE, 'none'],
  ['idle ignores a tick', IDLE, { t: 'tick', now: T }, IDLE, 'none'],
  ['idle ignores a cancel', IDLE, { t: 'cancel', now: T }, IDLE, 'none'],
  [
    'the screen-reader action arms at once and enqueues',
    IDLE,
    { t: 'arm', now: T },
    { s: 'armed', armedAt: T, id: null },
    'enqueue',
  ],
  [
    'the action while arming or armed changes nothing',
    ARMED,
    { t: 'arm', now: T + HOLD + 5 },
    ARMED,
    'none',
  ],
  ['the action while holding changes nothing', ARMING, { t: 'arm', now: T + 5 }, ARMING, 'none'],
  ['pressing starts arming', IDLE, { t: 'pressIn', now: T }, ARMING, 'none'],
  ['a tap (released early) sends nothing', ARMING, { t: 'pressOut', now: T + 300 }, IDLE, 'none'],
  [
    'released one tick before the hold ends',
    ARMING,
    { t: 'pressOut', now: T + HOLD - 1 },
    IDLE,
    'none',
  ],
  [
    'a tick before the hold ends keeps arming',
    ARMING,
    { t: 'tick', now: T + HOLD - 1 },
    ARMING,
    'none',
  ],
  ['the hold completes: enqueue', ARMING, { t: 'tick', now: T + HOLD }, ARMED_NEW, 'enqueue'],
  [
    'a second press while arming changes nothing',
    ARMING,
    { t: 'pressIn', now: T + 10 },
    ARMING,
    'none',
  ],
  [
    'the queue answers with a new entry',
    ARMED_NEW,
    { t: 'queued', id: 'sos-id-0000000000', created: true },
    ARMED,
    'none',
  ],
  [
    'the queue merged into an earlier press: no cancel window',
    ARMED_NEW,
    { t: 'queued', id: 'earlier-0000000000', created: false },
    IDLE,
    'none',
  ],
  ['the phone could not save it', ARMED_NEW, { t: 'queueFailed' }, IDLE, 'none'],
  [
    'cancel before the queue answered is remembered',
    ARMED_NEW,
    { t: 'cancel', now: T + HOLD + 100 },
    { ...ARMED_NEW, cancelWanted: true },
    'none',
  ],
  [
    'the remembered cancel is applied when the entry exists',
    { ...ARMED_NEW, cancelWanted: true },
    { t: 'queued', id: 'sos-id-0000000000', created: true },
    IDLE,
    'cancelEntry:sos-id-0000000000',
  ],
  [
    'a remembered cancel on a merged press cancels nothing',
    { ...ARMED_NEW, cancelWanted: true },
    { t: 'queued', id: 'earlier-0000000000', created: false },
    IDLE,
    'none',
  ],
  [
    'cancel inside the window cancels the entry',
    ARMED,
    { t: 'cancel', now: T + HOLD + 1000 },
    IDLE,
    'cancelEntry:sos-id-0000000000',
  ],
  [
    'the window is still open one tick before the end',
    ARMED,
    { t: 'tick', now: T + HOLD + WIN - 1 },
    ARMED,
    'none',
  ],
  [
    'the window ends: back to idle, the entry may send',
    ARMED,
    { t: 'tick', now: T + HOLD + WIN },
    IDLE,
    'none',
  ],
  [
    'the window does not end before the entry exists',
    ARMED_NEW,
    { t: 'tick', now: T + HOLD + WIN + 5000 },
    ARMED_NEW,
    'none',
  ],
  [
    'releasing the finger after arming does not cancel',
    ARMED,
    { t: 'pressOut', now: T + HOLD + 50 },
    ARMED,
    'none',
  ],
  [
    'a double tap while armed changes nothing',
    ARMED,
    { t: 'pressIn', now: T + HOLD + 60 },
    ARMED,
    'none',
  ],
];

describe('arming state machine (table)', () => {
  for (const [name, from, event, to, effect] of TABLE) {
    it(name, () => {
      const r = armStep(from, event);
      expect(r.state).toEqual(to);
      expect(r.effect.e === 'cancelEntry' ? `cancelEntry:${r.effect.id}` : r.effect.e).toBe(effect);
    });
  }

  it('walks a full press: hold, enqueue, window, idle', () => {
    let s: ArmState = IDLE;
    const run = (e: ArmEvent) => (s = armStep(s, e).state);
    run({ t: 'pressIn', now: T });
    for (let t = 100; t < HOLD; t += 100) run({ t: 'tick', now: T + t });
    expect(s.s).toBe('arming');
    expect(armStep(s, { t: 'tick', now: T + HOLD }).effect.e).toBe('enqueue');
    run({ t: 'tick', now: T + HOLD });
    run({ t: 'queued', id: 'abc-0000000000000', created: true });
    expect(s.s).toBe('armed');
    run({ t: 'tick', now: T + HOLD + WIN });
    expect(s).toEqual(IDLE);
  });

  it('counts the seconds shown on screen', () => {
    expect(holdSecondsLeft(ARMING, T)).toBe(2);
    expect(holdSecondsLeft(ARMING, T + 1500)).toBe(1);
    expect(holdSecondsLeft(IDLE, T)).toBeNull();
    expect(cancelSecondsLeft(ARMED, T + HOLD)).toBe(5);
    expect(cancelSecondsLeft(ARMED, T + HOLD + 4100)).toBe(1);
    expect(cancelSecondsLeft(ARMING, T)).toBeNull();
  });

  it('uses the constants in the contract (2 s hold, 5 s window)', () => {
    expect(HOLD).toBe(2000);
    expect(WIN).toBe(5000);
  });
});

// ---------------------------------------------------------------------------------------------
// What the child is told.
// ---------------------------------------------------------------------------------------------

const press = (kind: SignalKind, extra: Partial<LastPress> = {}): LastPress => ({
  id: `${kind}-0000000000000000`,
  familyId: 'f',
  at: T,
  ...extra,
});
const entry = (kind: SignalKind, extra: Partial<QueuedSignal> = {}): QueuedSignal => ({
  id: `${kind}-0000000000000000`,
  kind,
  familyId: 'f',
  uid: 'u',
  pressedAt: T,
  notBefore: T,
  attempts: 0,
  nextAttemptAt: T,
  ...extra,
});
const server = (extra: Partial<ServerView> = {}): ServerView => ({
  status: 'accepted',
  pushAttempted: true,
  receivedAt: T + 1000,
  ackAt: null,
  safeAt: null,
  ...extra,
});
const view = (kind: SignalKind, extra: Partial<SignalViewInput> = {}) =>
  describeSignal({
    kind,
    press: press(kind),
    queued: null,
    sending: false,
    server: null,
    safeQueued: false,
    now: T + 2000,
    ...extra,
  });

describe('describeSignal: the stages', () => {
  it('queued on this phone: says it is not confirmed, and that the app must be able to run', () => {
    const v = view('sos', { queued: entry('sos') });
    expect(v.stage).toBe('on_phone');
    expect(v.headline).toBe('SOS: saved on this phone, not sent yet');
    expect(v.lines.join(' ')).toContain('has not confirmed it yet');
    expect(v.lines.join(' ')).toContain('Call a parent or your local emergency number now.');
    expect(v.action).toBe('cancel_unsent');
  });

  it('inside the cancel window: says nothing has left the phone, offers cancel', () => {
    const v = view('sos', { queued: entry('sos', { notBefore: T + 5000 }), now: T + 1000 });
    expect(v.lines[0]).toContain('Nothing has left this phone yet');
    expect(v.lines[0]).toContain('sends in 4 seconds');
    expect(v.action).toBe('cancel_unsent');
  });

  it('retrying after failures: shows the tries and offers no cancel (a try may have landed)', () => {
    const v = view('sos', { queued: entry('sos', { attempts: 2 }) });
    expect(v.lines.join(' ')).toContain('Tried 2 times');
    expect(v.action).toBeNull();
  });

  it('sending now', () => {
    const v = view('sos', { queued: entry('sos'), sending: true });
    expect(v.stage).toBe('sending');
    expect(v.action).toBeNull();
  });

  it('stored by the family service, push sent: says Google accepted it, not that a parent saw it', () => {
    const v = view('sos', { server: server() });
    expect(v.stage).toBe('pushed');
    const text = v.lines.join(' ');
    expect(text).toContain('Stored by the family service.');
    expect(text).toContain('A push was sent to parent phones.');
    expect(text).toContain('does not mean a parent has seen it');
    expect(text).toContain('Waiting for a parent to open it.');
    expect(v.action).toBe('im_safe');
  });

  it('stored but no push: says none was sent, and to call', () => {
    const v = view('sos', { server: server({ pushAttempted: false }) });
    expect(v.stage).toBe('stored_no_push');
    const text = v.lines.join(' ');
    expect(text).toContain('No push was sent. No parent phone may be set up to get one.');
    expect(text).toContain('Call a parent or your local emergency number now.');
  });

  it('a parent opened it', () => {
    const v = view('sos', { server: server({ status: 'acknowledged', ackAt: T + 5000 }) });
    expect(v.stage).toBe('acknowledged');
    expect(v.lines).toContain('A parent opened it.');
    expect(v.tone).toBe('normal');
  });

  it('never says which parent', () => {
    const v = view('sos', { server: server({ status: 'acknowledged', ackAt: T + 5000 }) });
    expect(v.lines.join(' ')).not.toMatch(/mum|dad|mother|father|uid/i);
  });

  it('not opened after the threshold (5 minutes from the server receipt)', () => {
    const early = view('sos', {
      server: server(),
      now: T + 1000 + SIGNAL.unacknowledgedAfterMs - 1,
    });
    expect(early.stage).toBe('pushed');
    const late = view('sos', { server: server(), now: T + 1000 + SIGNAL.unacknowledgedAfterMs });
    expect(late.stage).toBe('not_acknowledged');
    expect(late.lines).toContain('No parent has opened it after 5 minutes.');
    expect(late.lines).toContain('Call a parent or your local emergency number now.');
    expect(late.tone).toBe('urgent');
  });

  it('an acknowledged press is never shown as not opened, however old', () => {
    const v = view('sos', { server: server({ status: 'acknowledged' }), now: T + 86_400_000 });
    expect(v.stage).toBe('acknowledged');
  });

  it("I'm OK: stored, no push, nothing to open", () => {
    const v = view('ok', { server: server({ pushAttempted: false }) });
    expect(v.stage).toBe('stored_no_push');
    expect(v.lines.join(' ')).toContain('does not send a push');
    expect(v.action).toBeNull();
    expect(v.lines.join(' ')).not.toContain('Call a parent');
  });

  it('pick me up behaves like SOS (push, opened, threshold)', () => {
    expect(view('pickup', { server: server() }).stage).toBe('pushed');
    expect(view('pickup', { server: server({ status: 'acknowledged' }) }).stage).toBe(
      'acknowledged',
    );
  });

  it('"I\'m safe": offered once stored, then shown as waiting, then as said', () => {
    expect(view('sos', { server: server() }).action).toBe('im_safe');
    const waiting = view('sos', { server: server(), safeQueued: true });
    expect(waiting.action).toBeNull();
    expect(waiting.lines.join(' ')).toContain('saved on this phone and will send when it can');
    const said = view('sos', { server: server({ safeAt: T + 9000 }) });
    expect(said.safe).toBe(true);
    expect(said.lines).toContain('You told your family you are safe.');
    expect(said.action).toBeNull();
  });

  it('the status document wins over the send response; the response is used until it arrives', () => {
    const p = press('sos', {
      confirmed: { status: 'accepted', pushAttempted: false, receivedAt: T },
    });
    expect(serverViewOf(p, null)?.pushAttempted).toBe(false);
    expect(serverViewOf(p, server({ status: 'acknowledged' }))?.status).toBe('acknowledged');
    expect(serverViewOf(press('sos'), null)).toBeNull();
  });
});

describe('describeSignal: presses that ended without being stored', () => {
  for (const outcome of [
    'cancelled',
    'expired',
    'limited',
    'refused',
    'invalid',
    'dropped',
  ] as const) {
    it(outcome, () => {
      const v = view('sos', { press: press('sos', { outcome }) });
      expect(v.stage).toBe('not_sent');
      expect(v.headline).toBe('SOS: not sent');
      // Every ending that leaves the child without help says to call. A cancel does not.
      expect(v.lines.includes('Call a parent or your local emergency number now.')).toBe(
        outcome !== 'cancelled',
      );
    });
  }
  it("an I'm OK that ended says nothing about calling", () => {
    const v = view('ok', { press: press('ok', { outcome: 'limited' }) });
    expect(v.lines.join(' ')).not.toContain('Call a parent');
  });
});

describe('latest position age', () => {
  it('shows the age of the stored position', () => {
    expect(
      describeLocationForSos({ stored: { ts: T - 4 * 60_000 }, sharing: 'on', now: T }),
    ).toEqual([
      'The last position stored for this phone is 4 min old. An SOS includes it, copied by the family service.',
    ]);
  });
  it('says so when there is none, and when sharing is off', () => {
    const l = describeLocationForSos({ stored: null, sharing: 'off', now: T });
    expect(l).toHaveLength(2);
    expect(l[0]).toContain('Location sharing is off');
    expect(l[1]).toContain('No position is stored');
  });
});

describe('how long a press stays on screen', () => {
  it('24 hours', () => {
    expect(isPressShown(press('sos'), T + STATUS_SHOW_MS - 1)).toBe(true);
    expect(isPressShown(press('sos'), T + STATUS_SHOW_MS)).toBe(false);
  });
});

describe('arm vibration', () => {
  it('buzzes once when SOS arms, and at no other change', () => {
    const idle: ArmState = { s: 'idle' };
    const arming: ArmState = { s: 'arming', since: 1 };
    const armed: ArmState = { s: 'armed', armedAt: 2, id: null };
    const armedWithId: ArmState = { s: 'armed', armedAt: 2, id: 'x' };
    expect(shouldVibrateOnArm(arming, armed)).toBe(true);
    expect(shouldVibrateOnArm(idle, armed)).toBe(true); // screen-reader action arms at once
    expect(shouldVibrateOnArm(armed, armedWithId)).toBe(false); // the queue answered
    expect(shouldVibrateOnArm(armed, idle)).toBe(false); // cancelled or window over
    expect(shouldVibrateOnArm(idle, arming)).toBe(false); // holding
    expect(shouldVibrateOnArm(idle, idle)).toBe(false);
  });
  it('is short', () => expect(ARM_VIBRATION_MS).toBeLessThanOrEqual(100));
});
