import { describe, expect, it } from 'vitest';
import { bannerForMessage, permissionView, routeForNotification } from './notificationRouting';

describe('routeForNotification', () => {
  it('sends an SOS, pick-up or place push of this family to the Alerts tab with the alert id', () => {
    for (const type of ['sos', 'pickup', 'place']) {
      expect(routeForNotification({ type, familyId: 'f1', alertId: 'a1' }, 'f1')).toEqual({
        tab: 'alerts',
        alertId: 'a1',
        type,
      });
    }
  });
  it('still opens Alerts without an alert id', () => {
    expect(routeForNotification({ type: 'sos', familyId: 'f1' }, 'f1')).toMatchObject({
      tab: 'alerts',
      alertId: null,
    });
  });
  it('ignores other pushes, another family, a missing family and a parent with no family', () => {
    expect(routeForNotification(undefined, 'f1')).toBeNull();
    expect(routeForNotification(null, 'f1')).toBeNull();
    expect(routeForNotification({}, 'f1')).toBeNull();
    expect(routeForNotification({ type: 'chat', familyId: 'f1' }, 'f1')).toBeNull();
    expect(routeForNotification({ type: 'ok', familyId: 'f1' }, 'f1')).toBeNull();
    expect(routeForNotification({ type: 'sos', familyId: 'other' }, 'f1')).toBeNull();
    expect(routeForNotification({ type: 'sos' }, 'f1')).toBeNull();
    expect(routeForNotification({ type: 'sos', familyId: 'f1' }, null)).toBeNull();
    expect(routeForNotification({ type: 5, familyId: 'f1' }, 'f1')).toBeNull();
  });
});

describe('bannerForMessage', () => {
  const msg = (type: string, title = 'SOS from Mia') => ({
    notification: { title, body: 'Pressed 2 min ago.' },
    data: { type, familyId: 'f1', alertId: 'a1' },
  });
  it('builds a banner, urgent for SOS and pick-up and calm for a place alert', () => {
    expect(bannerForMessage(msg('sos'), 'f1')).toMatchObject({
      title: 'SOS from Mia',
      body: 'Pressed 2 min ago.',
      urgent: true,
      route: { tab: 'alerts', alertId: 'a1' },
    });
    expect(bannerForMessage(msg('pickup'), 'f1')?.urgent).toBe(true);
    expect(bannerForMessage(msg('place'), 'f1')?.urgent).toBe(false);
  });
  it('shows nothing for a push that is not ours or has no title', () => {
    expect(bannerForMessage(msg('sos'), 'other')).toBeNull();
    expect(bannerForMessage({ data: msg('sos').data }, 'f1')).toBeNull();
    expect(bannerForMessage(msg('x'), 'f1')).toBeNull();
  });
});

describe('permissionView', () => {
  it('granted is on and offers no button', () => {
    expect(permissionView('granted')).toMatchObject({ on: true, action: null, actionLabel: null });
  });
  it('denied and unknown offer to ask, and say SOS alerts will not pop up', () => {
    for (const s of ['denied', 'unknown'] as const) {
      const v = permissionView(s);
      expect(v).toMatchObject({ on: false, action: 'request' });
      expect(v.body).toContain('SOS and pick-up alerts will not pop up');
    }
  });
  it('after "never ask again" only Android settings can help', () => {
    expect(permissionView('never_ask_again')).toMatchObject({
      on: false,
      action: 'open_settings',
      actionLabel: 'Open Android settings',
    });
  });
});
