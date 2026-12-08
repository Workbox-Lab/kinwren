import { EmptyState, Screen } from '@kinwren/shared';

export default function ControlsScreen() {
  return (
    <Screen>
      <EmptyState
        title="No controls yet"
        body="Screen time limits and app limits are not built yet. Enforced app blocking is not promised: Android and Google Play restrict it."
      />
    </Screen>
  );
}
