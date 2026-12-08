import { EmptyState, Screen } from '@kinwren/shared';

export default function SOSScreen() {
  return (
    <Screen>
      <EmptyState
        title="SOS is not available yet"
        body="This button is not built in this version and nothing is sent. When it exists it will be best-effort: it needs mobile data, can be delayed by your phone's battery settings, and is not an emergency service. In an emergency, call your local emergency number."
      />
    </Screen>
  );
}
