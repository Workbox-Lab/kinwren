import { EmptyState, Screen } from '@kinwren/shared';

export default function AlertsScreen() {
  return (
    <Screen>
      <EmptyState
        title="No alerts yet"
        body="SOS alerts, check-ins and place alerts are not built yet. Kinwren is not an emergency service: in an emergency, call your local emergency number."
      />
    </Screen>
  );
}
