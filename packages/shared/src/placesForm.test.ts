import { describe, expect, it } from 'vitest';
import { hasPosition } from './placesForm';

describe('hasPosition', () => {
  it('needs both a latitude and a longitude', () => {
    expect(hasPosition('', '')).toBe(false);
    expect(hasPosition('-26.2', '')).toBe(false);
    expect(hasPosition('', '28.04')).toBe(false);
    expect(hasPosition('  ', '28.04')).toBe(false);
  });
  it('accepts a real position, including zero', () => {
    expect(hasPosition('-26.2', '28.04')).toBe(true);
    expect(hasPosition('0', '0')).toBe(true);
  });
});
