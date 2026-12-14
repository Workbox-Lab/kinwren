import { CHILD_COPY } from '@kinwren/shared';
import { EmptyState, Screen } from '@kinwren/ui';

export default function ChatScreen() {
  return (
    <Screen topInset={false} bottomInset={false}>
      <EmptyState icon="message-circle" title={CHILD_COPY.chat.title} body={CHILD_COPY.chat.body} />
    </Screen>
  );
}
