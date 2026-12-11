import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createSender,
  createSignalStore,
  startSignalSync,
  classifyFailure,
  type QueueStorage,
} from './signalSender';
import {
  QUEUE_MAX_AGE_MS,
  cancelEntry,
  emptyState,
  fitsStore,
  makeSignalId,
  queuedEntry,
  startSignal,
  type SignalState,
} from './signalQueue';
import { handleMembershipLost, handleSignOut, registerLocalStateCleaner } from './membership';
import type { SendSignalRequest, SendSignalResponse, SignalKind } from './schema';

const F = 'family-1';
const U = 'child-uid-1';
let clock = 1_800_000_000_000;
const now = () => clock;
let counter = 0;
const newId = (kind: SignalKind) =>
  makeSignalId(kind, clock + counter++, () => (counter % 10) / 10);

/** The phone's secure store: a map that survives "restarts" (new store and sender over the same map). */
function memoryStorage() {
  const box = { value: null as string | null, failWrites: 0 };
  const storage: QueueStorage = {
    read: async () => box.value,
    write: async (v) => {
      if (box.failWrites > 0) {
        box.failWrites--;
        throw new Error('disk full');
      }
      box.value = v;
    },
    remove: async () => {
      box.value = null;
    },
  };
  return { box, storage };
}

/** The family service as the phone sees it: the same id is stored once and pushed once. */
function fakeServer() {
  const stored = new Map<string, SendSignalRequest>();
  const calls: SendSignalRequest[] = [];
  let pushes = 0;
  const server = {
    stored,
    calls,
    get pushes() {
      return pushes;
    },
    /** Set to make the next calls fail with this error (offline, denied, ...). */
    failWith: null as unknown,
    /** The call lands on the server but the answer never comes back. */
    landThenHang: false,
    hang: false,
    send: async (req: SendSignalRequest): Promise<SendSignalResponse> => {
      calls.push(req);
      if (server.hang) return new Promise(() => undefined);
      if (server.failWith) throw server.failWith;
      const duplicate = stored.has(req.id);
      if (!duplicate) {
        stored.set(req.id, req);
        if (req.kind !== 'ok') pushes++;
      }
      if (server.landThenHang) return new Promise(() => undefined);
      return {
        signalId: req.id,
        status: 'accepted',
        receivedAt: clock,
        pushAttempted: req.kind !== 'ok',
        duplicate,
      };
    },
  };
  return server;
}

function phone(
  opts: {
    server?: ReturnType<typeof fakeServer>;
    box?: ReturnType<typeof memoryStorage>;
    identity?: () => Promise<{ familyId: string | null; uid: string | null }>;
    timeoutMs?: number;
  } = {},
) {
  const server = opts.server ?? fakeServer();
  const mem = opts.box ?? memoryStorage();
  const store = createSignalStore(mem.storage);
  const sender = createSender({
    store,
    send: server.send,
    identity: opts.identity ?? (async () => ({ familyId: F, uid: U })),
    now,
    timeoutMs: opts.timeoutMs ?? 50,
  });
  const press = async (kind: SignalKind, extra: { holdMs?: number; resolvesId?: string } = {}) => {
    let id = '';
    let created = false;
    await store.update((s) => {
      const r = startSignal(s, {
        kind,
        familyId: F,
        uid: U,
        now: clock,
        id: newId(kind),
        ...extra,
      });
      id = r.id;
      created = r.created;
      return r.state;
    });
    return { id, created };
  };
  return { server, mem, store, sender, press };
}

