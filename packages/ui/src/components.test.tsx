import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeAlert, type AlertWithId } from '../../shared/src/alertsModel';
import { describeSignal, type SignalViewInput } from '../../shared/src/signalFlow';
import { SIGNAL } from '../../shared/src/schema';
import { SIGNAL_COPY } from '../../shared/src/signalCopy';
import {
  AlertCard,
  Banner,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  HoldRing,
  ICON_ELEMENTS,
  Icon,
  ListRow,
  Screen,
  SignalCard,
  StateView,
  Text,
  TextField,
  ThemeProvider,
  Touchable,
  holdProgress,
  isTerminalStage,
  touchableStyle,
  type IconName,
} from './index';
import { GALLERY_COPY as G } from './galleryCopy';

afterEach(cleanup);

const frame = { x: 0, y: 0, width: 360, height: 640 };
function ui(
  node: ReactElement,
  personality: 'parent' | 'child' = 'parent',
  scheme: 'light' | 'dark' = 'light',
) {
  return render(
    <SafeAreaProvider initialMetrics={{ frame, insets: { top: 24, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider personality={personality} scheme={scheme}>
        {node}
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

const px = (el: HTMLElement, prop: 'minHeight' | 'minWidth') => {
  // react-native-web writes style props inline; jsdom reports min-height and min-width separately
  // or folded into min-size.
  const raw =
    el.style.getPropertyValue(prop === 'minHeight' ? 'min-height' : 'min-width') ||
    el.style.getPropertyValue('min-size');
  return parseFloat(raw);
};

describe('48 dp rule (asserted on style props; layout is not measured here and nothing ran on a phone)', () => {
  it('touchableStyle never goes below 48, whatever is asked', () => {
    for (const asked of [0, 10, 47.9, 48]) {
      const s = touchableStyle(asked);
      expect(s.minHeight).toBe(48);
      expect(s.minWidth).toBe(48);
    }
    expect(touchableStyle(64).minHeight).toBe(64);
  });

  it('a Touchable asked for 10 dp is still 48 dp in its style', () => {
    ui(
      <Touchable label="Tiny" minSize={10} onPress={() => {}}>
        <Text>x</Text>
      </Touchable>,
    );
    const el = screen.getByRole('button', { name: 'Tiny' });
    expect(px(el, 'minHeight')).toBeGreaterThanOrEqual(48);
    expect(px(el, 'minWidth')).toBeGreaterThanOrEqual(48);
  });

  it('every button, radio and link in every interactive component has a 48 dp minimum', () => {
    ui(
      <Screen title={G.screenTitle}>
        <Button label={G.primary} onPress={() => {}} />
        <Button label={G.quiet} variant="quiet" onPress={() => {}} />
        <Button label={G.secondary} variant="secondary" size="lg" onPress={() => {}} />
        <Banner
          tone="warn"
          title={G.bannerWarnTitle}
          detail={G.bannerWarnDetail}
          action={{ label: G.bannerWarnAction, onPress: () => {} }}
          onClose={() => {}}
          closeLabel={G.close}
        />
        <ChipGroup
          options={[
            { value: 'a', label: G.placeKind },
            { value: 'b', label: G.placeKind2 },
          ]}
          value="a"
          onChange={() => {}}
        />
        <TextField
          label={G.passwordLabel}
          secure
          showLabel={G.showPassword}
          hideLabel={G.hidePassword}
        />
        <ListRow title={G.rowTitle} subtitle={G.rowSubtitle} onPress={() => {}} />
        <StateView kind="error" message={G.error} retry={{ label: G.retry, onPress: () => {} }} />
      </Screen>,
    );
    const targets = [...screen.getAllByRole('button'), ...screen.getAllByRole('radio')];
    expect(targets.length).toBeGreaterThanOrEqual(10);
    for (const el of targets) {
      const name = el.getAttribute('aria-label');
      expect(px(el, 'minHeight'), `${name} min height`).toBeGreaterThanOrEqual(48);
      expect(px(el, 'minWidth'), `${name} min width`).toBeGreaterThanOrEqual(48);
    }
  });

  it('the child personality asks for larger buttons (56 and 64)', () => {
    ui(
      <>
        <Button label="md" onPress={() => {}} />
        <Button label="lg" size="lg" onPress={() => {}} />
      </>,
      'child',
    );
    expect(px(screen.getByRole('button', { name: 'md' }), 'minHeight')).toBe(56);
    expect(px(screen.getByRole('button', { name: 'lg' }), 'minHeight')).toBe(64);
  });
});

describe('qualifier lines stay visible until a press or alert is finished (review M5)', () => {
  const T = 1_800_000_000_000;
  const press = { id: 'sos-0000000000000000', familyId: 'f', at: T };
  const base: Omit<SignalViewInput, 'server' | 'queued' | 'sending'> = {
    kind: 'sos',
    press,
    safeQueued: false,
    now: T + 60_000,
  };
  const server = (status: 'accepted' | 'acknowledged', pushAttempted: boolean) => ({
    status,
    pushAttempted,
    receivedAt: T,
    ackAt: status === 'acknowledged' ? T + 1000 : null,
    safeAt: null,
  });
  const queued = {
    id: press.id,
    kind: 'sos' as const,
    familyId: 'f',
    uid: 'u',
    pressedAt: T,
    notBefore: T,
    attempts: 2,
    nextAttemptAt: T,
  };

  const card = (input: SignalViewInput) => {
    const view = describeSignal(input);
    ui(
      <SignalCard
        stage={view.stage}
        tone={view.tone}
        headline={view.headline}
        lines={view.lines}
        absoluteTime="14:02:11"
        relativeTime="1 min ago"
        showDetailsLabel={G.detailsShow}
        hideDetailsLabel={G.detailsHide}
      />,
      'child',
    );
    return view;
  };

  it.each([
    ['on_phone', { ...base, server: null, queued, sending: false }],
    ['sending', { ...base, server: null, queued, sending: true }],
    ['pushed', { ...base, server: server('accepted', true), queued: null, sending: false }],
    [
      'stored_no_push',
      { ...base, server: server('accepted', false), queued: null, sending: false },
    ],
    [
      'not_acknowledged',
      {
        ...base,
        now: T + SIGNAL.unacknowledgedAfterMs + 1000,
        server: server('accepted', true),
        queued: null,
        sending: false,
      },
    ],
  ] as const)('stage %s shows every line with no tap', (stage, input) => {
    const view = card(input as SignalViewInput);
    expect(view.stage).toBe(stage);
    expect(isTerminalStage(view.stage)).toBe(false);
    expect(view.lines.length).toBeGreaterThan(1);
    for (const line of view.lines) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: G.detailsShow })).toBeNull();
  });

  it('the "push was sent ... does not mean a parent has seen it" qualifier is on screen without interaction', () => {
    card({ ...base, server: server('accepted', true), queued: null, sending: false });
    expect(screen.getByText(/does not mean a parent has seen it/)).toBeTruthy();
  });

  it('a finished press may fold lines behind a toggle, and the toggle shows them again', () => {
    const view = card({
      ...base,
      server: server('acknowledged', true),
      queued: null,
      sending: false,
    });
    expect(isTerminalStage(view.stage)).toBe(true);
    expect(view.lines.length).toBeGreaterThan(1);
    expect(screen.queryByText(view.lines[1]!)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: G.detailsShow }));
    expect(screen.getByText(view.lines[1]!)).toBeTruthy();
  });

  it.each(['expired', 'refused', 'invalid', 'dropped', 'limited'] as const)(
    'a not_sent SOS (%s) shows "call a parent or your local emergency number now" with no tap',
    (outcome) => {
      const view = card({
        ...base,
        press: { ...press, outcome },
        server: null,
        queued: null,
        sending: false,
      });
      expect(view.stage).toBe('not_sent');
      expect(view.lines).toContain(SIGNAL_COPY.callNow);
      expect(isTerminalStage(view.stage)).toBe(false);
      expect(screen.getByText(SIGNAL_COPY.callNow)).toBeTruthy();
      expect(screen.queryByRole('button', { name: G.detailsShow })).toBeNull();
    },
  );

  it('shows the exact time and the time since, both', () => {
    card({ ...base, server: server('accepted', true), queued: null, sending: false });
    expect(screen.getByText('14:02:11')).toBeTruthy();
    expect(screen.getByText('1 min ago')).toBeTruthy();
  });

  it('an unknown stage counts as not finished', () => {
    expect(isTerminalStage('something_new')).toBe(false);
  });

  const alert = (status: 'accepted' | 'acknowledged'): AlertWithId => ({
    id: 'a',
    type: 'sos',
    childUid: 'k',
    childName: 'Mia',
    signalId: 's',
    at: T,
    createdAt: T,
    status,
    ackAt: null,
    safeAt: null,
    locationState: 'fix',
    sharing: 'off',
    fix: { lat: 1, lng: 2, accuracy: 10, ts: T, ageAtPressMs: 90_000 },
  });
  const alertCard = (a: AlertWithId, state: 'open' | 'seen' | 'old') => {
    const v = describeAlert(a, T + 60_000);
    ui(
      <AlertCard
        kind="sos"
        state={state}
        title={v.title}
        lines={v.lines}
        absoluteTime="14:02:11"
        relativeTime="1 min ago"
        showDetailsLabel={G.detailsShow}
        hideDetailsLabel={G.detailsHide}
      />,
    );
    return v;
  };

  it('an open SOS alert shows every line and both times', () => {
    const v = alertCard(alert('accepted'), 'open');
    expect(v.lines.length).toBeGreaterThan(2);
    for (const line of v.lines) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: G.detailsShow })).toBeNull();
    expect(screen.getByText('14:02:11')).toBeTruthy();
    expect(screen.getByText('1 min ago')).toBeTruthy();
  });

  it('a seen SOS with keepLines keeps every line and offers no toggle (position and "call" stay)', () => {
    const v = describeAlert(alert('acknowledged'), T + 60_000);
    ui(
      <AlertCard
        kind="sos"
        state="seen"
        title={v.title}
        lines={v.lines}
        keepLines={v.lines.length}
        absoluteTime="14:02:11"
        relativeTime="1 min ago"
        showDetailsLabel={G.detailsShow}
        hideDetailsLabel={G.detailsHide}
      />,
    );
    for (const line of v.lines) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: G.detailsShow })).toBeNull();
  });

  it('a seen alert folds its later lines behind a toggle', () => {
    const v = alertCard(alert('acknowledged'), 'seen');
    expect(screen.getByText(v.lines[0]!)).toBeTruthy();
    expect(screen.queryByText(v.lines[v.lines.length - 1]!)).toBeNull();
    expect(within(document.body).getByRole('button', { name: G.detailsShow })).toBeTruthy();
  });
});

