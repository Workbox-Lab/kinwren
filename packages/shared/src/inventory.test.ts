import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAPABILITIES } from './capabilities';

const doc = readFileSync(resolve(__dirname, '../../../docs/DATA-INVENTORY.md'), 'utf8');

function rows() {
  const out = new Map<string, string[]>();
  for (const line of doc.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    const id = /^`(\w+)`$/.exec(cells[1] ?? '')?.[1];
    if (id && cells.length >= 8) out.set(id, cells.slice(2, -1));
  }
  return out;
}

describe('docs/DATA-INVENTORY.md matches capabilities.ts', () => {
  const table = rows();

  it('lists exactly the capabilities in code', () => {
    expect([...table.keys()].sort()).toEqual(CAPABILITIES.map((c) => c.id).sort());
  });

  for (const c of CAPABILITIES) {
    it(`agrees on ${c.id}`, () => {
      const [childText, seenBy, permission, status] = table.get(c.id) ?? [];
      expect(childText).toBe(c.childText);
      expect(seenBy).toBe(c.visibleTo);
      expect(permission).toBe(c.androidPermission ? `\`${c.androidPermission}\`` : 'none');
      expect(status).toBe(c.availability);
    });
  }
});

describe('Round 4b: SOS and check-ins are live', () => {
  it('sos and checkIns are built, need no Android permission and are visible to the parents', () => {
    for (const id of ['sos', 'checkIns'] as const) {
      const c = CAPABILITIES.find((x) => x.id === id)!;
      expect(c.availability).toBe('built');
      expect(c.androidPermission).toBeNull();
      expect(c.visibleTo).toBe('child-and-parents');
      expect(rows().get(id)?.[3]).toBe('built');
    }
  });
});
