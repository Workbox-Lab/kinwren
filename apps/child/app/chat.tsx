import { EmptyState, Screen } from '@kinwren/shared';

export default function ChatScreen() {
  return (
    <Screen>
      <EmptyState
        title="Family chat is not available yet"
        body="No messages are sent or received in this version."
      />
    </Screen>
  );
}
