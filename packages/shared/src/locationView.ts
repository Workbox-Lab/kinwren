import { STALE, type LatestLocation, type Place } from './schema';

// What the parent app says about a child's position. Pure, so every wording and threshold is
// unit-tested. Rule: a stored position is never presented as live. It always carries its age.

export type Freshness = 'fresh' | 'stale' | 'maybe_off' | 'none';

export function freshness(ts: number | null | undefined, now: number): Freshness {
  if (ts == null) return 'none';
  const age = now - ts;
  if (age >= STALE.maybeOffAfterMs) return 'maybe_off';
  if (age >= STALE.staleAfterMs) return 'stale';
  return 'fresh';
}

export function ageLabel(ts: number, now: number): string {
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  if (min < 1) return 'Updated just now';
  if (min < 60) return `Updated ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Updated ${h} h ago`;
  return `Updated ${Math.floor(h / 24)} d ago`;
}

export function speedLabel(mps: number | null | undefined): string {
  if (mps == null) return 'Speed not reported';
  const kmh = mps * 3.6;
  return kmh < 2 ? 'Not moving' : `${Math.round(kmh)} km/h`;
}

export function batteryLabel(pct: number | null | undefined): string {
  return pct == null ? 'Battery not reported' : `Battery ${Math.round(pct)}%`;
}

const HEADLINE: Record<Freshness, string> = {
  fresh: 'Last known location',
  stale: 'Last known location, may be out of date',
  maybe_off: 'Last known location. The phone may be off or not sharing',
  none: 'No location yet',
};

export interface ChildCardInput {
  uid: string;
  name: string;
  latest: LatestLocation | null;
  /** From the child's own monitoring state: what the phone says about location. */
  sharing: 'on' | 'off' | 'not_available' | null;
}

export interface ChildCard {
  uid: string;
  name: string;
  freshness: Freshness;
  headline: string;
  age: string | null;
  speed: string | null;
  battery: string | null;
  accuracy: string | null;
  /** True when the position should be drawn greyed out. */
  dim: boolean;
  /** Extra line when the phone itself says sharing is limited. */
  notice: string | null;
}

export function childCard(input: ChildCardInput, now: number): ChildCard {
  const f = freshness(input.latest?.ts, now);
  const l = input.latest;
  const limited = input.sharing === 'off' || input.sharing === 'not_available';
  return {
    uid: input.uid,
    name: input.name,
    freshness: f,
    headline: HEADLINE[f],
    age: l ? ageLabel(l.ts, now) : null,
    speed: l ? speedLabel(l.speed) : null,
    battery: l ? batteryLabel(l.battery) : null,
    accuracy: l ? `Accurate to about ${Math.round(l.accuracy)} m` : null,
    dim: f === 'stale' || f === 'maybe_off',
    notice: limited
      ? 'This phone reports that location sharing is off or limited, for example because a permission was turned off in Android settings.'
      : null,
  };
}

export interface PlotPoint {
  key: string;
  kind: 'child' | 'place';
  label: string;
  /** 0 to 1 across and down the plot. */
  x: number;
  y: number;
  /** Radius as a fraction of the plot width, for places. */
  r?: number;
  dim?: boolean;
}

/**
 * Lays children and places on a plain square with no map tiles (no map SDK and no third-party map
 * requests). An equirectangular projection around the centre is accurate enough at city scale.
 */
export function plot(
  children: readonly (ChildCard & { lat: number; lng: number })[],
  places: readonly (Place & { id: string })[],
  minSpanM = 1000,
): PlotPoint[] {
  const pts = [
    ...children.map((c) => ({ lat: c.lat, lng: c.lng })),
    ...places.map((p) => ({ lat: p.lat, lng: p.lng })),
  ];
  if (pts.length === 0) return [];
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lng0 = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const mPerDegLat = 111_195;
  const mPerDegLng = mPerDegLat * Math.cos((lat0 * Math.PI) / 180);
  const toM = (p: { lat: number; lng: number }) => ({
    x: (p.lng - lng0) * mPerDegLng,
    y: (p.lat - lat0) * mPerDegLat,
  });
  const radii = places.map((p) => p.radiusM);
  const extent = Math.max(
    minSpanM,
    ...pts.map((p) => Math.max(Math.abs(toM(p).x), Math.abs(toM(p).y)) * 2.4),
    ...radii.map((r) => r * 2.4),
  );
  const norm = (m: { x: number; y: number }) => ({ x: 0.5 + m.x / extent, y: 0.5 - m.y / extent });
  return [
    ...places.map((p) => ({
      key: `place:${p.id}`,
      kind: 'place' as const,
      label: p.name,
      ...norm(toM(p)),
      r: p.radiusM / extent,
    })),
    ...children.map((c) => ({
      key: `child:${c.uid}`,
      kind: 'child' as const,
      label: c.name,
      ...norm(toM(c)),
      dim: c.dim,
    })),
  ];
}

/** Link that opens the position in whichever map app the parent has. */
export function geoUri(lat: number, lng: number, label: string): string {
  return `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`;
}

/** Text for one arrive/leave alert row. */
export function alertLine(a: {
  childName: string;
  placeName: string;
  kind: 'arrive' | 'leave';
  late: boolean;
}): string {
  return `${a.childName} ${a.kind === 'arrive' ? 'arrived at' : 'left'} ${a.placeName}${a.late ? ' (reported late)' : ''}`;
}
