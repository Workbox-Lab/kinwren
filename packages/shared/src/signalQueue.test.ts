import { describe, expect, it } from 'vitest';
import {
  QUEUE_CAP,
  QUEUE_MAX_AGE_MS,
  REPEAT_GUARD_MS,
  STORE_LIMIT_BYTES,
  ageOut,
  backoffMs,
  cancelEntry,
  capQueue,
  dropOtherIdentity,
  dueEntries,
  emptyState,
  fitsStore,
  makeSignalId,
  parseState,
  queuedEntry,
  recordFailure,
  recordSuccess,
  sendNow,
  serializeState,
  startSignal,
  type QueuedSignal,
  type SignalState,
} from './signalQueue';
import { SIGNAL, type SignalKind } from './schema';

const NOW = 1_800_000_000_000;
const F = 'family-1';
const U = 'child-uid-1';
let n = 0;
const id = (kind: SignalKind = 'sos') => makeSignalId(kind, NOW + n++, () => (n % 10) / 10);

function add(state: SignalState, kind: SignalKind, now: number, extra: object = {}) {
  return startSignal(state, { kind, familyId: F, uid: U, now, id: id(kind), ...extra });
}

describe('signal ids', () => {
  it('are valid for the server: 16 to 64 letters, digits, _ and -', () => {
    for (const kind of ['sos', 'pickup', 'ok'] as const) {
      const v = makeSignalId(kind, NOW, Math.random);
      expect(v.length).toBeGreaterThanOrEqual(SIGNAL.idMinLength);
      expect(v.length).toBeLessThanOrEqual(SIGNAL.idMaxLength);
      expect(v).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });
});

describe('startSignal: one press, one entry', () => {
  it('creates an entry with a cancel window and the press time', () => {
    const r = add(emptyState(), 'sos', NOW, { holdMs: SIGNAL.cancelWindowMs });
    expect(r.created).toBe(true);
    const e = r.state.queue[0]!;
    expect(e.pressedAt).toBe(NOW);
    expect(e.notBefore).toBe(NOW + SIGNAL.cancelWindowMs);
    expect(e.attempts).toBe(0);
    expect(r.state.last.sos?.id).toBe(e.id);
  });

  it('merges a double tap into the first press (same kind while it is still queued)', () => {
    const a = add(emptyState(), 'ok', NOW);
    const b = add(a.state, 'ok', NOW + 50);
    expect(b.created).toBe(false);
    expect(b.id).toBe(a.id);
    expect(b.state.queue).toHaveLength(1);
  });

  it('merges a rapid repeat after the first was stored (repeat guard window)', () => {
    let s = add(emptyState(), 'sos', NOW).state;
    const id1 = s.queue[0]!.id;
    s = recordSuccess(s, id1, { status: 'accepted', pushAttempted: true, receivedAt: NOW });
    const again = add(s, 'sos', NOW + REPEAT_GUARD_MS.sos - 1);
    expect(again.created).toBe(false);
    expect(again.id).toBe(id1);
    expect(again.state.queue).toHaveLength(0);
  });

  it('allows a new press once the repeat guard window has passed', () => {
    let s = add(emptyState(), 'sos', NOW).state;
    s = recordSuccess(s, s.queue[0]!.id, {
      status: 'accepted',
      pushAttempted: true,
      receivedAt: NOW,
    });
    const again = add(s, 'sos', NOW + REPEAT_GUARD_MS.sos);
    expect(again.created).toBe(true);
  });

  it('allows a new press right after a cancelled one', () => {
    let s = add(emptyState(), 'sos', NOW, { holdMs: 5000 }).state;
    s = cancelEntry(s, s.queue[0]!.id, false);
    expect(s.queue).toHaveLength(0);
    expect(add(s, 'sos', NOW + 1000).created).toBe(true);
  });

  it('keeps kinds apart', () => {
    const a = add(emptyState(), 'sos', NOW);
    expect(add(a.state, 'pickup', NOW).created).toBe(true);
  });

  it('merges an "I\'m safe" by the signal it answers, and does not touch the last I\'m OK', () => {
    const sos = add(emptyState(), 'sos', NOW);
    const safe = add(sos.state, 'ok', NOW + 1000, { resolvesId: sos.id });
    expect(safe.created).toBe(true);
    expect(safe.state.last.ok).toBeUndefined();
    const twice = add(safe.state, 'ok', NOW + 1100, { resolvesId: sos.id });
    expect(twice.created).toBe(false);
    expect(twice.id).toBe(safe.id);
  });
});

describe('cap', () => {
  it("never holds more than the cap; drops the oldest I'm OK first and keeps the SOS and the new entry", () => {
    let s = add(emptyState(), 'ok', NOW).state;
    s = add(s, 'pickup', NOW + 1).state;
    const sos = add(s, 'sos', NOW + 2);
    s = add(sos.state, 'ok', NOW + 3, { resolvesId: 'a'.repeat(20) }).state;
    expect(s.queue).toHaveLength(QUEUE_CAP);
    const extra = add(s, 'ok', NOW + 4, { resolvesId: 'b'.repeat(20) });
    expect(extra.state.queue).toHaveLength(QUEUE_CAP);
    expect(extra.state.queue.some((e) => e.kind === 'ok' && !e.resolvesId)).toBe(false);
    expect(queuedEntry(extra.state, sos.id)).not.toBeNull();
    expect(queuedEntry(extra.state, extra.id)).not.toBeNull();
  });

  it('never drops the entry being added', () => {
    const q: QueuedSignal[] = Array.from({ length: QUEUE_CAP + 2 }, (_, i) => ({
      id: id('sos'),
      kind: 'sos',
      familyId: F,
      uid: U,
      pressedAt: NOW + i,
      notBefore: 0,
      attempts: 0,
      nextAttemptAt: 0,
    }));
    const keep = q[0]!.id;
    expect(capQueue(q, keep).some((e) => e.id === keep)).toBe(true);
  });
});

describe('persistence shape', () => {
  it('a full queue with real-size ids (20 character family id, 28 character uid) fits the store', () => {
    let cur = emptyState();
    for (let i = 0; i < QUEUE_CAP; i++) {
      cur = startSignal(cur, {
        kind: 'sos',
        familyId: 'A'.repeat(20),
        uid: 'B'.repeat(28),
        now: NOW + i * 100_000,
        id: makeSignalId('sos', NOW + i, Math.random),
        holdMs: 5000,
        resolvesId: makeSignalId('sos', NOW - i, Math.random),
      }).state;
    }
    expect(cur.queue).toHaveLength(QUEUE_CAP);
    expect(fitsStore(cur)).toBe(true);
    expect(serializeState(cur).length).toBeLessThan(STORE_LIMIT_BYTES / 1.8);
  });

  it('round-trips through the store format (restart restore)', () => {
    let s = add(emptyState(), 'sos', NOW, { holdMs: 5000 }).state;
    s = recordFailure(s, s.queue[0]!.id, NOW + 6000);
    s = add(s, 'pickup', NOW + 7000).state;
    expect(parseState(serializeState(s))).toEqual(s);
  });

  it('turns garbage into an empty state instead of crashing', () => {
    for (const raw of [null, '', 'not json', '{"v":2}', '[]', '{"v":1,"queue":"x"}']) {
      expect(parseState(raw).queue).toEqual([]);
    }
  });

  it('drops malformed entries and duplicates but keeps the good ones', () => {
    const good = add(emptyState(), 'sos', NOW).state;
    const e = good.queue[0]!;
    const raw = JSON.stringify({
      v: 1,
      queue: [e, e, { ...e, id: 'short' }, { ...e, id: 'z'.repeat(20), kind: 'nope' }, null],
      last: { sos: { id: 'bad id', familyId: F, at: 1 } },
    });
    const parsed = parseState(raw);
    expect(parsed.queue.map((x) => x.id)).toEqual([e.id]);
    expect(parsed.last.sos).toBeUndefined();
  });
});

describe('age-out', () => {
  it('drops an entry the server would refuse as too old and says so', () => {
    const s = add(emptyState(), 'sos', NOW).state;
    const out = ageOut(s, NOW + QUEUE_MAX_AGE_MS);
    expect(out.queue).toHaveLength(0);
    expect(out.last.sos?.outcome).toBe('expired');
  });
  it('keeps a younger entry', () => {
    const s = add(emptyState(), 'sos', NOW).state;
    expect(ageOut(s, NOW + QUEUE_MAX_AGE_MS - 1).queue).toHaveLength(1);
  });
  it('is shorter than the time the server accepts', () => {
    expect(QUEUE_MAX_AGE_MS).toBeLessThan(24 * 60 * 60 * 1000);
  });
});

describe('backoff and send order', () => {
  it('backs off 5 s, 15 s, 30 s, 1 min, 2 min, then 5 min at most', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map(backoffMs)).toEqual([
      5000, 15000, 30000, 60000, 120000, 300000, 300000, 300000,
    ]);
  });

  it('waits out the backoff but "send now" skips it, never the cancel window', () => {
    let s = add(emptyState(), 'sos', NOW, { holdMs: 5000 }).state;
    expect(dueEntries(s, NOW + 1000)).toHaveLength(0); // cancel window
    expect(dueEntries(s, NOW + 5000)).toHaveLength(1);
    s = recordFailure(s, s.queue[0]!.id, NOW + 5000);
    expect(dueEntries(s, NOW + 5001)).toHaveLength(0); // backoff
    expect(dueEntries(sendNow(s, NOW + 5001), NOW + 5001)).toHaveLength(1);
    const fresh = add(emptyState(), 'sos', NOW, { holdMs: 5000 }).state;
    expect(dueEntries(sendNow(fresh, NOW + 100), NOW + 100)).toHaveLength(0);
  });

  it('sends SOS before pick-up before I\'m OK, and "I\'m safe" after its signal', () => {
    let s = add(emptyState(), 'ok', NOW).state;
    s = add(s, 'pickup', NOW + 1).state;
    const sos = add(s, 'sos', NOW + 2);
    s = add(sos.state, 'ok', NOW + 3, { resolvesId: sos.id }).state;
    const kinds = dueEntries(s, NOW + 10).map((e) => `${e.kind}${e.resolvesId ? '*' : ''}`);
    expect(kinds).toEqual(['sos', 'pickup', 'ok']); // the "I'm safe" waits for its SOS
    s = recordSuccess(s, sos.id, { status: 'accepted', pushAttempted: true, receivedAt: NOW });
    expect(dueEntries(s, NOW + 10).map((e) => `${e.kind}${e.resolvesId ? '*' : ''}`)).toContain(
      'ok*',
    );
  });
});

