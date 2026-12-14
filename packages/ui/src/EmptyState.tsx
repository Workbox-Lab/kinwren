import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { DECORATION } from './tokens';

/**
 * "Nothing here yet" or "not built yet": a spot illustration (an icon on a soft circle with two
 * small `sun` dots, decoration only), a title, one sentence and an optional action. Not for intros,
 * loading or errors (those are Card and StateView). Shows no sample data.
 */
export function EmptyState(props: {
  icon: IconName;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="summary"
      style={{ alignItems: 'center', gap: theme.spacing.md, padding: theme.spacing.xl }}
    >
      <View style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }}>
        <Svg
          width={112}
          height={112}
          viewBox="0 0 112 112"
          style={{ position: 'absolute' }}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          aria-hidden
        >
          <Circle cx={56} cy={56} r={48} fill={theme.colors.primarySoft} />
          <Circle cx={94} cy={26} r={7} fill={DECORATION.sun} />
          <Circle cx={18} cy={86} r={4} fill={DECORATION.sun} />
        </Svg>
        {/* A View, not the bare svg: a positioned sibling paints over an unpositioned svg on web. */}
        <View>
          <Icon name={props.icon} size={44} color={theme.colors.primary} />
        </View>
      </View>
      <Text variant="h2" header style={{ textAlign: 'center' }}>
        {props.title}
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {props.body}
      </Text>
      {props.children ? <View style={{ alignSelf: 'center' }}>{props.children}</View> : null}
    </View>
  );
}