describe('press while online', () => {
  it('stores exactly one signal and sends one push, and the queue empties', async () => {
    const p = phone();
    const { id } = await p.press('sos');
    const reports = await p.sender.flush(true);
    expect(reports).toEqual([{ id, result: 'sent', duplicate: false }]);
    expect(p.server.stored.size).toBe(1);
    expect(p.server.pushes).toBe(1);
    const s = await p.store.read();
    expect(s.queue).toHaveLength(0);
    expect(s.last.sos?.confirmed).toEqual({
      status: 'accepted',
      pushAttempted: true,
      receivedAt: clock,
    });
  });

  it('a double tap and a rapid repeat make one signal', async () => {
    const p = phone();
    await Promise.all([p.press('ok'), p.press('ok'), p.press('ok')]);
    await p.sender.flush(true);
    await p.press('ok');
    await p.sender.flush(true);
    expect(p.server.stored.size).toBe(1);
  });

  it('two flushes at the same moment send the entry once', async () => {
    const p = phone();
    await p.press('pickup');
    await Promise.all([p.sender.flush(true), p.sender.flush(true), p.sender.flush(false)]);
    expect(p.server.calls).toHaveLength(1);
    expect(p.server.pushes).toBe(1);
  });
});

describe('offline, then online', () => {
  it('keeps the press, backs off, and sends with the same id when the network is back', async () => {
    const p = phone();
    const { id } = await p.press('sos');
    p.server.failWith = { code: 'functions/unavailable' };
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'retry' });
    let s = await p.store.read();
    expect(queuedEntry(s, id)?.attempts).toBe(1);
    expect(p.server.stored.size).toBe(0);

    // Still inside the backoff: a plain tick sends nothing.
    p.server.failWith = null;
    expect(await p.sender.flush(false)).toEqual([]);
    // The app comes to the front: "send now".
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'sent', duplicate: false });
    s = await p.store.read();
    expect(s.queue).toHaveLength(0);
    expect(p.server.stored.size).toBe(1);
    expect(p.server.pushes).toBe(1);
    expect(p.server.calls.map((c) => c.id)).toEqual([id, id]);
  });

  it('keeps retrying with the same id after App Check or sign-in errors (unauthenticated)', async () => {
    const p = phone();
    await p.press('sos');
    p.server.failWith = { code: 'functions/unauthenticated' };
    expect((await p.sender.flush(true))[0]?.result).toBe('retry');
    expect((await p.store.read()).queue).toHaveLength(1);
  });
});

describe('retry after a timeout', () => {
  it('a call that never answers times out and is retried', async () => {
    const p = phone({ timeoutMs: 10 });
    const { id } = await p.press('sos');
    p.server.hang = true;
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'retry' });
    p.server.hang = false;
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'sent', duplicate: false });
    expect(p.server.pushes).toBe(1);
  });

  it('a call that landed but whose answer was lost: the retry is a duplicate, still one signal and one push', async () => {
    const p = phone({ timeoutMs: 10 });
    const { id } = await p.press('sos');
    p.server.landThenHang = true;
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'retry' });
    expect(p.server.stored.size).toBe(1);
    p.server.landThenHang = false;
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'sent', duplicate: true });
    expect(p.server.stored.size).toBe(1);
    expect(p.server.pushes).toBe(1);
    expect((await p.store.read()).queue).toHaveLength(0);
  });
});

describe('the queue survives an app restart', () => {
  it('a press saved before the app died is sent by the next start, once', async () => {
    const mem = memoryStorage();
    const server = fakeServer();
    const first = phone({ server, box: mem });
    const { id } = await first.press('sos');
    // The app is killed here: nothing was sent. A new process reads the same secure store.
    const second = phone({ server, box: mem });
    expect((await second.store.read()).queue.map((e) => e.id)).toEqual([id]);
    await second.sender.flush(true);
    expect(server.stored.size).toBe(1);
    expect(server.pushes).toBe(1);
    // A third start finds nothing left to send.
    const third = phone({ server, box: mem });
    expect(await third.sender.flush(true)).toEqual([]);
    expect(server.calls).toHaveLength(1);
  });

  it('the app died after the server stored it but before the entry was removed: the restart is a duplicate, not a second push', async () => {
    const mem = memoryStorage();
    const server = fakeServer();
    const first = phone({ server, box: mem });
    const { id } = await first.press('sos');
    mem.box.failWrites = 1; // the write that removes the entry fails
    expect((await first.sender.flush(true))[0]?.result).toBe('retry');
    expect(server.stored.size).toBe(1);
    const second = phone({ server, box: mem });
    expect((await second.sender.flush(true))[0]).toEqual({ id, result: 'sent', duplicate: true });
    expect(server.stored.size).toBe(1);
    expect(server.pushes).toBe(1);
  });

  it('keeps the cancel window across a restart (not sent early)', async () => {
    const mem = memoryStorage();
    const server = fakeServer();
    const first = phone({ server, box: mem });
    await first.press('sos', { holdMs: 5000 });
    const second = phone({ server, box: mem });
    expect(await second.sender.flush(true)).toEqual([]);
    clock += 5000;
    expect(await second.sender.flush(false)).toHaveLength(1);
  });
});

