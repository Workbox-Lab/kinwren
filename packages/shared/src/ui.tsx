import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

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

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, backgroundColor: colors.bg, gap: 12 },
  box: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, color: colors.muted, lineHeight: 21 },
});
