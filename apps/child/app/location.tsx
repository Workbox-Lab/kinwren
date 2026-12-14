import { CHILD_COPY, DISCLOSURE, disclosureGroups } from '@kinwren/shared';
import { Banner, Button, Card, Screen, Text } from '@kinwren/ui';
import { useLocationSharing } from '../src/useLocationSharing';

export default function LocationScreen() {
  const s = useLocationSharing();
  const copy = CHILD_COPY.location;
  const groups = disclosureGroups(DISCLOSURE.body);
  const action = copy.actions[s.step];
  return (
    <Screen topInset={false} bottomInset={false}>
      <Card tone="soft" icon="map-pin" title={s.status.headline}>
        <Text>{s.status.detail}</Text>
      </Card>

      {s.startFailed && <Banner tone="warn" title={copy.startFailed} />}

      {s.step === 'disclosure' && (
        <>
          {/* Three cards, no wording changed. The accept button is the last thing on the page, in
              the scrolling content (not pinned), so reaching it means scrolling past all of it. */}
          {/* The notice keeps its own title: it names what the child is agreeing to. */}
          <Card icon="eye" title={DISCLOSURE.title}>
            <Text variant="bodyStrong">{copy.seeHeading}</Text>
            {groups.see.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </Card>
          <Card icon="lock" title={copy.stopHeading}>
            {groups.stop.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </Card>
          <Card icon="shield" title={copy.notHeading}>
            {groups.not.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </Card>
          <Button size="lg" fullWidth label={DISCLOSURE.accept} onPress={s.acceptDisclosure} />
        </>
      )}

      {action && s.step !== 'disclosure' && (
        <Button size="lg" fullWidth label={action} onPress={() => void s.advance()} />
      )}
      {(s.step === 'background' || s.step === 'foreground') && (
        <Button variant="quiet" fullWidth label={copy.openSettings} onPress={s.openSettings} />
      )}
    </Screen>
  );
}
