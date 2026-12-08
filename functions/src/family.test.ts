import { describe, expect, it } from 'vitest';
import { buildFamily } from './family';

describe('buildFamily', () => {
  it('makes the caller a parent member', () => {
    const { family, member } = buildFamily('u1', { familyName: ' Smiths ', displayName: 'Ana' }, 5);
    expect(family).toEqual({ name: 'Smiths', createdBy: 'u1', createdAt: 5 });
    expect(member.role).toBe('parent');
  });
  it('rejects bad input', () => {
    expect(() => buildFamily('u1', undefined, 1)).toThrow();
    expect(() => buildFamily('u1', { familyName: 'x', displayName: '' }, 1)).toThrow();
  });
});
