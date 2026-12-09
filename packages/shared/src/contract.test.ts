// Functions and the security rules cannot import this package (DECISIONS.md #13), so they repeat a
// few values. This test fails when any copy drifts from schema.ts and capabilities.ts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as fn from '../../../functions/src/contract';
import { CAPABILITIES } from './capabilities';
import {
  ACTIVITY_DATA_KEYS,
  ALERT_TYPES,
  CALLABLES,
  CAPABILITY_STATES,
  CLIENT_TIME_WINDOW,
  LOCATION,
  LOCATION_LIMIT,
  MAX_NAME_LENGTH,
  PAIRING,
  PLACE_KINDS,
  PLACES,
  ROLES,
  SIGNAL,
  SIGNAL_KINDS,
  SIGNAL_STATUSES,
  paths,
} from './schema';

const rules = readFileSync(resolve(__dirname, '../../../firebase/firestore.rules'), 'utf8');
const listIn = (fnName: string): string[] => {
  const body = rules.slice(rules.indexOf(`function ${fnName}`));
  const m = /hasOnly\(\[([^\]]*)\]\)/.exec(body);
  return [...(m?.[1] ?? '').matchAll(/'(\w+)'/g)].map((x) => x[1]!);
};

const read = (rel: string) => readFileSync(resolve(__dirname, '../../../', rel), 'utf8');
const indexes = JSON.parse(read('firebase/firestore.indexes.json')) as {
  fieldOverrides: { collectionGroup: string; fieldPath: string; ttl: boolean }[];
};

describe('functions copy matches shared', () => {
  it('roles, names and callables', () => {
    expect([...fn.ROLES]).toEqual([...ROLES]);
    expect(fn.MAX_NAME_LENGTH).toBe(MAX_NAME_LENGTH);
    expect(fn.CALLABLES).toEqual(CALLABLES);
  });
  it('pairing parameters', () => {
    expect(fn.PAIRING.alphabet).toBe(PAIRING.alphabet);
    expect(fn.PAIRING.codeLength).toBe(PAIRING.codeLength);
    expect(fn.PAIRING.ttlMs).toBe(PAIRING.ttlMs);
  });
  it('location, place and write-limit parameters', () => {
    expect(fn.LOCATION).toEqual(LOCATION);
    expect(fn.LOCATION_LIMIT).toEqual(LOCATION_LIMIT);
    expect(fn.PLACES).toEqual(PLACES);
    expect([...fn.PLACE_KINDS]).toEqual([...PLACE_KINDS]);
  });
  it('client time window equals the location window', () => {
    expect(LOCATION.maxAgeMs).toBe(CLIENT_TIME_WINDOW.maxAgeMs);
    expect(LOCATION.maxFutureMs).toBe(CLIENT_TIME_WINDOW.maxFutureMs);
  });
  it('capability ids and states', () => {
    expect([...fn.CAPABILITY_IDS].sort()).toEqual(CAPABILITIES.map((c) => c.id).sort());
    expect([...fn.CAPABILITY_STATES].sort()).toEqual([...CAPABILITY_STATES].sort());
  });
});

describe('recovery pointer path', () => {
  it('is the same in shared, functions and the rules', () => {
    expect(paths.userFamilies('u1')).toBe(`users/u1/${fn.USER_FAMILIES_COLLECTION}`);
    expect(rules).toContain('match /users/{uid}/families/{familyId}');
  });
});

describe('security rules copy matches shared', () => {
  it('allow-lists the capability ids and the three states', () => {
    expect(listIn('validCapabilities').sort()).toEqual(CAPABILITIES.map((c) => c.id).sort());
    const states = /function capState\(v\)[^}]*\[([^\]]*)\]/.exec(rules)?.[1] ?? '';
    expect([...states.matchAll(/'(\w+)'/g)].map((x) => x[1]).sort()).toEqual(
      [...CAPABILITY_STATES].sort(),
    );
  });
  it('allow-lists the activity data keys', () => {
    expect(listIn('validActivityData').sort()).toEqual([...ACTIVITY_DATA_KEYS].sort());
  });
  it('uses the same client time window', () => {
    expect(rules).toContain(`request.time.toMillis() - ${CLIENT_TIME_WINDOW.maxAgeMs}`);
    expect(rules).toContain(`request.time.toMillis() + ${CLIENT_TIME_WINDOW.maxFutureMs}`);
  });
});

describe('SOS and check-in contract (Round 4a)', () => {
  it('kinds, statuses, alert types and every limit, hold, TTL, push and channel value', () => {
    expect([...fn.SIGNAL_KINDS]).toEqual([...SIGNAL_KINDS]);
    expect([...fn.SIGNAL_STATUSES]).toEqual([...SIGNAL_STATUSES]);
    expect([...fn.ALERT_TYPES]).toEqual([...ALERT_TYPES]);
    expect(fn.SIGNAL).toEqual(SIGNAL);
  });
  it('has the agreed values and a push that cannot outlive the SOS', () => {
    expect(SIGNAL.pushTtlMs).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(SIGNAL.sosRetainMs).toBe(fn.ALERT_RETAIN_MS);
    expect(SIGNAL.checkInRetainMs).toBe(7 * 24 * 60 * 60 * 1000);
    expect(SIGNAL.idMinLength).toBeLessThanOrEqual(SIGNAL.idMaxLength);
    expect(SIGNAL.holdMs).toBeGreaterThan(0);
    expect(SIGNAL.cancelWindowMs).toBeGreaterThan(0);
  });
  it('signal paths: shared, functions and the rules agree', () => {
    expect(paths.signals('f', 'c')).toBe(`families/f/members/c/${fn.SIGNALS_COLLECTION}`);
    expect(rules).toContain(`match /${fn.SIGNALS_COLLECTION}/{signalId}`);
  });
  it('the parent plugin creates the channel the server names in the push', () => {
    const plugin = read('apps/parent/plugins/withSosChannel.js');
    expect(plugin).toContain(`const CHANNEL_ID = '${SIGNAL.channelId}'`);
    expect(read('apps/parent/app.config.ts')).toContain("'./plugins/withSosChannel'");
  });
  it('every new collection group has a TTL on expireAt', () => {
    for (const group of ['alerts', 'signals', 'rateLimits', 'pairingCodes']) {
      expect(
        indexes.fieldOverrides.some(
          (o) => o.collectionGroup === group && o.fieldPath === 'expireAt' && o.ttl,
        ),
        group,
      ).toBe(true);
    }
  });
});
