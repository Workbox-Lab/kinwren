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
// Defines the background location task at module level, before React mounts.
import '../src/locationTask';

export default function RootLayout() {
  useEffect(() => {
    initFirebase(runtimeConfigFromExpo(), process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN).catch(
      (error) => console.warn('Firebase init failed:', error),
    );
  }, []);
  // Load the saved family id so the removal watch starts right away after an app restart.
  useEffect(() => {
    initFamilySession(familyStorage).catch((error) =>
      console.warn('Family id load failed:', error),
    );
  }, []);
  useDeviceTokenSync();
  // Shows a plain message after a parent removes this phone from the family.
  const { message: removedMessage } = useMembershipGuard(useFamilySession());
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
