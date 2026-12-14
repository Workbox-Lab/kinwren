// Fixed answers for the child app's own hooks, chosen by the address (?sig=, ?step=).
import type { CapabilityId } from '../../../shared/src/capabilities';
import type { CapabilityState } from '../../../shared/src/schema';
import { describeSignal, type SignalViewInput } from '../../../shared/src/signalFlow';

const q = new URLSearchParams(location.search);
const T = Date.now() - 90_000;
const press = { id: 'sos-0000000000000000', familyId: 'f', at: T };
const server = (status: 'accepted' | 'acknowledged', pushAttempted: boolean) => ({
  status,
  pushAttempted,
  receivedAt: T,
  ackAt: null,
  safeAt: null,
});
const base = { kind: 'sos' as const, press, safeQueued: false, now: Date.now() };

export function useSignals() {
  const sig = q.get('sig');
  const inputs: Record<string, SignalViewInput> = {
    pushed: { ...base, server: server('accepted', true), queued: null, sending: false },
    notsent: {
      ...base,
      press: { ...press, outcome: 'expired' },
      server: null,
      queued: null,
      sending: false,
    },
  };
  const input = sig ? inputs[sig] : undefined;
  const views = input
    ? { sos: { id: press.id, at: T, view: describeSignal(input) } }
    : {};
  return { views, now: Date.now() };
}

export const pressSignal = async () => ({ id: 'sos-new-0000000000', created: true });
export const cancelPress = async () => {};

export function useLocationSharing() {
  return {
    capability: 'off' as CapabilityState,
    status: {
      capability: 'off' as CapabilityState,
      headline: 'Not set up',
      detail: 'Location sharing is not on. Nothing is shared.',
    },
    step: (q.get('step') ?? 'disclosure') as never,
    startFailed: false,
    acceptDisclosure: () => {},
    advance: async () => {},
    openSettings: () => {},
  };
}

export function useMonitoringState(): Record<CapabilityId, CapabilityState> {
  return {
    account: 'on',
    pushToken: 'on',
    location: 'off',
    sos: 'on',
    checkIns: 'on',
    screenTime: 'off',
    appBlocking: 'off',
    familyChat: 'off',
  } as Record<CapabilityId, CapabilityState>;
}

export const useRouter = () => ({ navigate: () => {}, push: () => {} });
export const useFocusEffect = () => {};
