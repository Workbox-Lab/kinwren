import { SHELL_COPY } from '@kinwren/shared';
import { Card, Icon, ListRow, useTheme } from '@kinwren/ui';
import { useRouter } from 'expo-router';

/** Two rows that open the Controls and Activity screens, which are not built yet. */
export function ComingLater() {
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
