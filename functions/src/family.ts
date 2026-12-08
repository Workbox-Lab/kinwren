// shortcut: these shapes mirror packages/shared/src/schema.ts because the functions package is
// deployed on its own and cannot import the workspace package. Upgrade by bundling shared into
// functions/lib when a second function needs the same types.

export const MAX_NAME_LENGTH = 60;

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
