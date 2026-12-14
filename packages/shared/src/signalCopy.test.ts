import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { describeAlert, type AlertWithId } from './alertsModel';
import { CAPABILITIES } from './capabilities';
import { PAIRING_NOTICE } from './childSession';
import { DISCLOSURE } from './locationSharing';
import { bannerForMessage, permissionView } from './notificationRouting';
import { SIGNAL, type SignalAlertDoc, type SignalKind } from './schema';
import { describeLocationForSos, describeSignal } from './signalFlow';
import { FORBIDDEN_PHRASES, SIGNAL_COPY, forbiddenIn } from './signalCopy';
import type { Outcome } from './signalQueue';
import { CHILD_COPY } from './childCopy';
import { PARENT_COPY } from './parentCopy';
import { SHELL_COPY } from './shellCopy';
import { GALLERY_COPY } from '../../ui/src/galleryCopy';

const ROOT = resolve(__dirname, '../../..');
const T = 1_800_000_000_000;

/** Every string the child app can show about SOS and check-ins, from every state. */
function childStrings(): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      for (const arg of ['SOS', 1, 2, 5, "I'm OK", 'Pick me up'] as const) {
        try {
          const r = (v as (a: unknown) => unknown)(arg);
          walk(r);
        } catch {
          /* wrong argument type for this function: skip */
        }
      }
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(SIGNAL_COPY);
  walk(PAIRING_NOTICE);
  walk(DISCLOSURE);
  walk(GALLERY_COPY);
  walk(SHELL_COPY);
  walk(CHILD_COPY);
  walk(PARENT_COPY);
  for (const c of CAPABILITIES) out.push(c.title, c.childText);

  const kinds: SignalKind[] = ['sos', 'pickup', 'ok'];
  const outcomes: Outcome[] = ['cancelled', 'expired', 'limited', 'refused', 'invalid', 'dropped'];
  for (const kind of kinds) {
    const press = { id: `${kind}-0000000000000000`, familyId: 'f', at: T };
    const base = { kind, press, queued: null, sending: false, server: null, safeQueued: false };
    const q = {
      id: press.id,
      kind,
      familyId: 'f',
      uid: 'u',
      pressedAt: T,
      notBefore: T,
      attempts: 0,
      nextAttemptAt: T,
    };
    const views = [
      describeSignal({ ...base, queued: q, now: T + 10 }),
      describeSignal({ ...base, queued: { ...q, notBefore: T + 5000 }, now: T + 10 }),
      describeSignal({ ...base, queued: { ...q, attempts: 3 }, now: T + 10 }),
      describeSignal({ ...base, queued: { ...q, attempts: 1 }, sending: true, now: T + 10 }),
      describeSignal({ ...base, queued: q, now: T + 23 * 3600_000 }),
      ...outcomes.map((outcome) =>
        describeSignal({ ...base, press: { ...press, outcome }, now: T + 10 }),
      ),
    ];
    for (const push of [true, false]) {
      for (const status of ['accepted', 'acknowledged', 'cancelled'] as const) {
        for (const age of [1000, SIGNAL.unacknowledgedAfterMs + 1000]) {
          for (const safeAt of [null, T + 5]) {
            for (const safeQueued of [false, true]) {
              views.push(
                describeSignal({
                  ...base,
                  safeQueued,
                  server: { status, pushAttempted: push, receivedAt: T, ackAt: null, safeAt },
                  now: T + age,
                }),
              );
            }
          }
        }
      }
    }
    for (const v of views) out.push(v.headline, ...v.lines);
  }
  for (const stored of [null, { ts: T - 90_000 }]) {
    for (const sharing of ['on', 'off', 'not_available', null] as const) {
      out.push(...describeLocationForSos({ stored, sharing, now: T }));
    }
  }
  return out;
}