describe('refusals do not loop', () => {
  it('removed child (permission-denied): dropped as refused, never retried', async () => {
    const p = phone();
    const { id } = await p.press('sos');
    p.server.failWith = { code: 'functions/permission-denied' };
    expect((await p.sender.flush(true))[0]).toEqual({ id, result: 'refused' });
    const s = await p.store.read();
    expect(s.queue).toHaveLength(0);
    expect(s.last.sos?.outcome).toBe('refused');
    await p.sender.flush(true);
    expect(p.server.calls).toHaveLength(1);
  });

  it('over the hourly limit: dropped as limited', async () => {
    const p = phone();
    await p.press('sos');
    p.server.failWith = { code: 'functions/resource-exhausted' };
    expect((await p.sender.flush(true))[0]?.result).toBe('limited');
    expect((await p.store.read()).last.sos?.outcome).toBe('limited');
  });

  it('classifies codes', () => {
    expect(classifyFailure({ code: 'functions/invalid-argument' })).toBe('invalid');
    expect(classifyFailure({ code: 'functions/failed-precondition' })).toBe('invalid');
    expect(classifyFailure({ code: 'functions/internal' })).toBe('retry');
    expect(classifyFailure(new Error('x'))).toBe('retry');
    expect(classifyFailure(null)).toBe('retry');
  });
});

describe('sign-out, other family, and old entries', () => {
  it('sign-out clears the queue: nothing is sent afterwards', async () => {
    const p = phone();
    await p.press('sos');
    await p.store.clear(); // the registered cleaner
    expect(await p.sender.flush(true)).toEqual([]);
    expect(p.server.calls).toHaveLength(0);
    expect(p.mem.box.value).toBeNull();
  });

  it('the real sign-out and removal paths run the registered cleaner, so a queued SOS is forgotten', async () => {
    const deps = { removeDeviceToken: async () => {}, signOut: async () => {} };
    for (const run of [() => handleSignOut(deps), () => handleMembershipLost(deps)]) {
      const p = phone();
      await p.press('sos');
      const off = registerLocalStateCleaner('signalQueue', () => p.store.clear());
      const result = await run();
      off();
      expect('failedSteps' in result ? result.failedSteps : []).toEqual([]);
      expect((await p.store.read()).queue).toHaveLength(0);
      expect(await p.sender.flush(true)).toEqual([]);
      expect(p.server.calls).toHaveLength(0);
    }
  });

  it('with no sign-in the entry waits and nothing is sent', async () => {
    const p = phone({ identity: async () => ({ familyId: F, uid: null }) });
    await p.press('sos');
    expect(await p.sender.flush(true)).toEqual([]);
    expect(p.server.calls).toHaveLength(0);
    expect((await p.store.read()).queue).toHaveLength(1);
  });

  it('an entry from another family or account is dropped, not sent', async () => {
    const mem = memoryStorage();
    const first = phone({ box: mem });
    await first.press('sos');
    const server = fakeServer();
    const other = phone({
      box: mem,
      server,
      identity: async () => ({ familyId: 'another', uid: U }),
    });
    expect(await other.sender.flush(true)).toEqual([]);
    expect(server.calls).toHaveLength(0);
    expect((await other.store.read()).queue).toHaveLength(0);
  });

  it('an entry too old for the server is dropped as expired, not sent', async () => {
    const p = phone();
    await p.press('sos');
    clock += QUEUE_MAX_AGE_MS;
    expect(await p.sender.flush(true)).toEqual([]);
    expect(p.server.calls).toHaveLength(0);
    expect((await p.store.read()).last.sos?.outcome).toBe('expired');
  });
});

