import { EmptyState, Screen } from '@kinwren/shared';

export default function ActivityScreen() {
  return (
    <Screen>
      <EmptyState
        title="No activity yet"
        body="Detailed activity will be visible to parents only, and only for data the child can see is switched on. Nothing is collected in this version."
      />
    </Screen>
  );
}
