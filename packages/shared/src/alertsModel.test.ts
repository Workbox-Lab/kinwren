import { describe, expect, it } from 'vitest';
import {
  alertTypeOf,
  buildAlertFeed,
  describeAlert,
  isOpenSos,
  relativeTime,
  type AlertWithId,
} from './alertsModel';
import { SIGNAL, type PlaceAlertDoc, type SignalAlertDoc } from './schema';

const NOW = 1_800_000_000_000;
const MIN = 60_000;

const place = (id: string, at: number, extra: Partial<PlaceAlertDoc> = {}): AlertWithId => ({
  id,
  childUid: 'kid',
  childName: 'Mia',
  placeId: 'p',
  placeName: 'School',
  placeKind: 'school',
  kind: 'arrive',
  at,
  createdAt: at,
  late: false,
  ...extra,
});
const signal = (
  id: string,
  type: SignalAlertDoc['type'],
  at: number,
  extra: Partial<SignalAlertDoc> = {},
): AlertWithId => ({
  id,
  type,
  childUid: 'kid',
  childName: 'Mia',
  signalId: `sig-${id}`,
  at,
  createdAt: at + 30_000,
  status: 'accepted',
  ackAt: null,
  safeAt: null,
  locationState: type === 'sos' ? 'none' : null,
  sharing: null,
  fix: null,
  ...extra,
});

describe('alert type', () => {
  it('treats a document with no type as a place alert', () => {
    expect(alertTypeOf({})).toBe('place');
    expect(alertTypeOf(place('a', 1))).toBe('place');
    expect(alertTypeOf({ type: 'sos' })).toBe('sos');
  });
  it('shows an old place alert exactly as before', () => {
    const v = describeAlert(place('a', NOW, { late: true }), NOW);
    expect(v).toMatchObject({
      title: 'Mia arrived at School (reported late)',
      type: 'place',
      ackable: false,
      ackTarget: null,
      tone: 'normal',
    });
  });
});

describe('open SOS pinning', () => {
  it('pins every open SOS above the feed, newest first, once each', () => {
    const old = signal('old', 'sos', NOW - 5 * 86_400_000);
    const recent = signal('recent', 'sos', NOW - MIN);
    const feed = [recent, place('p1', NOW - 2 * MIN)];
    const r = buildAlertFeed(feed, [old, recent]);
    expect(r.pinned.map((a) => a.id)).toEqual(['recent', 'old']);
    expect(r.rest.map((a) => a.id)).toEqual(['p1']);
  });
  it('an old open SOS outside the newest-50 feed is still pinned', () => {
    const feed = Array.from({ length: 50 }, (_, i) => place(`p${i}`, NOW - i * MIN));
    const old = signal('old', 'sos', NOW - 30 * 86_400_000);
    const r = buildAlertFeed(feed, [old]);
    expect(r.pinned.map((a) => a.id)).toEqual(['old']);
    expect(r.rest).toHaveLength(50);
  });
  it('does not pin an answered, safe or non-SOS item', () => {
    const items = [
      signal('ack', 'sos', NOW, { status: 'acknowledged' }),
      signal('safe', 'sos', NOW, { status: 'cancelled', safeAt: NOW }),
      signal('pick', 'pickup', NOW),
    ];
    expect(items.map(isOpenSos)).toEqual([false, false, false]);
    expect(buildAlertFeed(items, items).pinned).toEqual([]);
  });
});

describe('describeAlert for SOS', () => {
  it('shows the stored position with its age at press time, and is urgent and ackable', () => {
    const a = signal('s', 'sos', NOW - 4 * MIN, {
      locationState: 'fix',
      sharing: 'on',
      fix: { lat: 1.5, lng: 2.5, accuracy: 24.6, ts: NOW - 14 * MIN, ageAtPressMs: 10 * MIN },
    });
    const v = describeAlert(a, NOW);
    expect(v.title).toBe('Mia pressed SOS');
    expect(v.tone).toBe('urgent');
    expect(v.ackable).toBe(true);
    expect(v.ackTarget).toEqual({ childUid: 'kid', signalId: 'sig-s' });
    const text = v.lines.join('\n');
    expect(text).toContain('1.50000, 2.50000');
    expect(text).toContain('about 25 m accuracy');
    expect(text).toContain('10 min before the button was pressed');
    expect(text).toContain('Pressed 4 min ago');
  });
  it('says plainly when there is no position, and when sharing was off', () => {
    expect(describeAlert(signal('s', 'sos', NOW), NOW).lines.join('\n')).toContain(
      'No position was available',
    );
    const off = describeAlert(signal('s', 'sos', NOW, { sharing: 'off' }), NOW);
    expect(off.lines.join('\n')).toContain('Location sharing was off on this phone.');
  });
  it('waits, then says not acknowledged at the threshold', () => {
    const early = describeAlert(
      signal('s', 'sos', NOW),
      NOW + SIGNAL.unacknowledgedAfterMs - 31_000,
    );
    expect(early.lines.join('\n')).toContain('Waiting for a parent');
    const late = describeAlert(
      signal('s', 'sos', NOW),
      NOW + SIGNAL.unacknowledgedAfterMs + 30_000,
    );
    expect(late.lines.join('\n')).toContain('Not acknowledged yet');
    expect(late.lines.join('\n')).toContain('Call Mia now');
  });
  it('acknowledged says "a parent", is not ackable and is not urgent', () => {
    const v = describeAlert(signal('s', 'sos', NOW, { status: 'acknowledged', ackAt: NOW }), NOW);
    expect(v.lines.join('\n')).toContain('A parent has seen this.');
    expect(v).toMatchObject({ ackable: false, ackTarget: null, tone: 'normal' });
  });
  it('shows the I\u2019m safe follow-up', () => {
    const v = describeAlert(signal('s', 'sos', NOW, { status: 'cancelled', safeAt: NOW }), NOW);
    expect(v.lines.join('\n')).toContain('Mia says they are safe.');
    expect(v.ackable).toBe(false);
  });
});

describe('describeAlert for pick-up and I\u2019m OK', () => {
  it('pick-up is ackable with no position', () => {
    const v = describeAlert(signal('p', 'pickup', NOW), NOW);
    expect(v.title).toBe('Mia asked for a pick up');
    expect(v.ackable).toBe(true);
    expect(v.lines.join('\n')).not.toContain('position');
  });
  it('I\u2019m OK is quiet and never ackable', () => {
    const v = describeAlert(signal('o', 'ok', NOW), NOW);
    expect(v).toMatchObject({ title: "Mia says: I'm OK", tone: 'quiet', ackable: false });
  });
});

describe('copy', () => {
  it('never promises that parents were alerted, a guarantee or emergency help', () => {
    const all = [
      signal('a', 'sos', NOW),
      signal('b', 'pickup', NOW),
      signal('c', 'ok', NOW),
      signal('d', 'sos', NOW, { status: 'acknowledged' }),
    ]
      .flatMap((a) => {
        const v = describeAlert(a, NOW + 10 * MIN);
        return [v.title, ...v.lines];
      })
      .join('\n');
    expect(all).not.toMatch(
      /have been alerted|has been alerted|guarantee|help is (coming|on the way)|emergency services will/i,
    );
    expect(all).toContain('not an emergency service');
  });
  it('formats ages', () => {
    expect([0, 59_000, MIN, 59 * MIN, 60 * MIN, 25 * 60 * MIN].map(relativeTime)).toEqual([
      'less than a minute',
      'less than a minute',
      '1 min',
      '59 min',
      '1 h',
      '1 d',
    ]);
  });
});
