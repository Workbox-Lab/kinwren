import { EmptyState, Screen } from '@kinwren/shared';

export default function ScreenTimeScreen() {
  return (
    <Screen>
      <EmptyState
        title="Screen time is not tracked"
        body="Nothing about your app use is collected in this version. If that changes, this app will ask you first and show it here."
      />
    </Screen>
  );
}
