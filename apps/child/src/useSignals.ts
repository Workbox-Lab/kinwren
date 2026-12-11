import {
  describeSignal,
  emptyState,
  isPressShown,
  queuedEntry,
  serverViewOf,
  useAuthUser,
  useFamilySession,
  watchSignal,
  type ServerView,
  type SignalKind,
  type SignalState,
  type SignalView,
} from '@kinwren/shared';
import { useEffect, useMemo, useState } from 'react';
import { sender, signalStore } from './signals';

const KINDS: readonly SignalKind[] = ['sos', 'pickup', 'ok'];

export interface PressView {
  id: string;
  at: number;
  view: SignalView;
}

/**
 * State for the SOS and check-in screens: the queue on this phone, the status documents the
 * family service wrote, and one view per kind built by describeSignal. Sending is started by SignalSync in the root layout, not here.
 */
export function useSignals(): { views: Partial<Record<SignalKind, PressView>>; now: number } {
  const familyId = useFamilySession();
  const { user } = useAuthUser();
  const uid = user?.uid ?? null;
  const [state, setState] = useState<SignalState>(emptyState());
  const [docs, setDocs] = useState<Record<string, ServerView | null>>({});
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let live = true;
    void signalStore.read().then((s) => live && setState(s));
    const off = signalStore.subscribe(setState);
    return () => {
      live = false;
      off();
    };
  }, []);

  const waiting = state.queue.length > 0;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), waiting ? 1000 : 15_000);
    return () => clearInterval(timer);
  }, [waiting]);

  // One listener per press that is still shown. The document does not exist until the family
  // service stores the press, so null means "not stored yet", not an error.
  const watched = KINDS.map((k) => state.last[k])
    .filter((p) => p && p.familyId === familyId && isPressShown(p, now))
    .map((p) => p!.id)
    .join(',');
  useEffect(() => {
    if (!familyId || !uid || !watched) return;
    const offs = watched.split(',').map((id) =>
      watchSignal(
        familyId,
        uid,
        id,
        (d) =>
          setDocs((prev) => ({
            ...prev,
            [id]: d
              ? {
                  status: d.status,
                  pushAttempted: d.pushAttempted,
                  receivedAt: d.receivedAt,
                  ackAt: d.ackAt,
                  safeAt: d.safeAt,
                }
              : null,
          })),
        (e) => console.warn('Signal status listener failed:', e),
      ),
    );
    return () => offs.forEach((off) => off());
  }, [familyId, uid, watched]);

  const views = useMemo(() => {
    const out: Partial<Record<SignalKind, PressView>> = {};
    for (const kind of KINDS) {
      const press = state.last[kind];
      if (!press || press.familyId !== familyId || !isPressShown(press, now)) continue;
      out[kind] = {
        id: press.id,
        at: press.at,
        view: describeSignal({
          kind,
          press,
          queued: queuedEntry(state, press.id),
          sending: sender.inFlight().has(press.id),
          server: serverViewOf(press, docs[press.id] ?? null),
          safeQueued: state.queue.some((e) => e.resolvesId === press.id),
          now,
        }),
      };
    }
    return out;
  }, [state, docs, familyId, now]);

  return { views, now };
}
