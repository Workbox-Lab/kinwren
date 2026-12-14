import { SHELL_COPY } from '@kinwren/shared';
import { CHILD_TABS, TabBar, type Theme } from '@kinwren/ui';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

type TabBarFn = NonNullable<ComponentProps<typeof Tabs>['tabBar']>;
type TabBarProps = Parameters<TabBarFn>[0];

/** Maps the router's tab state to the shared TabBar. Pressing a tab only navigates. */
export function AppTabBar({ state, navigateToTab }: TabBarProps) {
  const items = CHILD_TABS.flatMap((t) => {
    const index = state.routes.findIndex((r) => r.name === t.route);
    const route = state.routes[index];
    if (!route) return [];
    return [
      {
        key: route.key,
        label: SHELL_COPY.tabs[t.route] ?? t.route,
        icon: t.icon,
        active: state.index === index,
        raised: t.route === 'sos',
        onPress: () => navigateToTab(route.key),
      },
    ];
  });
  return <TabBar items={items} />;
}

/** Header options from the theme, used by the tab navigator and by the stack screens. */
export function tabScreenOptions(theme: Theme) {
  const c = theme.colors;
  return {
    headerStyle: { backgroundColor: c.surface },
    headerTintColor: c.ink,
    headerTitleStyle: { color: c.ink },
    headerShadowVisible: false,
  } as const;
}

export function sceneStyleFor(theme: Theme) {
  return { backgroundColor: theme.colors.bg };
}
