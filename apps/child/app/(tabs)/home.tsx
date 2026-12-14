import { CAPABILITIES, CHILD_COPY, describeCapability, type Capability } from '@kinwren/shared';
import { Button, Card, Icon, Screen, StatusChip, Text, useTheme } from '@kinwren/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useMonitoringState } from '../../src/useMonitoringState';

// Every capability stays listed with its full child text and who sees it (the transparency
// promise): nothing is collapsed behind a tap. Items not built yet sit under their own heading.
function CapabilityCard(props: { c: Capability; state: string }) {
  const copy = CHILD_COPY.home;
  const { colors, spacing } = useTheme();
  return (
    <View style={{ gap: 2, paddingVertical: spacing.sm }}>
      <Text variant="bodyStrong">{`${props.c.title}: ${props.state}`}</Text>
      <Text variant="small" tone="muted">
        {props.c.childText}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Icon
          name={props.c.visibleTo === 'parents-only' ? 'lock' : 'eye'}
          size={16}
          color={colors.primary}
        />
        <Text variant="caption" tone="primary">
          {props.c.visibleTo === 'parents-only' ? copy.whoParents : copy.whoBoth}
        </Text>
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const state = useMonitoringState();
  const router = useRouter();
  const copy = CHILD_COPY.home;
  const location = CAPABILITIES.find((c) => c.id === 'location')!;
  const locationState = describeCapability(location, state.location);
  const built = CAPABILITIES.filter((c) => c.availability === 'built');
  const planned = CAPABILITIES.filter((c) => c.availability !== 'built');
  return (
    <Screen topInset={false} bottomInset={false}>
      <Text tone="muted">{copy.subtitle}</Text>

      <Card
        tone={state.location === 'on' ? 'ok' : 'soft'}
        icon="map-pin"
        title={copy.sharingTitle(locationState)}
      >
        {/* Only while sharing is on: with it off, "parents can see it" could read as "they see my location now". */}
        {state.location === 'on' ? (
          <StatusChip tone="info" icon="eye" label={copy.parentsCanSee} />
        ) : null}
        {state.location === 'on' ? null : (
          <Button
            size="lg"
            fullWidth
            label={copy.openLocation}
            onPress={() => router.navigate('/location')}
          />
        )}
      </Card>

      <Card icon="shield" title={copy.canSeeHeading}>
        <Text variant="small" tone="muted">
          {copy.canSeeIntro}
        </Text>
        {built.map((c) => (
          <CapabilityCard key={c.id} c={c} state={describeCapability(c, state[c.id])} />
        ))}
      </Card>

      <Card icon="hourglass" title={copy.notInVersionHeading}>
        {planned.map((c) => (
          <CapabilityCard key={c.id} c={c} state={describeCapability(c, state[c.id])} />
        ))}
      </Card>
    </Screen>
  );
}
