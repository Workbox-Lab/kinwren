import { initFirebase, runtimeConfigFromExpo, useDeviceTokenSync } from '@kinwren/shared';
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
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