describe('cancel', () => {
  it('cancels a press that has not been tried', () => {
    const s = add(emptyState(), 'sos', NOW, { holdMs: 5000 }).state;
    const out = cancelEntry(s, s.queue[0]!.id, false);
    expect(out.queue).toHaveLength(0);
    expect(out.last.sos?.outcome).toBe('cancelled');
  });
  it('refuses while a call is running', () => {
    const s = add(emptyState(), 'sos', NOW).state;
    expect(cancelEntry(s, s.queue[0]!.id, true)).toBe(s);
  });
  it('refuses after a failed try: that call may have reached the family service', () => {
    let s = add(emptyState(), 'sos', NOW).state;
    s = recordFailure(s, s.queue[0]!.id, NOW);
    expect(cancelEntry(s, s.queue[0]!.id, false)).toBe(s);
  });
});

describe('identity', () => {
  it('drops entries from another family or sign-in', () => {
    let s = add(emptyState(), 'sos', NOW).state;
    s = add(s, 'pickup', NOW).state;
    const out = dropOtherIdentity(s, 'other-family', U);
    expect(out.queue).toHaveLength(0);
    expect(out.last.sos?.outcome).toBe('dropped');
    expect(dropOtherIdentity(s, F, U).queue).toHaveLength(2);
    expect(dropOtherIdentity(s, F, 'someone-else').queue).toHaveLength(0);
  });
});
