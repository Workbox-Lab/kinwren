import {
  Button,
  EmptyState,
  PARENT_REMOVED_MESSAGE,
  Screen,
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  signOutAndClear,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
  useParentSession,
} from '@kinwren/shared';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { familyStorage } from '../src/familyStorage';
import { NotificationBanner } from '../src/NotificationBanner';
import { useParentNotifications } from '../src/useNotifications';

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
  const { route, user, retry } = useParentSession();
  // Permission request, foreground banner and tap routing for SOS, pick-up and place alerts.
  const notifications = useParentNotifications(route === 'app');
  // If another parent removes this parent from the family, clear the saved family id, remove the
  // notification token and sign out. Returning the message below unmounts the screens, which
  // stops their Firestore listeners. "Sign in again" clears the message.
  const removed = useMembershipGuard(useFamilySession(), PARENT_REMOVED_MESSAGE);

  if (removed.message) {
    return (
      <Screen>
        <EmptyState title="Removed from the family" body={removed.message} />
        <Button label="Sign in again" onPress={removed.dismiss} />
      </Screen>
    );
  }
  if (route === 'loading') {
    return (
      <Screen>
        <EmptyState title="Loading" body="Checking your account." />
      </Screen>
    );
  }
  if (route === 'recovery-failed') {
    return (
      <Screen>
        <EmptyState
          title="Cannot find your family"
          body="Kinwren could not check whether your account already has a family. Check your internet connection and try again. Creating a new family now could leave your first one without a parent."
        />
        <Button label="Try again" onPress={retry} />
        <Button
          label="Sign out"
          kind="secondary"
          onPress={() => user && void signOutAndClear(user.uid)}
        />
      </Screen>
    );
  }
  // Route gating lives here, not in a redirect: a screen whose guard is false cannot be opened,
  // also by the back button or a deep link.
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={route === 'sign-in'}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'family-setup'}>
          <Stack.Screen name="create-family" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'app'}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
      </Stack>
      <NotificationBanner
        banner={notifications.banner}
        onOpen={notifications.open}
        onDismiss={notifications.dismiss}
      />
    </>
  );
}
