import {
  createSender,
  createSignalStore,
  makeSignalId,
  registerLocalStateCleaner,
  sendSignal,
  startSignal,
  waitForUid,
  cancelEntry,
  type QueueStorage,
  type SignalKind,
  type StartResult,
} from '@kinwren/shared';
import * as SecureStore from 'expo-secure-store';
import { familyStorage } from './familyStorage';

const KEY = 'kinwren.signalQueue';

/**
 * The queue is kept in the same Keystore-backed store as the family id. It holds at most four
 * small entries, far below the 2 KB value size (QUEUE_CAP and fitsStore in signalQueue.ts).
 */
const storage: QueueStorage = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) => SecureStore.setItemAsync(KEY, value),
  remove: () => SecureStore.deleteItemAsync(KEY),
};

export const signalStore = createSignalStore(storage);

const identity = async () => ({
  familyId: await familyStorage.get(),
  uid: await waitForUid(3000),
});

export const sender = createSender({
  store: signalStore,
  send: sendSignal,
  identity,
  now: () => Date.now(),
});

// Sign-out and removal run this: a queued press that can no longer be sent is forgotten with the
// rest of the family's local data (docs/DECISIONS.md #24).
registerLocalStateCleaner('signalQueue', () => signalStore.clear());

/**
 * Saves a press on this phone, then asks the sender to work. Resolves after the press is on disk.
 * Rejects when it could not be saved: the screen says so and never claims it was queued.
 * `holdMs` is the local cancel window: the entry is not sent before it ends.
 */
export async function pressSignal(
  kind: SignalKind,
  options: { holdMs?: number; resolvesId?: string } = {},
): Promise<StartResult> {
  const { familyId, uid } = await identity();
  if (!familyId || !uid) throw new Error('not signed in');
  const now = Date.now();
  let result = null as StartResult | null;
  await signalStore.update((s) => {
    result = startSignal(s, {
      kind,
      familyId,
      uid,
      now,
      id: makeSignalId(kind, now, Math.random),
      holdMs: options.holdMs,
      resolvesId: options.resolvesId,
    });
    return result.state;
  });
  if (!result) throw new Error('not queued');
  void sender.flush(true);
  // The cancel window keeps the entry back; send it as soon as the window ends.
  if (options.holdMs) setTimeout(() => void sender.flush(false), options.holdMs + 100);
  return result;
}

/** The local cancel. Works until a call has started for this press. */
export const cancelPress = (id: string) =>
  signalStore.update((s) => cancelEntry(s, id, sender.inFlight().has(id)));
