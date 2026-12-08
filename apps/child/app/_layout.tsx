import {
  EmptyState,
  initFirebase,
  runtimeConfigFromExpo,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
} from '@kinwren/shared';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

export default function RootLayout() {
  useEffect(() => {
    initFirebase(runtimeConfigFromExpo(), process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN).catch(
      (error) => console.warn('Firebase init failed:', error),
    );
  }, []);
  useDeviceTokenSync();
  // Shows a plain message after a parent removes this phone from the family.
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
