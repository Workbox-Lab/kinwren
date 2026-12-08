import { describe, expect, it } from 'vitest';
import { PAIRING } from './contract';
import { FlowError } from './errors';
import { formatCode, generateCode, hashCode, normaliseCode } from './pairing';

describe('pairing codes', () => {
  it('generates codes of the right length from the allowed alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode();
      expect(code).toHaveLength(PAIRING.codeLength);
      expect([...code].every((c) => PAIRING.alphabet.includes(c))).toBe(true);
    }
  });
  it('does not use look-alike characters', () => {
    expect(PAIRING.alphabet).not.toMatch(/[ILO01]/);
  });
  it('formats and normalises round trip, ignoring case, spaces and dashes', () => {
    const code = generateCode();
    expect(normaliseCode(formatCode(code).toLowerCase())).toBe(code);
    expect(normaliseCode(` ${formatCode(code)} `)).toBe(code);
  });
  it('rejects input that cannot be a code', () => {
    for (const bad of [undefined, 5, '', 'ABC', 'AAAAAAAAAA0', 'IIIIIIIIII', 'AAAAA-AAAA!']) {
      expect(() => normaliseCode(bad)).toThrow(FlowError);
    }
  });
  it('hashes deterministically and never returns the code', () => {
    const code = generateCode();
    expect(hashCode(code)).toBe(hashCode(code));
    expect(hashCode(code)).not.toContain(code);
    expect(hashCode(code)).toMatch(/^[0-9a-f]{64}$/);
  });
});
