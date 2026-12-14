import {
  PARENT_REMOVED_MESSAGE,
  SHELL_COPY,
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  signOutAndClear,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
  useParentSession,
} from '@kinwren/shared';
import {
  Button,
  Card,
  PARENT_EXTRA_ROUTES,
  Screen,
  StateView,
  Text,
  ThemeProvider,
  useTheme,
} from '@kinwren/ui';
import { Stack } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { familyStorage } from '../src/familyStorage';
import { NotificationBanner } from '../src/NotificationBanner';
import { LEGACY_SCENE_BACKGROUND, tabScreenOptions } from '../src/shell';
import { useParentNotifications } from '../src/useNotifications';

/** Window background that follows the theme, so no white flash shows behind a dark screen. */
function WindowBackground() {
  const { colors } = useTheme();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);
  return null;
}

export default function RootLayout() {
  // The theme follows the phone's light or dark setting (no switch in the app).
  return (
    <ThemeProvider personality="parent">
      <WindowBackground />
      <Root />
    </ThemeProvider>
  );
}

function Root() {
  const theme = useTheme();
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

  const words = SHELL_COPY.root;
  if (removed.message) {
    return (
      <Screen scroll={false}>
        <Card tone="soft" icon="users" title={words.removedTitle}>
          <Text>{removed.message}</Text>
        </Card>
        <Button label={words.parentSignInAgain} onPress={removed.dismiss} fullWidth />
      </Screen>
    );
  }
  if (route === 'loading') {
    return (
      <Screen scroll={false}>
        <StateView kind="loading" message={`${words.loadingTitle}. ${words.parentLoadingBody}`} />
      </Screen>
    );
  }
  if (route === 'recovery-failed') {
    return (
      <Screen scroll={false}>
        <Card tone="warn" icon="alert-triangle" title={words.recoveryTitle}>
          <Text>{words.recoveryBody}</Text>
        </Card>
        <Button label={words.tryAgain} onPress={retry} fullWidth />
        <Button
          label={words.signOut}
          variant="secondary"
          fullWidth
          onPress={() => user && void signOutAndClear(user.uid)}
        />
      </Screen>
    );
  }
  // Route gating lives here, not in a redirect: a screen whose guard is false cannot be opened,
  // also by the back button or a deep link.
  return (
    <>
      {/* The sign-in and create-family screens are legacy white pages until they are rebuilt. */}
      <StatusBar style={route === 'app' ? 'auto' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: LEGACY_SCENE_BACKGROUND },
        }}
      >
        <Stack.Protected guard={route === 'sign-in'}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'family-setup'}>
          <Stack.Screen name="create-family" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'app'}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          {/* Opened from "Coming later" rows on Family. Same URLs as before; back arrow in the header. */}
          {PARENT_EXTRA_ROUTES.map((r) => (
            <Stack.Screen
              key={r.route}
              name={r.route}
              options={{
                headerShown: true,
                title: SHELL_COPY.tabs[r.route],
                ...tabScreenOptions(theme),
              }}
            />
          ))}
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
