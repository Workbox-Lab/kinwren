import { MAX_NAME_LENGTH } from './contract';

// Shapes mirror packages/shared/src/schema.ts (see contract.ts and DECISIONS.md #13).

export function validateName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Name must be text.');
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error('Name cannot be empty.');
  if (trimmed.length > MAX_NAME_LENGTH) throw new Error('Name is too long.');
  return trimmed;
}

export function buildFamily(uid: string, data: unknown, now: number) {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyName = validateName(input.familyName);
  const displayName = validateName(input.displayName);
  return {
    family: { name: familyName, createdBy: uid, createdAt: now },
    member: { role: 'parent' as const, displayName, joinedAt: now },
  };
}
