import { EmptyState, Screen } from '@kinwren/shared';

export default function CheckInScreen() {
  return (
    <Screen>
      <EmptyState
        title="Check-ins are not available yet"
        body="I'm OK and Pick me up will be sent only when you tap them. Not built yet."
      />
    </Screen>
  );
}
