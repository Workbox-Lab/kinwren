import { describe, expect, it } from 'vitest';
import { CAPABILITIES, describeCapability } from './capabilities';
import { readRuntimeConfig } from './config';
import { paths, validateName } from './schema';

describe('capabilities', () => {
  it('has unique ids and plain-language text for the child', () => {
    const ids = CAPABILITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CAPABILITIES) expect(c.childText.length).toBeGreaterThan(10);
  });

  it('never reports a planned capability as active', () => {
    const planned = CAPABILITIES.filter((c) => c.availability === 'planned');
    expect(planned.length).toBeGreaterThan(0);
    for (const c of planned) expect(describeCapability(c, 'on')).toBe('Not in this version');
  });

  it('lists no covert capability', () => {
    expect(CAPABILITIES.map((c) => c.id)).not.toContain('ambientListening');
  });
});

describe('schema', () => {
  it('validates names', () => {
    expect(validateName('  Ana ')).toBe('Ana');
    expect(() => validateName('')).toThrow();
    expect(() => validateName('x'.repeat(61))).toThrow();
    expect(() => validateName(5)).toThrow();
  });
  it('builds paths', () => {
    expect(paths.monitoringState('f', 'c')).toBe('families/f/members/c/monitoring/state');
  });
});

describe('config', () => {
  it('defaults to production and the Android emulator host', () => {
    expect(readRuntimeConfig({})).toEqual({ useEmulators: false, emulatorHost: '10.0.2.2' });
    expect(readRuntimeConfig({ EXPO_PUBLIC_USE_EMULATORS: 'true' }).useEmulators).toBe(true);
  });
});
