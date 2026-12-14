import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Lines } from './Lines';
import { StatusChip } from './StatusChip';
import { Text } from './Text';
import { useTheme } from './theme';
import { toneLook } from './tone';

export type AlertKind = 'sos' | 'pickup' | 'ok' | 'place';
/** `open` is not finished. `seen` (a parent marked it) and `old` are finished. */
export type AlertState = 'open' | 'seen' | 'old';

const ICON: Record<AlertKind, IconName> = {
  sos: 'alert-octagon',
  pickup: 'car',
  ok: 'smile',
  place: 'map-pin',
};

/**
 * A parent alert. An open SOS is unmistakable by icon, title and a thick edge on the start side,
 * not by a full red border, and it does not look like a permission warning (that is a Banner).
 * Presentation only: title, lines and times come from describeAlert as props. While the alert is
 * `open` every line is visible; only `seen` and `old` alerts may fold lines behind a toggle.
 */
export function AlertCard(props: {
  kind: AlertKind;
  state: AlertState;
  title: string;
  lines: readonly string[];
  absoluteTime: string;
  relativeTime: string;
  /** Visible word for the state, for example the chip text. Optional: the title already says it. */
  stateLabel?: string;
  showDetailsLabel: string;
  hideDetailsLabel: string;
  /**
   * How many lines stay visible when the alert is not open (default 1). An SOS or pick-up passes
   * its whole list: the position and the "call" line are what a parent still needs after it
   * was seen.
   */
  keepLines?: number;
  /** The one action (for example the acknowledge button), already built by the screen. */
  action?: ReactNode;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const urgent = props.kind === 'sos' && props.state === 'open';
  const warn = props.kind === 'pickup' && props.state === 'open';
  const look = toneLook(c, urgent ? 'urgent' : warn ? 'warn' : 'default');
  return (
    <View
      accessibilityRole="summary"
      style={{
        backgroundColor: look.bg,
        borderColor: look.border,
        borderWidth: 1,
        borderStartWidth: urgent ? 8 : 1,
        borderStartColor: urgent ? c.sos : look.border,
        borderRadius: theme.radii.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: theme.radii.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: urgent ? c.sos : c.primarySoft,
          }}
        >
          <Icon name={ICON[props.kind]} size={24} color={urgent ? c.onSos : c.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={{ color: look.fg }}>
            {props.title}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.md }}>
            <Text variant="caption" tone="muted">
              {props.absoluteTime}
            </Text>
            <Text variant="caption" tone="muted">
              {props.relativeTime}
            </Text>
          </View>
        </View>
      </View>
      {props.stateLabel ? (
        <StatusChip
          tone={props.state === 'open' ? (urgent ? 'urgent' : 'warn') : 'ok'}
          icon={props.state === 'open' ? 'clock' : 'check-circle'}
          label={props.stateLabel}
        />
      ) : null}
      <Lines
        lines={props.lines}
        collapsible={props.state !== 'open'}
        keep={props.keepLines}
        showLabel={props.showDetailsLabel}
        hideLabel={props.hideDetailsLabel}
      />
      {props.action}
    </View>
  );
}
