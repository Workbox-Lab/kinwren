import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useTheme } from './theme';

/** Content stops growing at this width on tablets, foldables and landscape. */
export const MAX_CONTENT_WIDTH = 560;

/**
 * Screen frame: safe-area padding, optional scrolling, keyboard avoidance and a real heading.
 * Replaces the Screen + ScrollView + KeyboardAvoidingView trio each screen builds by hand.
 * It needs a SafeAreaProvider above it (the apps' root layout has one through expo-router).
 */
export function Screen(props: {
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Turn a safe-area edge off when a header or tab bar above or below already covers it. */
  topInset?: boolean;
  bottomInset?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pad = theme.personality === 'child' ? 20 : 16;
  const content = (
    <View
      style={{
        width: '100%',
        maxWidth: MAX_CONTENT_WIDTH,
        alignSelf: 'center',
        gap: theme.spacing.lg,
        paddingTop: (props.topInset === false ? 0 : insets.top) + theme.spacing.lg,
        paddingBottom: (props.bottomInset === false ? 0 : insets.bottom) + theme.spacing.xl,
        paddingStart: insets.left + pad,
        paddingEnd: insets.right + pad,
      }}
    >
      {props.title ? (
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="h1" header>
            {props.title}
          </Text>
          {props.subtitle ? <Text tone="muted">{props.subtitle}</Text> : null}
        </View>
      ) : null}
      {props.children}
    </View>
  );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {props.scroll === false ? (
        content
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">{content}</ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
