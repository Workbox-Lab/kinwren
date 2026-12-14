import { startSignalSync } from '@kinwren/shared';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { sender, signalStore } from './signals';

/**
 * Mounted once by the root layout while this phone is signed in and paired. It sends queued SOS
 * and check-ins at app start and whenever the app comes to the front, whichever screen is open.
 * Renders nothing.
 */
export function SignalSync() {
  useEffect(
    () =>
      startSignalSync({
        sender,
        store: signalStore,
        onForeground: (callback) => {
          const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') callback();
          });
          return () => sub.remove();
        },
      }),
    [],
  );
  return null;
}
