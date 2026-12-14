import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProgressBar, SosCircle, StatusChip, Text, ThemeProvider, Tile, shareLeft } from './index';

afterEach(cleanup);

const frame = { x: 0, y: 0, width: 360, height: 640 };
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const ui = (node: ReactElement, personality: 'parent' | 'child' = 'child') =>
  render(
    <SafeAreaProvider initialMetrics={{ frame, insets }}>
      <ThemeProvider personality={personality} scheme="light">
        {node}
      </ThemeProvider>
    </SafeAreaProvider>,
  );
const num = (el: HTMLElement, prop: string) => parseFloat(el.style.getPropertyValue(prop));

describe('Tile', () => {
  it('is at least 96 dp tall (style props) and keeps its label when busy', () => {
    ui(
      <>
        <Tile label="first" icon="smile" onPress={() => {}} />
        <Tile label="second" icon="car" variant="soft" busy onPress={() => {}} />
      </>,
    );
    for (const name of ['first', 'second']) {
      expect(num(screen.getByRole('button', { name }), 'min-height')).toBeGreaterThanOrEqual(96);
    }
    expect(screen.getByRole('button', { name: 'second' }).getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('second')).toBeTruthy();
  });
  it('does not call onPress while busy', () => {
    const onPress = vi.fn();
    ui(<Tile label="busy" icon="smile" busy onPress={onPress} />);
    screen.getByRole('button', { name: 'busy' }).click();
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('ProgressBar', () => {
  it('shrinks with what is left and clamps', () => {
    expect(shareLeft(5000, 5000)).toBe(1);
    expect(shareLeft(2500, 5000)).toBe(0.5);
    expect(shareLeft(-10, 5000)).toBe(0);
    expect(shareLeft(9000, 5000)).toBe(1);
    expect(shareLeft(1, 0)).toBe(0);
  });
  it('draws the fraction it is given and is hidden from screen readers', () => {
    const { container } = ui(<ProgressBar fraction={0.4} />);
    const fill = [...container.querySelectorAll<HTMLElement>('div')].find(
      (d) => d.style.getPropertyValue('width') === '40%',
    );
    expect(fill).toBeTruthy();
    expect(container.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });
});

describe('SosCircle', () => {
  it('shows the word, takes the hold from props and is not a button itself', () => {
    const { container } = ui(<SosCircle word="WORD" heldMs={1000} holdMs={2000} />);
    expect(screen.getByText('WORD')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('svg[data-progress="0.5"]')).toBeTruthy();
  });
  it('caps only the word (chrome), at 1.3', async () => {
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
        <lib.ThemeProvider personality="child" scheme="light">
          <lib.Text>body words</lib.Text>
          <lib.SosCircle word="the word" heldMs={0} holdMs={2000} />
        </lib.ThemeProvider>
      </Provider>,
    );
    vi.doUnmock('react-native');
    expect(seen['body words']).toBeUndefined();
    expect(seen['the word']).toBe(1.3);
  });
  it('is quiet: no animation, no timer', () => {
    vi.useFakeTimers();
    try {
      ui(<SosCircle word="x" heldMs={0} holdMs={2000} />);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('child body text', () => {
  it('Text with no chrome flag has no cap, so it grows with the phone setting', () => {
    ui(<Text>plain</Text>);
    expect(screen.getByText('plain')).toBeTruthy();
  });
});

describe('StatusChip with a long label', () => {
  it('wraps inside the screen instead of running off it', () => {
    const { container } = ui(
      <StatusChip
        tone="warn"
        icon="clock"
        label="A very long status that has to wrap on a narrow phone"
      />,
    );
    const chip = [...container.querySelectorAll<HTMLElement>('div')].find(
      (d) => d.style.getPropertyValue('max-width') === '100%',
    );
    expect(chip).toBeTruthy();
    const label = screen.getByText(/A very long status/);
    expect(label.style.getPropertyValue('flex-shrink')).toBe('1');
  });
});