describe('cancel versus send', () => {
  it('a cancel inside the window sends nothing', async () => {
    const p = phone();
    const { id } = await p.press('sos', { holdMs: 5000 });
    await p.store.update((s) => cancelEntry(s, id, p.sender.inFlight().has(id)));
    clock += 6000;
    expect(await p.sender.flush(true)).toEqual([]);
    expect(p.server.calls).toHaveLength(0);
    expect((await p.store.read()).last.sos?.outcome).toBe('cancelled');
  });

  it('a cancel while the call is running is refused, so the screen never says "nothing was sent" for it', async () => {
    const p = phone({ timeoutMs: 30 });
    const { id } = await p.press('sos');
    p.server.hang = true;
    const run = p.sender.flush(true);
    await new Promise((r) => setTimeout(r, 5));
    expect(p.sender.inFlight().has(id)).toBe(true);
    await p.store.update((s) => cancelEntry(s, id, p.sender.inFlight().has(id)));
    expect(queuedEntry(await p.store.read(), id)).not.toBeNull();
    await run;
  });

  it('a cancel that lands before the sender looks at the entry wins: nothing is sent', async () => {
    const p = phone();
    const { id } = await p.press('sos');
    // Cancel and flush started in the same turn: the store runs them one after the other.
    const cancel = p.store.update((s) => cancelEntry(s, id, p.sender.inFlight().has(id)));
    const run = p.sender.flush(true);
    await Promise.all([cancel, run]);
    const sent = p.server.calls.length;
    const s = await p.store.read();
    // Either the cancel won (no call, entry gone) or the send won (one call, entry gone): never both.
    expect(s.queue).toHaveLength(0);
    if (s.last.sos?.outcome === 'cancelled') expect(sent).toBe(0);
    else expect(sent).toBe(1);
  });
});

describe('the store', () => {
  it('a press made while the sender is working is not lost', async () => {
    const p = phone({ timeoutMs: 30 });
    await p.press('sos');
    p.server.hang = true;
    const run = p.sender.flush(true);
    await new Promise((r) => setTimeout(r, 5));
    const second = await p.press('pickup');
    await run;
    p.server.hang = false;
    await p.sender.flush(true);
    expect(p.server.stored.has(second.id)).toBe(true);
  });

  it('a failed save rejects and leaves the old state, so the screen never claims "saved"', async () => {
    const p = phone();
    p.mem.box.failWrites = 1;
    await expect(p.press('sos')).rejects.toThrow('disk full');
    expect((await p.store.read()).queue).toHaveLength(0);
    expect((await p.press('sos')).created).toBe(true);
  });

  it('notifies listeners after each saved change', async () => {
    const p = phone();
    const seen: SignalState[] = [];
    p.store.subscribe((s) => seen.push(s));
    await p.press('ok');
    await p.sender.flush(true);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.at(-1)?.queue).toHaveLength(0);
  });
});

describe('send order', () => {
  it('sends SOS first, then pick-up, then I\'m OK, then the "I\'m safe" after its SOS', async () => {
    const p = phone();
    await p.press('ok');
    await p.press('pickup');
    const sos = await p.press('sos');
    await p.press('ok', { resolvesId: sos.id });
    await p.sender.flush(true);
    await p.sender.flush(true);
    expect(p.server.calls.map((c) => c.kind + (c.resolvesId ? '*' : ''))).toEqual([
      'sos',
      'pickup',
      'ok',
      'ok*',
    ]);
  });
});

