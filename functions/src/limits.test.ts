import { describe, expect, it } from 'vitest';
import { afterHit, isBlocked } from './limits';

describe('rate limit window', () => {
  const W = 1000;
  it('counts hits inside the window and blocks at the maximum', () => {
    let doc = afterHit(undefined, 0, W);
    doc = afterHit(doc, 10, W);
    doc = afterHit(doc, 20, W);
    expect(doc).toEqual({ count: 3, windowStart: 0 });
    expect(isBlocked(doc, 30, 3, W)).toBe(true);
    expect(isBlocked(doc, 30, 4, W)).toBe(false);
  });
  it('starts a new window once the old one has passed', () => {
    const doc = { count: 9, windowStart: 0 };
    expect(isBlocked(doc, W, 3, W)).toBe(false);
    expect(afterHit(doc, W, W)).toEqual({ count: 1, windowStart: W });
  });
});
