import {
  PARENT_COPY,
  ackSignal,
  buildAlertFeed,
  describeAlert,
  permissionView,
  relativeTime,
  useFamilySession,
  type AlertView,
} from '@kinwren/shared';
import { AlertCard, Banner, Button, EmptyState, Screen, StateView, Card, Text } from '@kinwren/ui';
import { useState } from 'react';
import { useAlerts, useNow } from '../../src/useFamilyData';
import { useNotificationPermission } from '../../src/useNotifications';

const when = (ms: number) => new Date(ms).toLocaleString();

export default function AlertsScreen() {
  const familyId = useFamilySession();
  const { alerts, openSos, error } = useAlerts(familyId);
  const permission = useNotificationPermission();
  const now = useNow(15_000);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const view = permissionView(permission.state);
  const copy = PARENT_COPY.alerts;

  const acknowledge = async (v: AlertView) => {
    if (!familyId || !v.ackTarget) return;
    setBusyId(v.id);
    setAckError(null);
    try {
      await ackSignal({ familyId, ...v.ackTarget });
    } catch {
      setAckError(copy.ackError);
    } finally {
      setBusyId(null);
    }
  };

  if (!familyId || error || !alerts) {
    return (
      <Screen topInset={false} bottomInset={false}>
        {error ? (
          <Card tone="warn" icon="alert-triangle" title={copy.errorTitle}>
            <Text>{copy.errorBody}</Text>
          </Card>
        ) : (
          <StateView kind="loading" message={`${copy.loadingTitle}. ${copy.loadingBody}`} />
        )}
      </Screen>
    );
  }
  const feed = buildAlertFeed(alerts, openSos);
  const empty = feed.pinned.length === 0 && feed.rest.length === 0;

  return (
    <Screen topInset={false} bottomInset={false}>
      {/* A warning, not an alarm: it must never look like an SOS. */}
      {!view.on && (
        <Banner
          tone="warn"
          announce
          title={view.title}
          detail={view.body}
          action={
            view.action && view.actionLabel
              ? {
                  label: view.actionLabel,
                  onPress: view.action === 'request' ? permission.request : permission.openSettings,
                }
              : undefined
          }
        />
      )}
      {ackError ? <Banner tone="warn" title={ackError} announce /> : null}
      {empty ? (
        <EmptyState icon="bell" title={copy.emptyTitle} body={copy.emptyBody} />
      ) : (
        <Banner tone="info" title={copy.bestEffort} />
      )}
      {[...feed.pinned, ...feed.rest].map((a) => {
        const v = describeAlert(a, now);
        const urgentKind = v.type === 'sos' || v.type === 'pickup';
        return (
          <AlertCard
            key={a.id}
            kind={v.type}
            state={v.ackable ? 'open' : 'seen'}
            title={v.title}
            lines={v.lines}
            // An SOS or pick-up keeps every line after it was seen: the position and the call line.
            keepLines={urgentKind ? v.lines.length : undefined}
            absoluteTime={when(v.at)}
            relativeTime={copy.timeAgo(relativeTime(now - v.at))}
            showDetailsLabel={copy.detailsShow}
            hideDetailsLabel={copy.detailsHide}
            action={
              v.ackable ? (
                <Button
                  size="lg"
                  fullWidth
                  label={copy.acknowledge}
                  busy={busyId === v.id}
                  onPress={() => void acknowledge(v)}
                />
              ) : undefined
            }
          />
        );
      })}
    </Screen>
  );
}
