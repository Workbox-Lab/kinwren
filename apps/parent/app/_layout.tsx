import {
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  useDeviceTokenSync,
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
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
