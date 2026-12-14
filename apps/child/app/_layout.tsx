import {
  Button,
  EmptyState,
  Screen,
  forgetFamilyOnThisPhone,
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  useChildRoute,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
} from '@kinwren/shared';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { familyStorage } from '../src/familyStorage';
import { SignalSync } from '../src/SignalSync';
// Defines the background location task at module level, before React mounts.
import '../src/locationTask';
// Registers the cleaner that forgets queued SOS and check-ins on sign-out and removal.
import '../src/signals';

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
  // Shows a plain message after a parent removes this phone. Only the member watch can cause it;
  // a refused or failed callable (wrong code, App Check, offline) never reaches this handler.
  const removed = useMembershipGuard(useFamilySession());
  const route = useChildRoute(removed.message);

  if (route === 'loading') {
    return (
      <Screen>
        <EmptyState title="Loading" body="Starting Kinwren." />
      </Screen>
    );
  }
  if (route === 'removed') {
    // dismiss clears the message. The guard already cleared the saved id and signed out, so the
    // route becomes 'unpaired' and the code screen opens, with no app restart.
    return (
      <Screen>
        <EmptyState title="Removed from the family" body={removed.message ?? ''} />
        <Button label="Enter a new code" onPress={removed.dismiss} />
      </Screen>
    );
  }
  if (route === 'signed-out') {
    return (
      <Screen>
        <EmptyState
          title="Signed out"
          body="This phone is no longer signed in to Kinwren, so it cannot share anything. Sharing is stopped. Ask a parent for a new code to join again."
        />
        <Button label="Enter a new code" onPress={() => void forgetFamilyOnThisPhone()} />
      </Screen>
    );
  }
  // Route gating lives here, not in a redirect: a screen whose guard is false cannot be opened,
  // also by the back button or a deep link.
  return (
    <>
      <StatusBar style="dark" />
      {/* Sends queued SOS and check-ins from app start, on any screen. */}
      {route === 'paired' ? <SignalSync /> : null}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={route === 'unpaired'}>
          <Stack.Screen name="pair" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'paired'}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
