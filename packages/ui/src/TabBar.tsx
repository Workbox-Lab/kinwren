import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

export interface TabBarItem {
  key: string;
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
  /** Screen-reader name. Defaults to `label`. Use it to add "an SOS is open" to the Alerts tab. */
  accessibilityLabel?: string;
  /** A dot on the icon. The caller decides when; the app only sets it while an SOS is open. */
  dot?: boolean;
  /** The one raised item (the child SOS tab). Navigation only: pressing it sends nothing. */
  raised?: boolean;
}

/**
 * Bottom tab bar: icon above a label that wraps instead of truncating, 56 dp tall (72 for the
 * child). Labels are fixed-size chrome so they stop growing at CHROME_FONT_CAP, the bar itself
 * grows with the text. Presentation only: the app maps its router state to `items`.
 * Colour is never the only signal: the active tab has a filled pill and a heavier label, a dot has
 * a spoken label through `accessibilityLabel`. The dot's ring is `onSos`, so it stands out from the
 * active pill as well as from the bar (the pill is too close to the SOS red in dark mode).
 */
export function TabBar(props: { items: readonly TabBarItem[] }) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const height = theme.personality === 'child' ? 72 : 56;
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.border,
        paddingBottom: insets.bottom,
        paddingStart: insets.left,
        paddingEnd: insets.right,
      }}
    >
      {props.items.map((item) => (
        <Touchable
          key={item.key}
          label={item.accessibilityLabel ?? item.label}
          accessibilityRole="tab"
          accessibilityState={{ selected: item.active }}
          onPress={item.onPress}
          minSize={height}
          style={{ flex: 1, alignItems: 'center', paddingVertical: theme.spacing.xs }}
        >
          <View style={{ alignItems: 'center', gap: 2 }}>
            <View
              style={{
                minWidth: item.raised ? 48 : 56,
                height: item.raised ? 48 : 32,
                borderRadius: item.raised ? 24 : theme.radii.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: item.raised ? c.sos : item.active ? c.primarySoft : 'transparent',
              }}
            >
              <Icon
                name={item.icon}
                size={24}
                color={item.raised ? c.onSos : item.active ? c.primary : c.muted}
              />
              {item.dot ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    end: item.raised ? 0 : 10,
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: c.sos,
                    borderWidth: 2,
                    borderColor: c.onSos,
                  }}
                />
              ) : null}
            </View>
            <Text
              variant="caption"
              chrome
              style={{
                color: item.active ? c.primary : c.muted,
                fontWeight: item.active ? '700' : '500',
                textAlign: 'center',
              }}
            >
              {item.label}
            </Text>
          </View>
        </Touchable>
      ))}
    </View>
  );
}
