// Functions and the security rules cannot import this package (DECISIONS.md #13), so they repeat a
// few values. This test fails when any copy drifts from schema.ts and capabilities.ts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as fn from '../../../functions/src/contract';
import { CAPABILITIES } from './capabilities';
import {
  ACTIVITY_DATA_KEYS,
  CALLABLES,
  CAPABILITY_STATES,
  CLIENT_TIME_WINDOW,
  MAX_NAME_LENGTH,
  PAIRING,
  ROLES,
} from './schema';

const rules = readFileSync(resolve(__dirname, '../../../firebase/firestore.rules'), 'utf8');
const listIn = (fnName: string): string[] => {
  const body = rules.slice(rules.indexOf(`function ${fnName}`));
  const m = /hasOnly\(\[([^\]]*)\]\)/.exec(body);
  return [...(m?.[1] ?? '').matchAll(/'(\w+)'/g)].map((x) => x[1]!);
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
  it('capability ids and states', () => {
    expect([...fn.CAPABILITY_IDS].sort()).toEqual(CAPABILITIES.map((c) => c.id).sort());
    expect([...fn.CAPABILITY_STATES].sort()).toEqual([...CAPABILITY_STATES].sort());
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
