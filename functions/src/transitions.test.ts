import { describe, expect, it } from 'vitest';
import { TRANSITION } from './contract';
import {
  advance,
  distanceM,
  type FixPoint,
  type PlaceShape,
  type TrackingMap,
} from './transitions';

const home: PlaceShape = { id: 'home', lat: 0, lng: 0, radiusM: 150 };
const school: PlaceShape = { id: 'school', lat: 0.02, lng: 0, radiusM: 150 };
const M = 111_195; // metres per degree of latitude
const T0 = 1_700_000_000_000;
const MIN = 60_000;

/** A fix `north` metres north of home, `n` minutes after T0. */
const fix = (north: number, n: number, accuracy = 20): FixPoint => ({
  lat: north / M,
  lng: 0,
  accuracy,
  ts: T0 + n * MIN,
});

/** Runs a sequence of fixes and returns the kinds of every transition, in order. */
function run(places: PlaceShape[], fixes: FixPoint[], start: TrackingMap = {}) {
  let tracking = start;
  const kinds: string[] = [];
  for (const f of fixes) {
    const out = advance(places, tracking, f);
    tracking = out.tracking;
    kinds.push(...out.transitions.map((t) => `${t.kind}:${t.placeId}`));
  }
  return { kinds, tracking };
}

describe('distance', () => {
  it('is about 111 km per degree of latitude', () => {
    expect(distanceM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111_195, -2);
  });
});

describe('first run', () => {
  it('raises no alert for the first confirmed side, inside or outside', () => {
    expect(run([home], [fix(10, 0), fix(10, 3), fix(10, 6)]).kinds).toEqual([]);
    expect(run([home], [fix(900, 0), fix(900, 3), fix(900, 6)]).kinds).toEqual([]);
  });
  it('stays unknown after one fix', () => {
    expect(run([home], [fix(10, 0)]).tracking.home!.status).toBe('unknown');
  });
});

describe('arrive and leave', () => {
  const away = [fix(900, 0), fix(900, 3)];
  it('alerts arrive after two consecutive fixes inside', () => {
    const { kinds } = run([home], [...away, fix(10, 6), fix(10, 9)]);
    expect(kinds).toEqual(['arrive:home']);
  });
  it('does not alert on one fix inside', () => {
    expect(run([home], [...away, fix(10, 6)]).kinds).toEqual([]);
  });
  it('alerts leave after two consecutive fixes outside', () => {
    const { kinds } = run([home], [...away, fix(10, 6), fix(10, 9), fix(900, 12), fix(900, 15)]);
    expect(kinds).toEqual(['arrive:home', 'leave:home']);
  });
  it('the alert carries the time of the confirming fix', () => {
    let tracking: TrackingMap = {};
    let at = 0;
    for (const f of [...away, fix(10, 6), fix(10, 9)]) {
      const out = advance([home], tracking, f);
      tracking = out.tracking;
      if (out.transitions[0]) at = out.transitions[0].at;
    }
    expect(at).toBe(T0 + 9 * MIN);
  });
  it('tracks several places independently', () => {
    const { kinds } = run(
      [home, school],
      [fix(10, 0), fix(10, 3), fix(2200, 6), fix(2200, 9), fix(2200, 12)],
    );
    // school is at 0.02 deg = about 2224 m north. 2200 m is 24 m away: inside. School was first seen far away, so arriving there is a real arrival.
    expect(kinds).toEqual(['leave:home', 'arrive:school']);
  });
});

describe('arriving and then standing still (time-only sampling)', () => {
  it('confirms the arrival from fixes at the 3 minute interval with the phone not moving', () => {
    const { kinds } = run([home], [fix(900, 0), fix(900, 3), fix(60, 6), fix(60, 9), fix(60, 12)]);
    expect(kinds).toEqual(['arrive:home']);
  });
  it('one fix inside and then nothing (a distance filter) never alerts', () => {
    expect(run([home], [fix(900, 0), fix(900, 3), fix(60, 6)]).kinds).toEqual([]);
  });
});

