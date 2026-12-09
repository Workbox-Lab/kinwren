import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';

/** Honest empty state used wherever a feature is not built yet. Shows no sample data. */
export function EmptyState(props: { title: string; body: string; children?: ReactNode }) {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.title}>{props.title}</Text>
      <Text style={styles.body}>{props.body}</Text>
      {props.children}
    </View>
  );
}

export function Screen(props: { children: ReactNode }) {
  return <View style={styles.screen}>{props.children}</View>;
}

export const colors = {
  ink: '#1b2430',
  muted: '#5b6675',
  line: '#d9dee5',
  bg: '#ffffff',
  accent: '#1c4d3a',
};

/** One filled primary button or a quiet secondary one. Disabled while `busy`. */
export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
  disabled?: boolean;
}) {
  const kind = props.kind ?? 'primary';
  const off = props.busy || props.disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!off, busy: !!props.busy }}
      disabled={off}
      onPress={props.onPress}
      style={[styles.button, styles[kind], off && styles.off]}
    >
      {props.busy ? (
        <ActivityIndicator color={kind === 'secondary' ? colors.accent : '#ffffff'} />
      ) : (
        <Text style={[styles.buttonText, kind === 'secondary' && styles.secondaryText]}>
          {props.label}
        </Text>
      )}
    </Pressable>
  );
}

/** A labelled text field. The label is also the accessibility label. */
export function TextField(props: TextInputProps & { label: string }) {
  const { label, ...input } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={styles.input}
        {...input}
      />
    </View>
  );
}

/** Red text for a form or action error. */
export function ErrorText(props: { children: string | null }) {
  if (!props.children) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {props.children}
    </Text>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bg },
  danger: { backgroundColor: '#9b1c1c' },
  off: { opacity: 0.5 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  secondaryText: { color: colors.accent },
  field: { gap: 4 },
  label: { fontSize: 14, color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    fontSize: 16,
    color: colors.ink,
  },
  error: { color: '#9b1c1c', fontSize: 14, lineHeight: 20 },
  screen: { flex: 1, padding: 16, backgroundColor: colors.bg, gap: 12 },
  box: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, color: colors.muted, lineHeight: 21 },
});
