import { CHILD_COPY, PAIRING_NOTICE, SHELL_COPY } from '@kinwren/shared';
import { Card, Icon, ListRow, Screen, Text, useTheme } from '@kinwren/ui';
import { useRouter } from 'expo-router';

// New screen on the design system: follows the phone's dark setting. It is where the child reaches
// location sharing (the permission steps stay on the Location route until they get a new home on
// Home), and the two features that are not built yet.
export default function AboutScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const copy = SHELL_COPY.childAbout;
  return (
    <Screen topInset={false} bottomInset={false}>
      <Text tone="muted">{copy.subtitle}</Text>
      <Card title={copy.locationHeading}>
        <ListRow
          title={copy.locationTitle}
          subtitle={copy.locationBody}
          leading={<Icon name="map-pin" color={colors.primary} />}
          trailing={<Icon name="chevron-right" color={colors.muted} />}
          onPress={() => router.navigate('/location')}
        />
      </Card>
      <Card icon="shield" title={CHILD_COPY.about.noticeHeading}>
        {PAIRING_NOTICE.lines.map((line) => (
          <Text key={line} variant="small" tone="muted">
            {line}
          </Text>
        ))}
      </Card>
      <Card title={copy.comingLaterHeading}>
        <ListRow
          title={copy.screenTimeTitle}
          subtitle={copy.screenTimeBody}
          leading={<Icon name="hourglass" color={colors.muted} />}
          trailing={<Icon name="chevron-right" color={colors.muted} />}
          onPress={() => router.navigate('/screen-time')}
        />
        <ListRow
          title={copy.chatTitle}
          subtitle={copy.chatBody}
          leading={<Icon name="message-circle" color={colors.muted} />}
          trailing={<Icon name="chevron-right" color={colors.muted} />}
          onPress={() => router.navigate('/chat')}
        />
      </Card>
    </Screen>
  );
}
