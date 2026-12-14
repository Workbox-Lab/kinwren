import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Lines, isTerminalStage } from './Lines';
import { Text } from './Text';
import { useTheme } from './theme';
import { toneLook, type Tone } from './tone';

const TONE: Record<'urgent' | 'normal' | 'quiet', Tone> = {
  urgent: 'urgent',
  normal: 'default',
  quiet: 'default',
};
const iconForStage = (stage: string): IconName =>
  stage === 'not_sent' ? 'alert-triangle' : stage === 'acknowledged' ? 'check-circle' : 'hourglass';

/**
 * What the child sees about one press. Presentation only: the words come from describeSignal and
 * SIGNAL_COPY and arrive as props. While `stage` is not finished (see isTerminalStage) every line
 * is visible without a tap, so "a push was sent" is never shown without "it does not mean a parent
 * has seen it". Both the exact time and the time since are shown: a relative time goes stale while
 * the screen stays open, and a parent may ask "when exactly".
 */
export function SignalCard(props: {
  stage: string;
  tone: 'urgent' | 'normal' | 'quiet';
  headline: string;
  lines: readonly string[];
  absoluteTime: string;
  relativeTime: string;
  showDetailsLabel: string;
  hideDetailsLabel: string;
  /** The one button that fits this stage (cancel or "I'm safe"), already built by the screen. */
  action?: ReactNode;
}) {
  const theme = useTheme();
  const look = toneLook(theme.colors, TONE[props.tone]);
  return (
    <View
      accessibilityRole="summary"
      style={{
        backgroundColor: look.bg,
        borderColor: look.border,
        borderWidth: 1,
        borderRadius: theme.radii.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <Icon name={iconForStage(props.stage)} size={22} color={look.fg} />
        <Text variant="bodyStrong" style={{ flexShrink: 1, color: look.fg }}>
          {props.headline}
        </Text>
      </View>
      <Lines
        lines={props.lines}
        collapsible={isTerminalStage(props.stage)}
        showLabel={props.showDetailsLabel}
        hideLabel={props.hideDetailsLabel}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.md }}>
        <Text variant="caption" tone="muted">
          {props.absoluteTime}
        </Text>
        <Text variant="caption" tone="muted">
          {props.relativeTime}
        </Text>
      </View>
      {props.action}
    </View>
  );
}
