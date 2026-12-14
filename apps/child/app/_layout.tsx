import {
  SHELL_COPY,
  forgetFamilyOnThisPhone,
  initFamilySession,
  initFirebase,
  runtimeConfigFromExpo,
  useChildRoute,
  useDeviceTokenSync,
  useFamilySession,
  useMembershipGuard,
} from '@kinwren/shared';
import {
  Button,
  CHILD_EXTRA_ROUTES,
  Card,
  Screen,
  StateView,
  Text,
  ThemeProvider,
  useTheme,
} from '@kinwren/ui';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import * as SystemUI from 'expo-system-ui';
import { familyStorage } from '../src/familyStorage';
import { LEGACY_SCENE_BACKGROUND, tabScreenOptions } from '../src/shell';
import { SignalSync } from '../src/SignalSync';
// Defines the background location task at module level, before React mounts.
import '../src/locationTask';
// Registers the cleaner that forgets queued SOS and check-ins on sign-out and removal.
import '../src/signals';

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
    <ThemeProvider personality="child">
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

  const words = SHELL_COPY.root;
  if (route === 'loading') {
    return (
      <Screen scroll={false}>
        <StateView kind="loading" message={`${words.loadingTitle}. ${words.childLoadingBody}`} />
      </Screen>
    );
  }
  if (route === 'removed') {
    // dismiss clears the message. The guard already cleared the saved id and signed out, so the
    // route becomes 'unpaired' and the code screen opens, with no app restart.
    return (
      <Screen scroll={false}>
        <Card tone="soft" icon="users" title={words.removedTitle}>
          <Text>{removed.message ?? ''}</Text>
        </Card>
        <Button label={words.childEnterCode} onPress={removed.dismiss} fullWidth size="lg" />
      </Screen>
    );
  }
  if (route === 'signed-out') {
    return (
      <Screen scroll={false}>
        <Card tone="soft" icon="lock" title={words.signedOutTitle}>
          <Text>{words.signedOutBody}</Text>
        </Card>
        <Button
          label={words.childEnterCode}
          onPress={() => void forgetFamilyOnThisPhone()}
          fullWidth
          size="lg"
        />
      </Screen>
    );
  }
  // Route gating lives here, not in a redirect: a screen whose guard is false cannot be opened,
  // also by the back button or a deep link.
  return (
    <>
      {/* The pair screen is a legacy white page until it is rebuilt, so its status bar stays dark. */}
      <StatusBar style={route === 'unpaired' ? 'dark' : 'auto'} />
      {/* Sends queued SOS and check-ins from app start, on any screen. */}
      {route === 'paired' ? <SignalSync /> : null}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: LEGACY_SCENE_BACKGROUND },
        }}
      >
        <Stack.Protected guard={route === 'unpaired'}>
          <Stack.Screen name="pair" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'paired'}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          {/* Opened from rows on About. Same URLs as before; the header has a back arrow. */}
          {CHILD_EXTRA_ROUTES.map((r) => (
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
    </>
  );
}
