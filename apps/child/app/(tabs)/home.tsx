import { EmptyState, Screen, TransparencyCard } from '@kinwren/shared';
import { ScrollView } from 'react-native';
import { useMonitoringState } from '../../src/useMonitoringState';

export default function HomeScreen() {
  const state = useMonitoringState();
  return (
    <ScrollView>
      <Screen>
        <EmptyState
          title="Kinwren is a family safety app"
          body="Your parents set it up. This page always shows what it can see on this phone."
        />
        <TransparencyCard state={state} />
      </Screen>
    </ScrollView>
  );
}
