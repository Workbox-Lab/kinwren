import { EmptyState, Screen } from '@kinwren/shared';

export default function MapScreen() {
  return (
    <Screen>
      <EmptyState
        title="No locations yet"
        body="Live location is not built yet. When it is, a child will appear here only after their phone shows the location notice and they have allowed location."
      />
    </Screen>
  );
}
