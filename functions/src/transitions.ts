import { TRANSITION } from './contract';

// Server-side arrive and leave detection. Pure: no Firebase imports, so it is tested with
// plain fix sequences. A single fix never creates an alert (see TRANSITION.confirmFixes).

export interface PlaceShape {
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
}

export interface FixPoint {
  lat: number;
  lng: number;
  accuracy: number;
  ts: number;
}

/** What the server believes about one child and one place. Stored in members/{uid}/internal/places. */
export interface PlaceTracking {
  /** Place geometry this state was built for. A moved or resized place starts over. */
  sig: string;
  /** `unknown` until the first confirmed side, which never raises an alert. */
  status: 'unknown' | 'inside' | 'outside';
  pending: 'inside' | 'outside' | null;
  count: number;
  /** Timestamp of the last usable fix applied. Older or equal fixes are ignored. */
  lastTs: number;
}

export type TrackingMap = Record<string, PlaceTracking>;

export interface Transition {
  placeId: string;
  kind: 'arrive' | 'leave';
  /** Timestamp of the fix that confirmed the change. */
  at: number;
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const signature = (p: PlaceShape) => `${p.lat},${p.lng},${p.radiusM}`;

const fresh = (p: PlaceShape): PlaceTracking => ({
  sig: signature(p),
  status: 'unknown',
  pending: null,
  count: 0,
  lastTs: 0,
});

type Zone = 'inside' | 'outside' | 'between';

/** Inside means within the radius. Outside needs margin so a fix on the edge is neither. */
export function zoneOf(place: PlaceShape, fix: FixPoint): Zone {
  const d = distanceM(place, fix);
  if (d <= place.radiusM) return 'inside';
  if (d >= place.radiusM + Math.max(TRANSITION.exitMarginM, fix.accuracy)) return 'outside';
  return 'between';
}

/**
 * Applies one fix to every place. Returns the new tracking (places that no longer exist are
 * dropped) and the transitions this fix confirmed.
 */
export function advance(
  places: readonly PlaceShape[],
  tracking: TrackingMap,
  fix: FixPoint,
): { tracking: TrackingMap; transitions: Transition[] } {
  const next: TrackingMap = {};
  const transitions: Transition[] = [];
  for (const place of places) {
    let t = tracking[place.id];
    if (!t || t.sig !== signature(place)) t = fresh(place);
    next[place.id] = t;

    // Duplicate, repeated or out-of-order fix: no new information.
    if (fix.ts <= t.lastTs) continue;
    // A poor fix says nothing either way. It does not advance or cancel a pending change.
    if (fix.accuracy > TRANSITION.maxFixAccuracyM) continue;

    const gap = t.lastTs > 0 && fix.ts - t.lastTs > TRANSITION.maxGapMs;
    const zone = zoneOf(place, fix);
    let { status, pending, count } = t;
    if (gap) {
      pending = null;
      count = 0;
    }

    if (zone === 'between' || zone === status) {
      pending = null;
      count = 0;
    } else {
      count = pending === zone ? count + 1 : 1;
      pending = zone;
      if (count >= TRANSITION.confirmFixes) {
        if (status !== 'unknown') {
          transitions.push({
            placeId: place.id,
            kind: zone === 'inside' ? 'arrive' : 'leave',
            at: fix.ts,
          });
        }
        status = zone;
        pending = null;
        count = 0;
      }
    }
    next[place.id] = { sig: t.sig, status, pending, count, lastTs: fix.ts };
  }
  return { tracking: next, transitions };
}