describe('flapping and noise', () => {
  const inside = [fix(10, 0), fix(10, 3)];
  it('one stray fix outside does not raise a leave', () => {
    expect(run([home], [...inside, fix(900, 6), fix(10, 9), fix(10, 12)]).kinds).toEqual([]);
  });
  it('alternating fixes never confirm either way', () => {
    const wobble = Array.from({ length: 12 }, (_, i) => fix(i % 2 ? 900 : 10, 6 + i * 3));
    expect(run([home], [...inside, ...wobble]).kinds).toEqual([]);
  });
  it('a fix on the edge (inside the exit margin) neither leaves nor counts', () => {
    // 180 m: outside the 150 m radius but inside radius + 50 m margin.
    expect(run([home], [...inside, fix(180, 6), fix(180, 9), fix(180, 12)]).kinds).toEqual([]);
  });
  it('an edge fix between two outside fixes cancels the pending leave', () => {
    expect(run([home], [...inside, fix(900, 6), fix(180, 9), fix(900, 12)]).kinds).toEqual([]);
  });
  it('a low-accuracy fix is ignored and does not cancel a pending change', () => {
    const { kinds } = run([home], [...inside, fix(900, 6), fix(10, 7, 500), fix(900, 9)]);
    expect(kinds).toEqual(['leave:home']);
  });
  it('a low-accuracy fix alone never confirms anything', () => {
    expect(run([home], [...inside, fix(900, 6, 500), fix(900, 9, 500)]).kinds).toEqual([]);
  });
  it('the exit margin grows with a poor (but usable) accuracy', () => {
    // 220 m away with 90 m accuracy: needs 150 + 90 = 240 m to count as outside.
    expect(run([home], [...inside, fix(220, 6, 90), fix(220, 9, 90)]).kinds).toEqual([]);
  });
});

describe('duplicates, order and gaps', () => {
  const inside = [fix(10, 0), fix(10, 3)];
  it('a repeated fix (same timestamp) counts once', () => {
    const f = fix(900, 6);
    expect(run([home], [...inside, f, f]).kinds).toEqual([]);
  });
  it('an older fix does not count and does not go back in time', () => {
    const { kinds, tracking } = run([home], [...inside, fix(900, 9), fix(900, 6)]);
    expect(kinds).toEqual([]);
    expect(tracking.home!.lastTs).toBe(T0 + 9 * MIN);
  });
  it('replaying the same sequence into the final state raises nothing new', () => {
    const seq = [...inside, fix(900, 6), fix(900, 9)];
    const first = run([home], seq);
    expect(first.kinds).toEqual(['leave:home']);
    expect(run([home], seq, first.tracking).kinds).toEqual([]);
  });
  it('a long gap cancels a half-confirmed change', () => {
    const gapMin = TRANSITION.maxGapMs / MIN + 5;
    expect(run([home], [...inside, fix(900, 6), fix(900, 6 + gapMin)]).kinds).toEqual([]);
  });
  it('after a gap the next two fixes can still confirm', () => {
    const gapMin = TRANSITION.maxGapMs / MIN + 5;
    const { kinds } = run(
      [home],
      [...inside, fix(900, 6), fix(900, 6 + gapMin), fix(900, 9 + gapMin)],
    );
    expect(kinds).toEqual(['leave:home']);
  });
});

describe('place changes', () => {
  it('forgets state for a deleted place', () => {
    const first = run([home], [fix(10, 0), fix(10, 3)]);
    expect(advance([], first.tracking, fix(10, 6)).tracking).toEqual({});
  });
  it('starts over when a place moves or is resized, with no alert', () => {
    const first = run([home], [fix(10, 0), fix(10, 3)]);
    const bigger = { ...home, radiusM: 300 };
    const { kinds, tracking } = run([bigger], [fix(900, 6), fix(900, 9)], first.tracking);
    expect(kinds).toEqual([]);
    expect(tracking.home!.status).toBe('outside');
  });
});