describe('start-up sync (a saved press sends without visiting any tab)', () => {
  const setup = async () => {
    const mem = memoryStorage();
    const server = fakeServer();
    const first = phone({ server, box: mem });
    const { id } = await first.press('sos');
    // The app was stopped. A new process starts and mounts only the sync, no screen.
    const second = phone({ server, box: mem });
    let foreground: () => void = () => undefined;
    let unsubscribed = false;
    const stop = startSignalSync({
      sender: second.sender,
      store: second.store,
      onForeground: (cb) => {
        foreground = cb;
        return () => {
          unsubscribed = true;
        };
      },
      tickMs: 10,
    });
    return { server, second, id, stop, fire: () => foreground(), unsub: () => unsubscribed };
  };

  it('sends the saved press at start', async () => {
    const t = await setup();
    await vi.waitFor(() => expect(t.server.stored.has(t.id)).toBe(true));
    expect(t.server.pushes).toBe(1);
    t.stop();
  });

  it('sends again when the app comes to the front, skipping the backoff', async () => {
    const t = await setup();
    await vi.waitFor(() => expect(t.server.stored.has(t.id)).toBe(true));
    const p = phone();
    let fire: () => void = () => undefined;
    p.server.failWith = { code: 'functions/unavailable' };
    await p.press('pickup');
    const stop = startSignalSync({
      sender: p.sender,
      store: p.store,
      onForeground: (cb) => ((fire = cb), () => undefined),
      tickMs: 100_000,
    });
    await vi.waitFor(() => expect(p.server.calls.length).toBe(1));
    p.server.failWith = null;
    fire();
    await vi.waitFor(() => expect(p.server.stored.size).toBe(1));
    stop();
    t.stop();
  });

  it('stop removes the foreground listener', async () => {
    const t = await setup();
    t.stop();
    expect(t.unsub()).toBe(true);
  });

  it('without the sync nothing sends: the sender alone does not start itself', async () => {
    const mem = memoryStorage();
    const server = fakeServer();
    await phone({ server, box: mem }).press('sos');
    phone({ server, box: mem }); // a new start that mounts no sync
    await new Promise((r) => setTimeout(r, 30));
    expect(server.calls).toHaveLength(0);
  });
});

describe('the store refuses an oversize state', () => {
  it('rejects the update and writes nothing', async () => {
    const mem = memoryStorage();
    const store = createSignalStore(mem.storage);
    await store.update(
      () =>
        startSignal(emptyState(), { kind: 'ok', familyId: F, uid: U, now: clock, id: newId('ok') })
          .state,
    );
    const before = mem.box.value;
    const big: SignalState = {
      v: 1,
      queue: Array.from({ length: 12 }, (_, i) => ({
        id: `sos-${'x'.repeat(30)}${i}`,
        kind: 'sos' as const,
        familyId: 'f'.repeat(100),
        uid: 'u'.repeat(100),
        pressedAt: clock,
        notBefore: clock,
        attempts: 0,
        nextAttemptAt: clock,
      })),
      last: {},
    };
    expect(fitsStore(big)).toBe(false);
    await expect(store.update(() => big)).rejects.toThrow(/larger/);
    expect(mem.box.value).toBe(before);
    expect((await store.read()).queue).toHaveLength(1);
  });
});

describe('wiring in the child app', () => {
  const app = (rel: string) => readFileSync(resolve(__dirname, '../../../apps/child', rel), 'utf8');
  it('registers the queue cleaner for sign-out and removal, and loads it at start', () => {
    expect(app('src/signals.ts')).toContain("registerLocalStateCleaner('signalQueue'");
    expect(app('app/_layout.tsx')).toContain("import '../src/signals';");
  });
  it('the root layout mounts the sync once, only when paired, and the screens do not start sending', () => {
    const layout = app('app/_layout.tsx');
    expect(layout).toContain("import { SignalSync } from '../src/SignalSync';");
    expect(layout).toMatch(/route === 'paired' \? <SignalSync \/> : null/);
    expect(app('src/SignalSync.tsx')).toContain('startSignalSync(');
    expect(app('src/useSignals.ts')).not.toMatch(/sender\.flush\(/);
    expect(app('app/(tabs)/sos.tsx')).not.toMatch(/sender\.flush\(/);
  });
  it('sends through the queue, never straight from a screen', () => {
    for (const rel of ['app/(tabs)/sos.tsx', 'app/(tabs)/check-in.tsx', 'src/useSignals.ts']) {
      expect(app(rel)).not.toMatch(/\bsendSignal\(/);
    }
    expect(app('src/signals.ts')).toContain('send: sendSignal');
  });
});
