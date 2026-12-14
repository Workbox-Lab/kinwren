import { SHELL_COPY, useFamilySession } from '@kinwren/shared';
import { PARENT_TABS, useTheme } from '@kinwren/ui';
import { Tabs } from 'expo-router';
import { useOpenSosCount } from '../../src/useFamilyData';
import { AppTabBar, sceneStyleFor, tabScreenOptions } from '../../src/shell';

// Four tabs: Map, Alerts, Places, Family. Controls and Activity are stack routes next to this
// group (app/controls.tsx, app/activity.tsx): same URLs, opened from "Coming later" rows on Family.
export default function TabsLayout() {
  const theme = useTheme();
  const openSos = useOpenSosCount(useFamilySession());
  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} alertsOpenSos={openSos > 0} />}
      screenOptions={tabScreenOptions(theme)}
    >
      {PARENT_TABS.map((t) => (
        <Tabs.Screen
          key={t.route}
          name={t.route}
          options={{ title: SHELL_COPY.tabs[t.route], sceneStyle: sceneStyleFor(t.route, theme) }}
        />
      ))}
    </Tabs>
  );
}
