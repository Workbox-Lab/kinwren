import {
  childCard,
  watchAlerts,
  watchOpenSos,
  watchChildren,
  watchLatestLocation,
  watchLocationSharing,
  watchMembers,
  watchPlaces,
  type CapabilityState,
  type ChildCard,
  type LatestLocation,
  type MemberRow,
  type Place,
  type AlertWithId,
} from '@kinwren/shared';
import { useEffect, useState } from 'react';

type WithId<T> = T & { id: string };

/** Ticks so "updated 5 min ago" and the stale thresholds keep moving without new data. */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

export interface ChildRow {
  card: ChildCard;
  latest: LatestLocation | null;
}

/**
 * Children with their latest position and what each phone says about sharing. One snapshot
 * listener per child. Errors (for example permission-denied after this parent was removed) are
 * returned as `error` and never shown as an empty map.
 */
export function useChildren(familyId: string | null) {
  const now = useNow();
  const [kids, setKids] = useState<{ uid: string; name: string }[] | null>(null);
  const [latest, setLatest] = useState<Record<string, LatestLocation | null>>({});
  const [sharing, setSharing] = useState<Record<string, CapabilityState | null>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!familyId) return;
    setKids(null);
    return watchChildren(familyId, setKids, (e) => setError(String(e)));
  }, [familyId]);

  // Changes only when the set of children changes, so listeners are not rebuilt on every update.
  const kidIds = (kids ?? []).map((k) => k.uid).join(',');
  useEffect(() => {
    if (!familyId || !kidIds) return;
    const stops = kidIds.split(',').flatMap((uid) => [
      watchLatestLocation(
        familyId,
        uid,
        (l) => setLatest((s) => ({ ...s, [uid]: l })),
        (e) => setError(String(e)),
      ),
      watchLocationSharing(
        familyId,
        uid,
        (c) => setSharing((s) => ({ ...s, [uid]: c })),
        () => undefined, // the phone may not have written a state yet
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [familyId, kidIds]);

  const rows: ChildRow[] | null =
    kids &&
    kids.map((k) => {
      const l = latest[k.uid] ?? null;
      return {
        latest: l,
        card: childCard(
          { uid: k.uid, name: k.name, latest: l, sharing: sharing[k.uid] ?? null },
          now,
        ),
      };
    });
  return { rows, error, now };
}

export function usePlaces(familyId: string | null) {
  const [places, setPlaces] = useState<WithId<Place>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!familyId) return;
    return watchPlaces(familyId, setPlaces, (e) => setError(String(e)));
  }, [familyId]);
  return { places, error };
}

/** The newest 50 alerts and, separately, every open SOS so an old one is never scrolled out. */
export function useAlerts(familyId: string | null) {
  const [alerts, setAlerts] = useState<AlertWithId[] | null>(null);
  const [openSos, setOpenSos] = useState<AlertWithId[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!familyId) return;
    const stops = [
      watchAlerts(familyId, setAlerts, (e) => setError(String(e))),
      watchOpenSos(familyId, setOpenSos, (e) => setError(String(e))),
    ];
    return () => stops.forEach((stop) => stop());
  }, [familyId]);
  return { alerts, openSos, error };
}

/** How many SOS alerts are open. Drives the dot on the Alerts tab. An error shows no dot. */
export function useOpenSosCount(familyId: string | null) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!familyId) return;
    const stop = watchOpenSos(
      familyId,
      (rows) => setCount(rows.length),
      () => setCount(0),
    );
    return () => {
      stop();
      setCount(0);
    };
  }, [familyId]);
  return count;
}

export function useMembers(familyId: string | null) {
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!familyId) return;
    return watchMembers(familyId, setMembers, (e) => setError(String(e)));
  }, [familyId]);
  return { members, error };
}
