import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { useTheme } from './theme';
import { Touchable } from './Touchable';

/**
 * A text field with a label that stays visible (a placeholder never replaces it), optional helper
 * text and an error line with an icon. `secure` adds a show/hide control: pass `showLabel` and
 * `hideLabel` with it. At least 56 dp tall.
 */
export function TextField(
  props: Omit<TextInputProps, 'style' | 'secureTextEntry'> & {
    label: string;
    helper?: string;
    error?: string;
    secure?: boolean;
    showLabel?: string;
    hideLabel?: string;
  },
) {
  const { label, helper, error, secure, showLabel, hideLabel, ...input } = props;
  const theme = useTheme();
  const c = theme.colors;
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  const hidden = !!secure && !shown;
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text variant="bodyStrong">{label}</Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 56,
          backgroundColor: c.surface,
          borderRadius: theme.radii.md,
          borderWidth: focused ? 3 : 1,
          borderColor: error ? c.danger.fg : focused ? c.focus : c.border,
          paddingStart: theme.spacing.md,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          {...input}
          secureTextEntry={hidden}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={{ flex: 1, minHeight: 54, color: c.ink, fontSize: theme.type.body.fontSize }}
        />
        {secure && showLabel && hideLabel ? (
          <Touchable
            label={shown ? hideLabel : showLabel}
            onPress={() => setShown((s) => !s)}
            style={{ paddingHorizontal: theme.spacing.md }}
          >
            <Icon name={shown ? 'eye' : 'eye-off'} size={22} color={c.muted} />
          </Touchable>
        ) : null}
      </View>
      {helper ? (
        <Text variant="small" tone="muted">
          {helper}
        </Text>
      ) : null}
      {error ? (
        <View
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}
        >
          <Icon name="alert-triangle" size={16} color={c.danger.fg} />
          <Text variant="small" tone="danger" style={{ flexShrink: 1 }}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
