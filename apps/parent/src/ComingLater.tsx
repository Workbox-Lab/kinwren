import { SHELL_COPY } from '@kinwren/shared';
import { Card, Icon, ListRow, ThemeProvider, useTheme } from '@kinwren/ui';
import { useRouter } from 'expo-router';

// Family is still a white legacy page, so this block uses the light theme whatever the phone says.
// Remove the ThemeProvider here when Family is rebuilt on the design system.
function Rows() {
  const router = useRouter();
  const { colors } = useTheme();
  const copy = SHELL_COPY.parentComingLater;
  return (
    <Card title={copy.heading}>
      <ListRow
        title={copy.controlsTitle}
        subtitle={copy.controlsBody}
        leading={<Icon name="gauge" color={colors.muted} />}
        trailing={<Icon name="chevron-right" color={colors.muted} />}
        onPress={() => router.navigate('/controls')}
      />
      <ListRow
        title={copy.activityTitle}
        subtitle={copy.activityBody}
        leading={<Icon name="clock" color={colors.muted} />}
        trailing={<Icon name="chevron-right" color={colors.muted} />}
        onPress={() => router.navigate('/activity')}
      />
    </Card>
  );
}

/** Two rows that open the Controls and Activity screens, which are not built yet. */
export function ComingLater() {
  return (
    <ThemeProvider personality="parent" scheme="light">
      <Rows />
    </ThemeProvider>
  );
}
