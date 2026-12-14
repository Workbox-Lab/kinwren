// Fixed answers for the parent app's own hooks, chosen by the address. Preview only.
import type { AlertWithId } from '../../../shared/src/alertsModel';
import { childCard } from '../../../shared/src/locationView';
import type { MemberRow } from '../../../shared/src/parentSession';
import type { LatestLocation, Place } from '../../../shared/src/schema';

const q = new URLSearchParams(location.search);
const NOW = Date.now();

const fix = (lat: number, lng: number, ageMs: number): LatestLocation => ({
  lat,
  lng,
  accuracy: 12,
  speed: 1.2,
  battery: 0.64,
  ts: NOW - ageMs,
  receivedAt: NOW - ageMs,
});

export function useNow() {
  return NOW;
}

export function useChildren() {
  const kids = [
    { uid: 'k1', name: 'Mia', latest: fix(-26.2041, 28.0473, 4 * 60_000), sharing: 'on' as const },
    { uid: 'k2', name: 'Leo', latest: fix(-26.2101, 28.0533, 3 * 3600_000), sharing: 'off' as const },
  ];
  return {
    error: null,
    rows: kids.map((k) => ({ card: childCard(k, NOW), latest: k.latest })),
  };
}

export function usePlaces() {
  const places = [
    { id: 'p1', name: 'Home', kind: 'home', lat: -26.2061, lng: 28.0493, radiusM: 150 },
  ] as (Place & { id: string })[];
  return { places, error: null };
}

const sos = (status: 'accepted' | 'acknowledged'): AlertWithId => ({
  id: `sos-${status}`,
  type: 'sos',
  childUid: 'k1',
  childName: 'Mia',
  signalId: 's1',
  at: NOW - 3 * 60_000,
  createdAt: NOW - 3 * 60_000 + 2000,
  status,
  ackAt: null,
  safeAt: null,
  locationState: 'fix',
  sharing: 'on',
  fix: { lat: -26.2041, lng: 28.0473, accuracy: 12, ts: NOW, ageAtPressMs: 90_000 },
});
const other = (type: 'pickup' | 'ok', id: string): AlertWithId => ({
  ...sos('acknowledged'),
  id,
  type,
  status: type === 'ok' ? 'accepted' : 'acknowledged',
  at: NOW - 2 * 3600_000,
  createdAt: NOW - 2 * 3600_000,
});

export function useAlerts() {
  if (q.get('alerts') === 'empty') return { alerts: [] as AlertWithId[], openSos: [], error: null };
  const open = sos('accepted');
  return {
    alerts: [open, other('pickup', 'pk'), other('ok', 'ok'), { ...sos('acknowledged'), id: 'old', at: NOW - 86_400_000, createdAt: NOW - 86_400_000 }],
    openSos: [open],
    error: null,
  };
}

export function useMembers() {
  const members: MemberRow[] = [
    { uid: 'me-uid-123456', name: 'Sam', role: 'parent', joinedAt: NOW - 9e8 },
    { uid: 'k1-uid-abcdef', name: 'Mia', role: 'child', joinedAt: NOW - 8e8 },
  ];
  return { members, error: null };
}

export const useOpenSosCount = () => 1;

export function useNotificationPermission() {
  const state = (q.get('perm') ?? 'granted') as 'granted' | 'denied' | 'never_ask_again' | 'unknown';
  return { state, request: async () => {}, openSettings: () => {} };
}
