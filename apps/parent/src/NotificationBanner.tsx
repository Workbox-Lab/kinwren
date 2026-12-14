import { SHELL_COPY, type Banner } from '@kinwren/shared';
import { Button, Text, Touchable, bannerAutoDismissMs, useTheme } from '@kinwren/ui';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Shown over the app when a push arrives while it is open. Tap to open the Alerts tab. */
export function NotificationBanner(props: {
  banner: Banner | null;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { banner, onDismiss } = props;
  useEffect(() => {
    const after = banner ? bannerAutoDismissMs(banner.urgent) : null;
    if (after === null) return;
    const t = setTimeout(onDismiss, after);
    return () => clearTimeout(t);
  }, [banner, onDismiss]);
  if (!banner) return null;
  const { title, body, urgent } = banner;
  const c = theme.colors;
  const bg = urgent ? c.sos : c.surfaceRaised;
  const fg = urgent ? c.onSos : c.ink;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: insets.top + theme.spacing.sm,
        start: theme.spacing.md,
        end: theme.spacing.md,
        gap: theme.spacing.sm,
      }}
    >
      <Touchable
        label={`${title}. ${body} ${SHELL_COPY.banner.openSpoken}`}
        onPress={props.onOpen}
        style={{
          backgroundColor: bg,
          borderColor: urgent ? c.sos : c.border,
          borderWidth: 1,
          borderRadius: theme.radii.lg,
          padding: theme.spacing.lg,
          elevation: 6,
        }}
      >
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="bodyStrong" style={{ color: fg }}>
            {title}
          </Text>
          {body ? (
            <Text variant="small" style={{ color: fg }}>
              {body}
            </Text>
          ) : null}
          <Text variant="caption" style={{ color: fg }}>
            {SHELL_COPY.banner.openHint}
          </Text>
        </View>
      </Touchable>
      <View style={{ alignSelf: 'flex-end' }}>
        <Button variant="secondary" label={SHELL_COPY.banner.dismiss} onPress={onDismiss} />
      </View>
    </View>
  );
}
