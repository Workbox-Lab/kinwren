// Parent-side wording of SOS and pick-up pushes, checked against the same forbidden-phrase list as
// the child and parent screens (packages/shared/src/signalCopy.ts). Pure: needs no emulator.
import { describe, expect, it } from 'vitest';
import { agoText, signalText } from '../../functions/src/signals';
import { forbiddenIn } from '../../packages/shared/src/signalCopy';

describe('push text for SOS and pick-up', () => {
  const strings: string[] = [];
  for (const kind of ['sos', 'pickup'] as const) {
    for (const ms of [0, 30_000, 5 * 60_000, 3 * 3_600_000, 50 * 3_600_000]) {
      const t = signalText(kind, 'Mia', 0, ms);
      strings.push(t.title, t.body);
    }
  }
  it('has no forbidden phrase', () => {
    expect(strings.flatMap((s) => forbiddenIn(s))).toEqual([]);
  });
  it('never carries a coordinate', () => {
    expect(strings.filter((s) => /\d+\.\d{3,}/.test(s))).toEqual([]);
  });
  it('says the age in words', () => {
    expect(agoText(0)).toBe('just now');
    expect(agoText(5 * 60_000)).toBe('5 min ago');
  });
});
