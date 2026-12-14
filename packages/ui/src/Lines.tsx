import { useState } from 'react';
import { View } from 'react-native';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

/**
 * Stages that may fold. Only `acknowledged`: the headline already says a parent opened it. A
 * `not_sent` press must never fold: its lines end with "call a parent or your local emergency
 * number now", which the child needs without a tap.
 */
const TERMINAL_STAGES = ['acknowledged'];

/** True only for a stage that is finished. Anything unknown counts as not finished (all lines stay visible). */
export const isTerminalStage = (stage: string): boolean => TERMINAL_STAGES.includes(stage);

/**
 * The detail lines under a headline. The qualifiers ("a push was sent ... it does not mean a parent
 * has seen it", "it sends only while Kinwren can run") sit in these lines, so while a press or
 * alert is NOT finished every line is shown and nothing can be collapsed. Only a finished one may
 * fold everything after the first `keep` lines behind a toggle.
 */
export function Lines(props: {
  lines: readonly string[];
  /** True only when the item is finished. False shows every line, always. */
  collapsible: boolean;
  keep?: number;
  showLabel: string;
  hideLabel: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const keep = props.keep ?? 1;
  const fold = props.collapsible && props.lines.length > keep;
  const shown = fold && !open ? props.lines.slice(0, keep) : props.lines;
  return (
    <View style={{ gap: theme.spacing.xs }}>
      {shown.map((l, i) => (
        <Text key={`${i}:${l}`} variant="small" tone="muted">
          {l}
        </Text>
      ))}
      {fold ? (
        <Touchable
          label={open ? props.hideLabel : props.showLabel}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((o) => !o)}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <Text variant="bodyStrong" tone="primary">
              {open ? props.hideLabel : props.showLabel}
            </Text>
            <Icon
              name={open ? 'chevron-down' : 'chevron-right'}
              size={18}
              color={theme.colors.primary}
            />
          </View>
        </Touchable>
      ) : null}
    </View>
  );
}
