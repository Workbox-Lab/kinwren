import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BANNER_AUTO_DISMISS_MS,
  Banner,
  CHILD_EXTRA_ROUTES,
  CHILD_TABS,
  PARENT_EXTRA_ROUTES,
  PARENT_TABS,
  TabBar,
  ThemeProvider,
  alertsDot,
  paletteFor,
  bannerAutoDismissMs,
  type TabBarItem,
} from './index';

afterEach(cleanup);

const frame = { x: 0, y: 0, width: 360, height: 640 };
const insets = { top: 24, left: 0, right: 0, bottom: 16 };
function ui(node: ReactElement, personality: 'parent' | 'child' = 'parent') {
  return render(
    <SafeAreaProvider initialMetrics={{ frame, insets }}>
      <ThemeProvider personality={personality} scheme="light">
        {node}
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}
const num = (el: HTMLElement, prop: string) => parseFloat(el.style.getPropertyValue(prop));

const item = (key: string, extra: Partial<TabBarItem> = {}): TabBarItem => ({
  key,
  label: `label ${key}`,
  icon: 'home',
  active: false,
  onPress: () => {},
  ...extra,
});

describe('route structure', () => {
  it('has four tabs per app, in the agreed order', () => {
    expect(CHILD_TABS.map((t) => t.route)).toEqual(['home', 'check-in', 'sos', 'about']);
    expect(PARENT_TABS.map((t) => t.route)).toEqual(['map', 'alerts', 'places', 'family']);
  });
  it('keeps every old route name as a route (nothing is dropped)', () => {
    const child = [...CHILD_TABS, ...CHILD_EXTRA_ROUTES].map((r) => r.route);
    for (const old of ['home', 'location', 'sos', 'check-in', 'screen-time', 'chat']) {
      expect(child).toContain(old);
    }
    const parent = [...PARENT_TABS, ...PARENT_EXTRA_ROUTES].map((r) => r.route);
    for (const old of ['map', 'places', 'alerts', 'controls', 'activity', 'family']) {
      expect(parent).toContain(old);
    }
  });
});

describe('Alerts dot (only while an SOS is open)', () => {
  it('lights for one or more open SOS and for nothing else', () => {
    expect(alertsDot(0)).toBe(false);
    expect(alertsDot(1)).toBe(true);
    expect(alertsDot(3)).toBe(true);
  });
  it('shows the dot in the bar only when asked, with a spoken label', () => {
    ui(
      <TabBar
        items={[item('a', { dot: true, accessibilityLabel: 'Alerts. An SOS is open.' }), item('b')]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Alerts. An SOS is open.' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'label b' })).toBeTruthy();
    // The dot is the only 12 dp round view in the bar.
    const dots = [...document.querySelectorAll<HTMLElement>('div')].filter(
      (d) =>
        d.style.getPropertyValue('width') === '12px' &&
        d.style.getPropertyValue('height') === '12px',
    );
    expect(dots).toHaveLength(1);
  });
});

describe('Alerts dot ring (dark mode contrast on the active pill)', () => {
  it.each(['light', 'dark'] as const)('the dot ring is the SOS label colour in %s', (scheme) => {
    cleanup();
    const { container } = render(
      <SafeAreaProvider initialMetrics={{ frame, insets }}>
        <ThemeProvider personality="parent" scheme={scheme}>
          <TabBar items={[item('a', { active: true, dot: true })]} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    const dot = [...container.querySelectorAll<HTMLElement>('div')].find(
      (d) => d.style.getPropertyValue('width') === '12px',
    )!;
    const onSos = paletteFor(scheme, 'parent').onSos; // #FFFFFF in both
    expect(onSos).toBe('#FFFFFF');
    expect(dot.style.getPropertyValue('border-color')).toBe('rgb(255, 255, 255)');
  });
});

describe('Banner announcements', () => {
  it('announce puts it in a polite live region; without it a warning is silent; urgent is an alert', () => {
    const live = (props: { tone: 'warn' | 'urgent'; announce?: boolean }) => {
      cleanup();
      const { container } = ui(<Banner tone={props.tone} title="t" announce={props.announce} />);
      const el = container.querySelector('[role="alert"], [role="summary"], [aria-live]');
      return {
        live: el?.getAttribute('aria-live') ?? null,
        role: el?.getAttribute('role') ?? null,
      };
    };
    expect(live({ tone: 'warn', announce: true }).live).toBe('polite');
    expect(live({ tone: 'warn' }).live).toBeNull();
    expect(live({ tone: 'urgent' }).role).toBe('alert');
  });
});

describe('banner auto-dismiss', () => {
  it('an urgent banner never goes by itself, others go after 10 seconds', () => {
    expect(bannerAutoDismissMs(true)).toBeNull();
    expect(bannerAutoDismissMs(false)).toBe(BANNER_AUTO_DISMISS_MS);
    expect(BANNER_AUTO_DISMISS_MS).toBe(10_000);
  });
});

describe('TabBar', () => {
  it('every tab is at least 48 dp (style props, not measured), and 72 dp for the child', () => {
    ui(<TabBar items={[item('a', { active: true }), item('b'), item('c', { raised: true })]} />);
    for (const t of screen.getAllByRole('tab')) {
      expect(num(t, 'min-height')).toBeGreaterThanOrEqual(56);
      expect(num(t, 'min-width')).toBeGreaterThanOrEqual(48);
    }
    cleanup();
    ui(<TabBar items={[item('a'), item('b')]} />, 'child');
    for (const t of screen.getAllByRole('tab')) expect(num(t, 'min-height')).toBe(72);
  });

  it('marks the active tab as selected, never by colour alone', () => {
    ui(<TabBar items={[item('a', { active: true }), item('b')]} />);
    expect(screen.getByRole('tab', { name: 'label a' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'label b' }).getAttribute('aria-selected')).toBe(
      'false',
    );
  });

  it('caps label growth only on the tab label (chrome), not on body text', async () => {
    const seen: Record<string, number | undefined> = {};
    vi.resetModules();
    vi.doMock('react-native', async () => {
      const rn = await import('react-native-web');
      const React = await import('react');
      const Text = (p: { maxFontSizeMultiplier?: number; children?: unknown }) => {
        seen[String(p.children)] = p.maxFontSizeMultiplier;
        return React.createElement(rn.Text, p as never);
      };
      return { ...rn, Text };
    });
    const lib = await import('./index');
    const { SafeAreaProvider: Provider } = await import('react-native-safe-area-context');
    render(
      <Provider initialMetrics={{ frame, insets }}>
        <lib.ThemeProvider personality="parent" scheme="light">
          <lib.Text>body words</lib.Text>
          <lib.TabBar items={[item('z')]} />
        </lib.ThemeProvider>
      </Provider>,
    );
    vi.doUnmock('react-native');
    expect(seen['body words']).toBeUndefined();
    expect(seen['label z']).toBe(1.3);
  });
});

describe('theme follows the phone', () => {
  it('uses the phone setting when no scheme is passed', async () => {
    for (const system of ['dark', 'light'] as const) {
      vi.resetModules();
      vi.doMock('react-native', async () => {
        const rn = await import('react-native-web');
        return { ...rn, useColorScheme: () => system };
      });
      const lib = await import('./index');
      const seen: string[] = [];
      const Probe = () => {
        seen.push(lib.useTheme().scheme);
        return null;
      };
      render(
        <lib.ThemeProvider personality="parent">
          <Probe />
        </lib.ThemeProvider>,
      );
      vi.doUnmock('react-native');
      expect(seen.at(-1)).toBe(system);
      cleanup();
    }
  });
});

describe('Screen insets', () => {
  it('adds the safe-area top and bottom by default and can drop them under a header and tab bar', async () => {
    vi.resetModules();
    vi.doMock('react-native-safe-area-context', async () => {
      const real = await import('react-native-safe-area-context');
      return { ...real, useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) };
    });
    const lib = await import('./index');
    const pad = (top: boolean, bottom: boolean) => {
      cleanup();
      const { container } = render(
        <lib.ThemeProvider personality="parent" scheme="light">
          <lib.Screen scroll={false} topInset={top} bottomInset={bottom}>
            <lib.Text>x</lib.Text>
          </lib.Screen>
        </lib.ThemeProvider>,
      );
      const el = [...container.querySelectorAll<HTMLElement>('div')].find(
        (d) => d.style.getPropertyValue('max-width') === '560px',
      )!;
      return [num(el, 'padding-top'), num(el, 'padding-bottom')];
    };
    expect(pad(true, true)).toEqual([24 + 16, 16 + 24]);
    expect(pad(false, false)).toEqual([16, 24]);
    vi.doUnmock('react-native-safe-area-context');
  });
});
