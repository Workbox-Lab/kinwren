import { SIGNAL_COPY, relativeTime, type SignalKind } from '@kinwren/shared';
import { Button, SignalCard as StatusCard } from '@kinwren/ui';
import type { PressView } from './useSignals';

/**
 * What the family service confirmed about the last press of one kind, and the one button that
 * fits. The words come from describeSignal and SIGNAL_COPY. Every line stays visible until the
 * press is finished, and a press that was not sent never folds (it ends with "call a parent").
 */
export function SignalCard(props: {
  kind: SignalKind;
  press: PressView;
  now: number;
  hideAction?: boolean;
  onCancel: (id: string) => void;
  onSafe: (id: string) => void;
}) {
  const { view, id } = props.press;
  const action =
    !props.hideAction && view.action === 'cancel_unsent' ? (
      <Button
        variant="secondary"
        size="lg"
        label={SIGNAL_COPY.cancelUnsentLabel}
        onPress={() => props.onCancel(id)}
      />
    ) : !props.hideAction && view.action === 'im_safe' ? (
      <Button
        variant="secondary"
        size="lg"
        label={SIGNAL_COPY.safeLabel}
        onPress={() => props.onSafe(id)}
      />
    ) : null;
  return (
    <StatusCard
      stage={view.stage}
      tone={view.tone}
      headline={view.headline}
      lines={view.lines}
      absoluteTime={SIGNAL_COPY.pressedAt(new Date(props.press.at).toLocaleTimeString())}
      relativeTime={SIGNAL_COPY.timeAgo(relativeTime(props.now - props.press.at))}
      showDetailsLabel={SIGNAL_COPY.detailsShow}
      hideDetailsLabel={SIGNAL_COPY.detailsHide}
      action={action}
    />
  );
}