/** Every string the parent app can show about SOS and check-ins. */
function parentStrings(): string[] {
  const out: string[] = [];
  const kinds: SignalAlertDoc['type'][] = ['sos', 'pickup', 'ok'];
  for (const type of kinds) {
    for (const status of ['accepted', 'acknowledged', 'cancelled'] as const) {
      for (const fix of [null, { lat: 1, lng: 2, accuracy: 10, ts: T, ageAtPressMs: 90_000 }]) {
        for (const sharing of ['on', 'off', null] as const) {
          for (const now of [T + 1000, T + SIGNAL.unacknowledgedAfterMs + 1000]) {
            const doc: AlertWithId = {
              id: 'a',
              type,
              childUid: 'k',
              childName: 'Mia',
              signalId: 's',
              at: T,
              createdAt: T,
              status,
              ackAt: null,
              safeAt: status === 'cancelled' ? T : null,
              locationState: fix ? 'fix' : 'none',
              sharing,
              fix,
            };
            const v = describeAlert(doc, now);
            out.push(v.title, ...v.lines);
          }
        }
      }
    }
  }
  for (const type of kinds) {
    const b = bannerForMessage(
      {
        notification: { title: 'SOS from Mia', body: 'Pressed just now.' },
        data: { type, familyId: 'f', alertId: 'a' },
      },
      'f',
    );
    if (b) out.push(b.title, b.body);
  }
  for (const s of ['granted', 'denied', 'never_ask_again', 'unknown'] as const) {
    const v = permissionView(s as never);
    out.push(...Object.values(v).filter((x): x is string => typeof x === 'string'));
  }
  return out;
}

const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function files(dir: string, exts: string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? files(join(dir, d.name), exts)
      : exts.some((e) => d.name.endsWith(e))
        ? [join(dir, d.name)]
        : [],
  );
}

describe('copy: the forbidden-phrase list works', () => {
  it.each([
    'Your parents have been alerted.',
    'Parents are notified.',
    'Help is on the way.',
    'Delivery is guaranteed.',
    'Your parents received it.',
    'It always works.',
    'Emergency services will come.',
    'Your parents know.',
    'Sent to your parents.',
  ])('catches: %s', (text) => {
    expect(forbiddenIn(text).length).toBeGreaterThan(0);
  });
  it('does not flag the honest wording', () => {
    for (const ok of [
      'A push was sent to parent phones. That means Google accepted it. It does not mean a parent has seen it.',
      'Kinwren does not call emergency services.',
      'No push was sent.',
    ]) {
      expect(forbiddenIn(ok)).toEqual([]);
    }
  });
});

describe('copy: no child string claims a result Kinwren cannot know', () => {
  const strings = childStrings();
  it('scans a meaningful number of strings', () =>
    expect(new Set(strings).size).toBeGreaterThan(40));
  it.each(FORBIDDEN_PHRASES.map((r) => [r.source, r] as const))(
    'no child string matches %s',
    (_n, re) => {
      expect(strings.filter((s) => re.test(s))).toEqual([]);
    },
  );
  it('no string says sharing stops only when a parent removes the phone', () => {
    const bad = /\b(only|just)\b[^.]*\b(parent|parents)\b[^.]*\bremoves?\b/i;
    expect(strings.filter((s) => bad.test(s))).toEqual([]);
  });
});

describe('copy: no parent string claims a result Kinwren cannot know', () => {
  const strings = parentStrings();
  it('scans a meaningful number of strings', () =>
    expect(new Set(strings).size).toBeGreaterThan(8));
  it.each(FORBIDDEN_PHRASES.map((r) => [r.source, r] as const))(
    'no parent string matches %s',
    (_n, re) => {
      expect(strings.filter((s) => re.test(s))).toEqual([]);
    },
  );
});

describe('copy: the source of every SOS and check-in screen', () => {
  const sources = [
    'apps/child/app/(tabs)/sos.tsx',
    'apps/child/app/(tabs)/check-in.tsx',
    'apps/child/src/SignalCard.tsx',
    'apps/child/src/useSignals.ts',
    'apps/child/src/signals.ts',
    'apps/parent/app/(tabs)/alerts.tsx',
    'packages/shared/src/alertsModel.ts',
    'packages/shared/src/notificationRouting.ts',
    'packages/shared/src/notificationPermission.ts',
    'functions/src/signals.ts',
    'functions/src/notify.ts',
    ...files(join(ROOT, 'apps/parent/src'), ['.ts', '.tsx']).map((f) => f.slice(ROOT.length + 1)),
  ];
  for (const rel of sources) {
    it(`${rel} has no forbidden phrase`, () => {
      const text = stripComments(readFileSync(join(ROOT, rel), 'utf8'));
      expect(forbiddenIn(text)).toEqual([]);
    });
  }
});

