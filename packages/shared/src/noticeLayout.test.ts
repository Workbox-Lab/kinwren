import { describe, expect, it } from 'vitest';
import { PAIRING_NOTICE } from './childSession';
import { DISCLOSURE } from './locationSharing';
import { disclosureGroups, pairingGroups } from './noticeLayout';

describe('notice layout never drops or reorders a paragraph', () => {
  it.each([0, 1, 2, 3, 4, 7])('disclosure with %i paragraphs', (n) => {
    const body = Array.from({ length: n }, (_, i) => `p${i}`);
    const g = disclosureGroups(body);
    expect([...g.see, ...g.stop, ...g.not]).toEqual(body);
  });
  it.each([0, 1, 2, 5, 8])('pairing notice with %i lines', (n) => {
    const lines = Array.from({ length: n }, (_, i) => `l${i}`);
    const g = pairingGroups(lines);
    expect([...g.main, ...g.trust]).toEqual(lines);
  });
  it('the real disclosure puts the no-pause paragraph under "how sharing stops" and nothing else there', () => {
    const g = disclosureGroups(DISCLOSURE.body);
    expect(g.stop).toHaveLength(1);
    expect(g.stop[0]).toContain('There is no pause button');
    expect(g.not.join(' ')).toContain('does not listen');
    expect(g.see.join(' ')).toContain('Your parents can see this');
  });
  it('the real pairing notice keeps the trust sentence last and alone', () => {
    const g = pairingGroups(PAIRING_NOTICE.lines);
    expect(g.trust).toEqual([
      'Only continue if you know and trust the person who gave you this code.',
    ]);
    expect(g.main).toHaveLength(PAIRING_NOTICE.lines.length - 1);
  });
});
