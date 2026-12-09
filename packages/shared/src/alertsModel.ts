import { alertLine } from './locationView';
import { SIGNAL, type AlertType, type PlaceAlertDoc, type SignalAlertDoc } from './schema';

// What the parent Alerts tab shows. Pure, so every wording and threshold is unit-tested.
// Rules: a stored alert is never presented as live; it always carries its age. Nothing here says
// that a parent "has been alerted" or that help is coming: Kinwren is best effort.

/** A document in families/{f}/alerts. One written before Round 4 has no `type`: it is a place alert. */
export type AlertDoc = (PlaceAlertDoc & { type?: 'place' }) | SignalAlertDoc;
export type AlertWithId = AlertDoc & { id: string };

export function alertTypeOf(a: { type?: AlertType }): AlertType {
  return a.type ?? 'place';
}

const isSignal = (a: AlertDoc): a is SignalAlertDoc => alertTypeOf(a) !== 'place';

/** An SOS nobody has acknowledged and the child has not marked safe. */
export const isOpenSos = (a: AlertDoc): boolean =>
  alertTypeOf(a) === 'sos' && (a as SignalAlertDoc).status === 'accepted';

export interface AlertFeed {
  /** Open SOS, newest first, always shown above the ordinary feed. */
  pinned: AlertWithId[];
  /** The ordinary feed (newest first, as read), without the pinned items. */
  rest: AlertWithId[];
}

/**
 * The ordinary feed is the newest 50 alerts, so an old unanswered SOS can fall out of it. The
 * open SOS come from their own query and are pinned above, once each.
 */
export function buildAlertFeed(feed: AlertWithId[], openSos: AlertWithId[]): AlertFeed {
  const pinned = openSos.filter(isOpenSos).sort((a, b) => b.at - a.at);
  const ids = new Set(pinned.map((a) => a.id));
  return { pinned, rest: feed.filter((a) => !ids.has(a.id)) };
}

export function relativeTime(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return 'less than a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

export interface AlertView {
  id: string;
  type: AlertType;
  title: string;
  /** Detail lines, in order. Positions appear here, in the app, never in a notification. */
  lines: string[];
  tone: 'urgent' | 'normal' | 'quiet';
  /** Offer the "I've seen this" button. */
  ackable: boolean;
  /** For an ackable SOS or pick-up: the child it belongs to and its signal id. */
  ackTarget: { childUid: string; signalId: string } | null;
  /** Epoch ms for the time line the screen formats. */
  at: number;
}

function locationLines(a: SignalAlertDoc): string[] {
  const lines: string[] = [];
  if (a.sharing === 'off' || a.sharing === 'not_available') {
    lines.push('Location sharing was off on this phone.');
  }
  if (a.fix) {
    const age = a.fix.ageAtPressMs;
    lines.push(
      `Last known position: ${a.fix.lat.toFixed(5)}, ${a.fix.lng.toFixed(5)}, about ${Math.round(a.fix.accuracy)} m accuracy, taken ${age < 60_000 ? 'less than a minute' : relativeTime(age)} before the button was pressed.`,
    );
  } else {
    lines.push('No position was available when this was sent.');
  }
  return lines;
}

export function describeAlert(a: AlertWithId, now: number): AlertView {
  const type = alertTypeOf(a);
  if (!isSignal(a)) {
    return {
      id: a.id,
      type,
      title: alertLine(a),
      lines: [],
      tone: 'normal',
      ackable: false,
      ackTarget: null,
      at: a.at,
    };
  }
  const lines: string[] = [];
  const name = a.childName;
  const title =
    type === 'sos'
      ? `${name} pressed SOS`
      : type === 'pickup'
        ? `${name} asked for a pick up`
        : `${name} says: I'm OK`;
  const pressedAgo = relativeTime(now - a.at);
  lines.push(`Pressed ${pressedAgo} ago. Received ${relativeTime(now - a.createdAt)} ago.`);
  if (type === 'sos') lines.push(...locationLines(a));
  const open = a.status === 'accepted';
  if (type !== 'ok') {
    if (a.safeAt != null) lines.push(`${name} says they are safe.`);
    if (a.status === 'acknowledged') lines.push('A parent has seen this.');
    else if (open) {
      lines.push(
        now - a.createdAt >= SIGNAL.unacknowledgedAfterMs
          ? `Not acknowledged yet. No parent has marked it as seen after ${relativeTime(SIGNAL.unacknowledgedAfterMs)}. Call ${name} now.`
          : 'Waiting for a parent to mark it as seen.',
      );
    }
  }
  lines.push(
    'Kinwren is best effort and not an emergency service. Call your local emergency number.',
  );
  const ackable = type !== 'ok' && open;
  return {
    id: a.id,
    type,
    title,
    lines,
    tone: type === 'ok' ? 'quiet' : open ? 'urgent' : 'normal',
    ackable,
    ackTarget: ackable ? { childUid: a.childUid, signalId: a.signalId } : null,
    at: a.at,
  };
}