describe('HoldRing is presentation only (review S5)', () => {
  it('derives progress from props and clamps it', () => {
    expect(holdProgress(0, SIGNAL.holdMs)).toBe(0);
    expect(holdProgress(1000, SIGNAL.holdMs)).toBe(0.5);
    expect(holdProgress(5000, SIGNAL.holdMs)).toBe(1);
    expect(holdProgress(-5, SIGNAL.holdMs)).toBe(0);
    expect(holdProgress(10, 0)).toBe(0);
  });

  it('draws the arc from the props and keeps no clock of its own', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = ui(
        <HoldRing heldMs={500} holdMs={SIGNAL.holdMs}>
          <Text>{G.sosWord}</Text>
        </HoldRing>,
      );
      const svg = () => container.querySelector('svg')!;
      expect(svg().getAttribute('data-progress')).toBe('0.25');
      // The arc itself: the second circle is dashed over its full length and offset by what is left.
      const circumference = 2 * Math.PI * ((224 - 8) / 2);
      const offset = () =>
        parseFloat(svg().querySelectorAll('circle')[1]!.getAttribute('stroke-dashoffset')!);
      expect(offset()).toBeCloseTo(circumference * 0.75, 3);
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(svg().getAttribute('data-progress')).toBe('0.25');
      rerender(
        <SafeAreaProvider
          initialMetrics={{ frame, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
        >
          <ThemeProvider personality="child" scheme="light">
            <HoldRing heldMs={2000} holdMs={SIGNAL.holdMs}>
              <Text>{G.sosWord}</Text>
            </HoldRing>
          </ThemeProvider>
        </SafeAreaProvider>,
      );
      expect(svg().getAttribute('data-progress')).toBe('1');
      expect(offset()).toBeCloseTo(0, 3);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is hidden from screen readers and shows its children', () => {
    const { container } = ui(
      <HoldRing heldMs={0} holdMs={2000}>
        <Text>{G.sosWord}</Text>
      </HoldRing>,
      'child',
    );
    expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText(G.sosWord)).toBeTruthy();
  });
});

