import { describe, expect, it } from 'vitest';
import {
  ageLabel,
  alertLine,
  batteryLabel,
  childCard,
  freshness,
  geoUri,
  plot,
  speedLabel,
} from './locationView';
import { STALE, type LatestLocation } from './schema';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const loc = (ageMin: number, over: Partial<LatestLocation> = {}): LatestLocation => ({
  lat: 0,
  lng: 0,
  accuracy: 20,
  speed: 5,
  battery: 55,
  ts: NOW - ageMin * MIN,
  receivedAt: NOW - ageMin * MIN,
  ...over,
});

describe('freshness boundaries', () => {
  it.each([
    [0, 'fresh'],
    [14.9, 'fresh'],
    [STALE.staleAfterMs / MIN, 'stale'],
    [59.9, 'stale'],
    [STALE.maybeOffAfterMs / MIN, 'maybe_off'],
    [60 * 24, 'maybe_off'],
  ])('a fix %s min old is %s', (min, expected) => {
    expect(freshness(NOW - min * MIN, NOW)).toBe(expected);
  });
  it('no fix is none', () => {
    expect(freshness(null, NOW)).toBe('none');
    expect(freshness(undefined, NOW)).toBe('none');
  });
  it('a fix slightly in the future (clock drift) counts as fresh and is never negative', () => {
    expect(freshness(NOW + 2 * MIN, NOW)).toBe('fresh');
    expect(ageLabel(NOW + 2 * MIN, NOW)).toBe('Updated just now');
  });
});

describe('labels', () => {
  it('age', () => {
    expect(ageLabel(NOW - 5 * MIN, NOW)).toBe('Updated 5 min ago');
    expect(ageLabel(NOW - 120 * MIN, NOW)).toBe('Updated 2 h ago');
    expect(ageLabel(NOW - 50 * 60 * MIN, NOW)).toBe('Updated 2 d ago');
  });
  it('speed and battery say when they are not reported', () => {
    expect(speedLabel(null)).toBe('Speed not reported');
    expect(speedLabel(0.2)).toBe('Not moving');
    expect(speedLabel(10)).toBe('36 km/h');
    expect(batteryLabel(null)).toBe('Battery not reported');
    expect(batteryLabel(55)).toBe('Battery 55%');
  });
});

describe('child card', () => {
  it('fresh position: not dimmed, no notice', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: loc(2), sharing: 'on' }, NOW);
    expect(c).toMatchObject({
      freshness: 'fresh',
      dim: false,
      notice: null,
      speed: '18 km/h',
      battery: 'Battery 55%',
    });
    expect(c.headline).toBe('Last known location');
  });
  it('never calls a stored position live, even when fresh', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: loc(0), sharing: 'on' }, NOW);
    expect(c.headline).not.toMatch(/\b(live|current|now)\b/i);
  });
  it('stale position is dimmed and says it may be out of date', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: loc(30), sharing: 'on' }, NOW);
    expect(c).toMatchObject({ freshness: 'stale', dim: true });
    expect(c.headline).toMatch(/out of date/);
  });
  it('an old position says the phone may be off', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: loc(120), sharing: 'on' }, NOW);
    expect(c.headline).toMatch(/may be off/);
  });
  it('no position yet shows no numbers', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: null, sharing: null }, NOW);
    expect(c).toMatchObject({
      headline: 'No location yet',
      age: null,
      speed: null,
      battery: null,
      accuracy: null,
    });
  });
  it('shows the phone-reported limit when sharing is off, whatever the age', () => {
    const c = childCard({ uid: 'k', name: 'Mia', latest: loc(1), sharing: 'off' }, NOW);
    expect(c.notice).toMatch(/off or limited/);
  });
});

describe('plot', () => {
  const card = (uid: string, lat: number, lng: number, dim = false) => ({
    ...childCard({ uid, name: uid, latest: loc(1, { lat, lng }), sharing: 'on' }, NOW),
    lat,
    lng,
    dim,
  });
  it('is empty with nothing to show', () => {
    expect(plot([], [])).toEqual([]);
  });
  it('keeps every point inside the square and north above south', () => {
    const pts = plot(
      [card('a', 0.01, 0.01), card('b', -0.01, -0.01)],
      [{ id: 'h', name: 'Home', kind: 'home', lat: 0, lng: 0, radiusM: 200 }],
    );
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
    const a = pts.find((p) => p.key === 'child:a')!;
    const b = pts.find((p) => p.key === 'child:b')!;
    expect(a.y).toBeLessThan(b.y);
    expect(a.x).toBeGreaterThan(b.x);
  });
  it('gives places a radius and passes the dim flag to children', () => {
    const pts = plot(
      [card('a', 0.001, 0, true)],
      [{ id: 'h', name: 'Home', kind: 'home', lat: 0, lng: 0, radiusM: 150 }],
    );
    expect(pts.find((p) => p.kind === 'place')!.r).toBeGreaterThan(0);
    expect(pts.find((p) => p.kind === 'child')!.dim).toBe(true);
  });
});

describe('links and alert text', () => {
  it('builds a geo link with an encoded label', () => {
    expect(geoUri(1.5, -2.5, "Mia's phone")).toBe("geo:1.5,-2.5?q=1.5,-2.5(Mia's%20phone)");
  });
  it('words arrive, leave and late alerts', () => {
    expect(alertLine({ childName: 'Mia', placeName: 'School', kind: 'arrive', late: false })).toBe(
      'Mia arrived at School',
    );
    expect(alertLine({ childName: 'Mia', placeName: 'Home', kind: 'leave', late: true })).toBe(
      'Mia left Home (reported late)',
    );
  });
});
