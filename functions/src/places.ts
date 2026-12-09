import type { Firestore } from 'firebase-admin/firestore';
import { MAX_ID_LENGTH, PLACE_KINDS, PLACES, PLACES_COLLECTION, type PlaceKind } from './contract';
import { FlowError } from './errors';
import { requireParent } from './pairing';

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export interface PlaceInput {
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  radiusM: number;
}

export function validatePlace(data: unknown): PlaceInput {
  const d = (data ?? {}) as Record<string, unknown>;
  const bad = (m: string) => new FlowError('invalid-argument', m);
  const name = typeof d.name === 'string' ? d.name.trim() : '';
  if (!name) throw bad('Give the place a name.');
  if (name.length > PLACES.maxNameLength) throw bad('The place name is too long.');
  if (!PLACE_KINDS.includes(d.kind as PlaceKind)) throw bad('Choose a kind of place.');
  const { lat, lng, radiusM } = d;
  if (!finite(lat) || lat < -90 || lat > 90) throw bad('Latitude is out of range.');
  if (!finite(lng) || lng < -180 || lng > 180) throw bad('Longitude is out of range.');
  if (!finite(radiusM) || radiusM < PLACES.minRadiusM || radiusM > PLACES.maxRadiusM) {
    throw bad(`The radius must be between ${PLACES.minRadiusM} and ${PLACES.maxRadiusM} metres.`);
  }
  return { name, kind: d.kind as PlaceKind, lat, lng, radiusM };
}

function requireId(value: unknown, what: string): string {
  if (typeof value !== 'string' || !value || value.length > MAX_ID_LENGTH || value.includes('/')) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  return value;
}

/** A parent adds a place (no `placeId`) or edits one. At most PLACES.maxPerFamily per family. */
export async function savePlace(
  db: Firestore,
  callerUid: string,
  data: unknown,
  now: number,
): Promise<{ placeId: string }> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  await requireParent(db, callerUid, familyId);
  const place = validatePlace(input.place);
  const col = db.collection(`families/${familyId}/${PLACES_COLLECTION}`);
  const editing = input.placeId !== undefined && input.placeId !== null;
  const ref = editing ? col.doc(requireId(input.placeId, 'Place')) : col.doc();

  await db.runTransaction(async (tx) => {
    if (editing) {
      if (!(await tx.get(ref)).exists)
        throw new FlowError('not-found', 'That place does not exist.');
    } else if ((await tx.get(col)).size >= PLACES.maxPerFamily) {
      throw new FlowError(
        'failed-precondition',
        `A family can have at most ${PLACES.maxPerFamily} places. Delete one first.`,
      );
    }
    tx.set(ref, { ...place, updatedBy: callerUid, updatedAt: now });
  });
  return { placeId: ref.id };
}

export async function deletePlace(
  db: Firestore,
  callerUid: string,
  data: unknown,
): Promise<{ deleted: boolean }> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const placeId = requireId(input.placeId, 'Place');
  await requireParent(db, callerUid, familyId);
  const ref = db.doc(`families/${familyId}/${PLACES_COLLECTION}/${placeId}`);
  const existed = (await ref.get()).exists;
  await ref.delete();
  // Child tracking entries for this place are dropped on that child's next fix (advance()).
  return { deleted: existed };
}
