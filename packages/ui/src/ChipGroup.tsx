import { View } from 'react-native';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/elements';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

export interface ChipOption<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
}

/** Pick one of a few options. 48 dp tall chips; the chosen one is exposed to TalkBack as selected. */
export function ChipGroup<V extends string>(props: {
  options: readonly ChipOption<V>[];
  value: V | null;
  onChange: (v: V) => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}
    >
      {props.options.map((o) => {
        const selected = o.value === props.value;
        return (
          <Touchable
            key={o.value}
            label={o.label}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => props.onChange(o.value)}
            style={{
              paddingHorizontal: theme.spacing.lg,
              borderRadius: theme.radii.pill,
              borderWidth: 2,
              borderColor: selected ? c.primary : c.border,
              backgroundColor: selected ? c.primarySoft : c.surface,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {selected ? (
                <Icon name="check" size={18} color={c.primary} />
              ) : o.icon ? (
                <Icon name={o.icon} size={18} color={c.muted} />
              ) : null}
              <Text variant="bodyStrong" tone={selected ? 'primary' : 'default'}>
                {o.label}
              </Text>
            </View>
          </Touchable>
        );
      })}
    </View>
  );
}
