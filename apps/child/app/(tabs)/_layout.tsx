import { SHELL_COPY } from '@kinwren/shared';
import { CHILD_TABS, useTheme } from '@kinwren/ui';
import { Tabs } from 'expo-router';
import { AppTabBar, sceneStyleFor, tabScreenOptions } from '../../src/shell';

// Four tabs: Home, Check in, SOS, About. Location, Screen time and Chat are stack routes next to
// this group (app/location.tsx and so on): same URLs, opened from rows on About.
export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={tabScreenOptions(theme)}>
      {CHILD_TABS.map((t) => (
        <Tabs.Screen
          key={t.route}
          name={t.route}
          options={{ title: SHELL_COPY.tabs[t.route], sceneStyle: sceneStyleFor(t.route, theme) }}
        />
      ))}
    </Tabs>
  );
}