describe('icons', () => {
  const names = Object.keys(ICON_ELEMENTS) as IconName[];
  it('vendors the 32 icons the design lists, under their local names', () => {
    expect(names).toHaveLength(32);
    for (const n of ['alert-octagon', 'alert-triangle', 'check-circle', 'home', 'trash'])
      expect(names).toContain(n);
  });
  it('every icon draws at least one element and is hidden from TalkBack', () => {
    for (const name of names) {
      const { container } = ui(<Icon name={name} color="#000000" />);
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('aria-hidden'), name).toBe('true');
      expect(svg.querySelectorAll('path,circle,rect,line,polyline').length, name).toBeGreaterThan(
        0,
      );
      cleanup();
    }
  });
});

describe('font scaling (review M10)', () => {
  it('caps only chrome: body text has no cap, a chip label stops at 1.3', async () => {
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
      <Provider initialMetrics={{ frame, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <lib.ThemeProvider personality="parent" scheme="light">
          <lib.Text>body words</lib.Text>
          <lib.StatusChip icon="check" label="chip words" />
        </lib.ThemeProvider>
      </Provider>,
    );
    vi.doUnmock('react-native');
    expect(seen['body words']).toBeUndefined();
    expect(seen['chip words']).toBe(1.3);
  });
});

describe('other components render their words from props', () => {
  it('Card, EmptyState, StateView, TextField and ChipGroup', () => {
    ui(
      <>
        <Card tone="info" icon="info" title={G.cardTitle}>
          <Text>{G.cardBody}</Text>
        </Card>
        <EmptyState icon="clock" title={G.emptyTitle} body={G.emptyBody} />
        <StateView kind="loading" message={G.loading} />
        <TextField label={G.fieldLabel} helper={G.fieldHelper} error={G.fieldError} />
        <ChipGroup options={[{ value: 'h', label: G.placeKind }]} value="h" onChange={() => {}} />
      </>,
    );
    for (const s of [
      G.cardTitle,
      G.cardBody,
      G.emptyTitle,
      G.emptyBody,
      G.fieldLabel,
      G.fieldHelper,
      G.fieldError,
      G.placeKind,
    ]) {
      expect(screen.getAllByText(s).length, s).toBeGreaterThan(0);
    }
    expect(screen.getByRole('radio', { name: G.placeKind }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('the password control shows a different icon for hidden and shown', () => {
    ui(
      <TextField
        label={G.passwordLabel}
        secure
        showLabel={G.showPassword}
        hideLabel={G.hidePassword}
      />,
    );
    const icon = () => screen.getByRole('button').querySelector('svg')!.getAttribute('data-icon');
    expect(icon()).toBe('eye-off');
    fireEvent.click(screen.getByRole('button', { name: G.showPassword }));
    expect(icon()).toBe('eye');
  });

  it('a busy Button keeps its label and reports busy', () => {
    ui(<Button label={G.busy} busy onPress={() => {}} />);
    const b = screen.getByRole('button', { name: G.busy });
    expect(b.getAttribute('aria-busy')).toBe('true');
  });
});