// The design system (docs/DESIGN.md) widens the scan: every file that can put words on a child's
// or a parent's screen, including the new component package and screens that do not exist yet.
const isTest = (f: string) => /\.test\.tsx?$/.test(f);
const rel = (f: string) => f.slice(ROOT.length + 1);

describe('copy: the new component package and the child app source', () => {
  const sources = [
    ...files(join(ROOT, 'packages/ui/src'), ['.ts', '.tsx'])
      .filter((f) => !isTest(f))
      .map(rel),
    ...files(join(ROOT, 'apps/child/src'), ['.ts', '.tsx'])
      .filter((f) => !isTest(f))
      .map(rel),
    ...files(join(ROOT, 'apps/child/app'), ['.ts', '.tsx'])
      .filter((f) => !isTest(f))
      .map(rel),
  ];
  it('finds the files', () => {
    expect(sources.filter((f) => f.startsWith('packages/ui/src/')).length).toBeGreaterThan(15);
    expect(sources.filter((f) => f.startsWith('apps/child/src/')).length).toBeGreaterThan(5);
  });
  for (const f of sources) {
    it(`${f} has no forbidden phrase`, () => {
      expect(forbiddenIn(stripComments(readFileSync(join(ROOT, f), 'utf8')))).toEqual([]);
    });
  }
});

describe('copy: screens the redesign will rebuild', () => {
  // A screen that holds a forbidden phrase fails here. A screen that does not exist yet is
  // scanned from the day it is added. (Nothing is pinned any more: the child Home no longer says
  // "always".)
  const KNOWN: Record<string, string[]> = {};
  const screens = [
    'apps/child/app/(tabs)/home.tsx',
    'apps/child/app/location.tsx',
    'apps/child/app/(tabs)/about.tsx',
    'apps/child/app/pair.tsx',
    'apps/parent/app/(tabs)/family.tsx',
  ];
  for (const f of screens) {
    const exists = existsSync(join(ROOT, f));
    it.skipIf(!exists)(`${f} has no forbidden phrase`, () => {
      const text = stripComments(readFileSync(join(ROOT, f), 'utf8'));
      expect(forbiddenIn(text)).toEqual(KNOWN[f] ?? []);
    });
  }
});

describe('copy: required honest sentences', () => {
  it('the SOS screen says best effort, mobile data, no emergency services and to call', () => {
    const t = SIGNAL_COPY.sosBestEffort;
    expect(t).toContain('Best effort');
    expect(t).toContain('mobile data');
    expect(t).toContain('does not call emergency services');
    expect(t).toContain('call your local emergency number');
  });
  it('the SOS and check-in capability texts name the hold and the cancel window from the contract', () => {
    const sos = CAPABILITIES.find((c) => c.id === 'sos')!.childText;
    expect(sos).toContain(`${SIGNAL.holdMs / 1000} seconds`);
    expect(sos).toContain(`${SIGNAL.cancelWindowMs / 1000} seconds`);
    expect(sos).toContain('best effort');
    expect(sos).toContain('does not call emergency services');
    expect(SIGNAL_COPY.sosIntro).toContain(`${SIGNAL.holdMs / 1000} seconds`);
    expect(SIGNAL_COPY.sosIntro).toContain(`${SIGNAL.cancelWindowMs / 1000} seconds`);
    const chk = CAPABILITIES.find((c) => c.id === 'checkIns')!.childText;
    expect(chk).toContain('best effort');
    expect(chk).toContain('sends no push');
  });
  it('the not-opened line uses the contract threshold', () => {
    expect(SIGNAL_COPY.notAcknowledged(SIGNAL.unacknowledgedAfterMs / 60_000)).toBe(
      'No parent has opened it after 5 minutes.',
    );
  });
  it('every child state ends with a way out for SOS: call a parent or the emergency number', () => {
    const v = describeSignal({
      kind: 'sos',
      press: { id: 'sos-0000000000000000', familyId: 'f', at: T },
      queued: null,
      sending: false,
      server: {
        status: 'accepted',
        pushAttempted: false,
        receivedAt: T,
        ackAt: null,
        safeAt: null,
      },
      safeQueued: false,
      now: T + 10,
    });
    expect(v.lines).toContain('Call a parent or your local emergency number now.');
  });
});
