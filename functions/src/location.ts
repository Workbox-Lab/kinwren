import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  ALERT_RETAIN_MS,
  ALERTS_COLLECTION,
  LOCATION,
  LOCATION_LIMIT,
  MAX_ID_LENGTH,
  PLACES_COLLECTION,
  TRANSITION,
  type PlaceKind,
} from './contract';
import { FlowError } from './errors';
import { consume } from './limits';
import { advance, type PlaceShape, type TrackingMap, type Transition } from './transitions';

/** The only copy of a child's position: families/{f}/members/{uid}/location/latest. */
export interface LatestLocation {
  lat: number;
  lng: number;
  accuracy: number;
  /** Metres per second, or null when the phone did not report one. */
  speed: number | null;
  /** Battery percent 0 to 100, or null. */
  battery: number | null;
  /** When the phone took the fix (phone clock, checked against server time). */
  ts: number;
  /** When the server stored it. */
  receivedAt: number;
}

export interface PlaceAlert {
  childUid: string;
  childName: string;
  placeId: string;
  placeName: string;
  placeKind: PlaceKind;
  kind: 'arrive' | 'leave';
  at: number;
  createdAt: number;
  /** True when the confirming fix was older than TRANSITION.lateAfterMs when it arrived. */
  late: boolean;
  expireAt: Timestamp;
}

export interface ReportResult {
  /** False when the fix was older than the stored one and was ignored. */
  stored: boolean;
  alerts: { id: string; alert: PlaceAlert }[];
}

function requireId(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    throw new FlowError('invalid-argument', `${what} is missing or invalid.`);
  }
  if (value.includes('/')) throw new FlowError('invalid-argument', `${what} is invalid.`);
  return value;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks one fix from a phone. Throws FlowError('invalid-argument') for anything out of range. */
export function validateFix(
  data: unknown,
  now: number,
): Pick<LatestLocation, 'lat' | 'lng' | 'accuracy' | 'speed' | 'battery' | 'ts'> {
  const d = (data ?? {}) as Record<string, unknown>;
  const bad = (m: string) => new FlowError('invalid-argument', m);
  const { lat, lng, accuracy, ts } = d;
  if (!finite(lat) || lat < -90 || lat > 90) throw bad('Latitude is out of range.');
  if (!finite(lng) || lng < -180 || lng > 180) throw bad('Longitude is out of range.');
  if (!finite(accuracy) || accuracy < 0 || accuracy > LOCATION.maxAccuracyM) {
    throw bad('Accuracy is out of range.');
  }
  if (!finite(ts) || ts < now - LOCATION.maxAgeMs || ts > now + LOCATION.maxFutureMs) {
    throw bad('The fix time is not close to the server time.');
  }
  let speed: number | null = null;
  if (d.speed !== null && d.speed !== undefined) {
    if (!finite(d.speed) || d.speed < 0 || d.speed > LOCATION.maxSpeedMps) {
      throw bad('Speed is out of range.');
    }
    speed = d.speed;
  }
  let battery: number | null = null;
  if (d.battery !== null && d.battery !== undefined) {
    if (!finite(d.battery) || d.battery < 0 || d.battery > 100)
      throw bad('Battery is out of range.');
    battery = Math.round(d.battery);
  }
  return { lat, lng, accuracy, speed, battery, ts };
}

/**
 * A child phone reports its position. In order:
 * 1. The caller must be a child member of the family right now (read from the member document,
 *    so a removed child is refused on the very next call).
 * 2. One counted attempt against the per-child limit (LOCATION_LIMIT), before the data is read.
 * 3. One transaction: replace the single latest position (an older fix is ignored), advance the
 *    place state with hysteresis and write any confirmed arrive or leave alert.
 * There is no history: the previous position is overwritten.
 */
export async function reportLocation(
  db: Firestore,
  callerUid: string,
  data: unknown,
  now: number,
): Promise<ReportResult> {
  const input = (data ?? {}) as Record<string, unknown>;
  const familyId = requireId(input.familyId, 'Family');
  const familyRef = db.doc(`families/${familyId}`);
  const memberRef = familyRef.collection('members').doc(callerUid);

  const member = await memberRef.get();
  if (!member.exists || member.get('role') !== 'child') {
    throw new FlowError('permission-denied', 'Only a child in this family can share a location.');
  }
  await consume(
    db,
    `loc:${familyId}:${callerUid}`,
    LOCATION_LIMIT.max,
    LOCATION_LIMIT.windowMs,
    now,
  );
  const fix = validateFix(input.fix, now);

  const latestRef = memberRef.collection('location').doc('latest');
  const trackingRef = memberRef.collection('internal').doc('places');
  const placesRef = familyRef.collection(PLACES_COLLECTION);

  return db.runTransaction(async (tx) => {
    const [memberNow, latest, trackingSnap, placesSnap] = await Promise.all([
      tx.get(memberRef),
      tx.get(latestRef),
      tx.get(trackingRef),
      tx.get(placesRef),
    ]);
    // Removal can land between the first check and here.
    if (!memberNow.exists || memberNow.get('role') !== 'child') {
      throw new FlowError('permission-denied', 'Only a child in this family can share a location.');
    }
    const previousTs = latest.exists ? (latest.get('ts') as number) : 0;
    if (fix.ts <= previousTs) return { stored: false, alerts: [] };

    const places = placesSnap.docs.map((p) => ({
      id: p.id,
      name: String(p.get('name')),
      kind: p.get('kind') as PlaceKind,
      lat: p.get('lat') as number,
      lng: p.get('lng') as number,
      radiusM: p.get('radiusM') as number,
    }));
    const shapes: PlaceShape[] = places;
    const { tracking, transitions } = advance(
      shapes,
      (trackingSnap.data() ?? {}) as TrackingMap,
      fix,
    );

    const stored: LatestLocation = { ...fix, receivedAt: now };
    tx.set(latestRef, stored);
    tx.set(trackingRef, tracking);

    const alerts = transitions.map((t) => {
      const place = places.find((p) => p.id === t.placeId)!;
      const alert = buildAlert(t, place, callerUid, String(memberNow.get('displayName')), now);
      // Same child, place, direction and confirming fix always gives the same id, so a repeat
      // of this call cannot create a second alert.
      const id = `${callerUid}_${t.placeId}_${t.kind}_${t.at}`;
      tx.create(familyRef.collection(ALERTS_COLLECTION).doc(id), alert);
      return { id, alert };
    });
    return { stored: true, alerts };
  });
}

function buildAlert(
  t: Transition,
  place: { name: string; kind: PlaceKind },
  childUid: string,
  childName: string,
  now: number,
): PlaceAlert {
  return {
    childUid,
    childName,
    placeId: t.placeId,
    placeName: place.name,
    placeKind: place.kind,
    kind: t.kind,
    at: t.at,
    createdAt: now,
    late: now - t.at > TRANSITION.lateAfterMs,
    expireAt: Timestamp.fromMillis(now + ALERT_RETAIN_MS),
  };
}
