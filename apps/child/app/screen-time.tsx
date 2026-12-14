import { CHILD_COPY } from '@kinwren/shared';
import { EmptyState, Screen } from '@kinwren/ui';

export default function ScreenTimeScreen() {
  return (
    <Screen topInset={false} bottomInset={false}>
      <EmptyState
        icon="hourglass"
        title={CHILD_COPY.screenTime.title}
        body={CHILD_COPY.screenTime.body}
      />
    </Screen>
  );
}
