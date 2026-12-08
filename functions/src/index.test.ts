import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CALLABLES } from './contract';
import * as functions from './index';
import { CALLABLE_OPTIONS } from './index';

describe('deployed callables', () => {
  it('exports exactly the callables in the contract', () => {
    const exported = Object.entries(functions)
      .filter(([, v]) => typeof v === 'function' && '__endpoint' in v)
      .map(([k]) => k)
      .sort();
    expect(exported).toEqual(Object.values(CALLABLES).sort());
  });
  it('enforces App Check and caps instances on every callable', () => {
    for (const name of Object.values(CALLABLES)) {
      const endpoint = (
        functions as unknown as Record<string, { __endpoint: Record<string, unknown> }>
      )[name]!.__endpoint;
      expect(endpoint.maxInstances).toBe(10);
    }
  });
  it('passes the same options to every onCall in the source', () => {
    // The emulator endpoint does not expose enforceAppCheck, so read it from the source and options.
    const source = readFileSync(resolve(__dirname, 'index.ts'), 'utf8');
    const calls = source.match(/onCall\(([^,)]*)/g) ?? [];
    expect(calls).toHaveLength(Object.keys(CALLABLES).length);
    for (const c of calls) expect(c).toBe('onCall(CALLABLE_OPTIONS');
    expect(CALLABLE_OPTIONS.enforceAppCheck).toBe(true);
  });
});
