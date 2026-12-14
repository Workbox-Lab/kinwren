import { PARENT_COPY } from '@kinwren/shared';
import { EmptyState, Screen } from '@kinwren/ui';

export default function ActivityScreen() {
  return (
    <Screen topInset={false} bottomInset={false}>
      <EmptyState
        icon="clock"
        title={PARENT_COPY.activity.title}
        body={PARENT_COPY.activity.body}
      />
    </Screen>
  );
}
