import {
  EmptyState,
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
} from '@kinwren/shared';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { familyStorage } from '../src/familyStorage';

export default function RootLayout() {
  useEffect(() => {
    initFirebase(runtimeConfigFromExpo(), process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN).catch(
      (error) => console.warn('Firebase init failed:', error),
    );
  }, []);
  // Load the saved family id so the map and alerts know which family to show.
  useEffect(() => {
    initFamilySession(familyStorage).catch((error) =>
      console.warn('Family id load failed:', error),
    );
  }, []);
  useDeviceTokenSync();
  // If a parent removes this parent from the family, clear the saved family id, remove the
  // notification token and sign out. Returning the message below unmounts the screens, which
  // stops their Firestore listeners.
  const removedMessage = useMembershipGuard(useFamilySession());
  if (removedMessage) {
    return <EmptyState title="Removed from the family" body={removedMessage} />;
  }
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
