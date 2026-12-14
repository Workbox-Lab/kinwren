import { PARENT_COPY } from '@kinwren/shared';
import { EmptyState, Screen } from '@kinwren/ui';

export default function ControlsScreen() {
  return (
    <Screen topInset={false} bottomInset={false}>
      <EmptyState
        icon="gauge"
        title={PARENT_COPY.controls.title}
        body={PARENT_COPY.controls.body}
      />
    </Screen>
  );
}
