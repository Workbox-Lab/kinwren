import {
  PARENT_COPY,
  geoUri,
  plot,
  useFamilySession,
  type ChildCard,
  type PlotPoint,
} from '@kinwren/shared';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  Icon,
  Screen,
  StateView,
  StatusChip,
  Text,
  Touchable,
  useTheme,
} from '@kinwren/ui';
import { useState } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';
import { useChildren, usePlaces } from '../../src/useFamilyData';

/** The plot is a square: as wide as the screen allows, never wider than this (dp). */
const MAX_PLOT = 420;
const SIDE_PADDING = 32;

export default function MapScreen() {
  const familyId = useFamilySession();
  const { rows, error } = useChildren(familyId);
  const { places } = usePlaces(familyId);
  const [selected, setSelected] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const copy = PARENT_COPY.map;
  const size = Math.min(MAX_PLOT, Math.max(240, width - SIDE_PADDING));

  if (!familyId) {
    return (
      <Screen topInset={false} bottomInset={false}>
        <EmptyState icon="map-pin" title={copy.noFamilyTitle} body={copy.noFamilyBody} />
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen topInset={false} bottomInset={false}>
        <Card tone="warn" icon="alert-triangle" title={copy.errorTitle}>
          <Text>{copy.errorBody}</Text>
        </Card>
      </Screen>
    );
  }
  if (!rows) {
    return (
      <Screen topInset={false} bottomInset={false}>
        <StateView kind="loading" message={copy.loading} />
      </Screen>
    );
  }
  if (rows.length === 0) {
    return (
      <Screen topInset={false} bottomInset={false}>
        <EmptyState icon="users" title={copy.noChildrenTitle} body={copy.noChildrenBody} />
      </Screen>
    );
  }

  const located = rows.filter((r) => r.latest);
  const points = plot(
    located.map((r) => ({ ...r.card, lat: r.latest!.lat, lng: r.latest!.lng })),
    places ?? [],
  );

  return (
    <Screen topInset={false} bottomInset={false}>
      <Banner tone="info" title={copy.note} />
      {points.length > 0 && (
        <View accessibilityLabel={copy.plotLabel} style={{ alignSelf: 'center' }}>
          <Plot points={points} size={size} />
        </View>
      )}
      <Text variant="caption" tone="muted">
        {copy.plotCaption}
      </Text>
      {rows.map(({ card, latest }) => (
        <ChildCardView
          key={card.uid}
          card={card}
          expanded={selected === card.uid}
          onToggle={() => setSelected(selected === card.uid ? null : card.uid)}
          onOpenMap={
            latest
              ? () =>
                  void Linking.openURL(geoUri(latest.lat, latest.lng, copy.lastKnown(card.name)))
              : null
          }
        />
      ))}
    </Screen>
  );
}

function ChildCardView(props: {
  card: ChildCard;
  expanded: boolean;
  onToggle: () => void;
  onOpenMap: (() => void) | null;
}) {
  const { card } = props;
  const { colors, spacing, radii } = useTheme();
  const detail = [card.age, card.speed, card.battery];
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.line,
        borderWidth: 1,
        borderRadius: radii.lg,
        padding: spacing.lg,
        gap: spacing.sm,
      }}
    >
      {/* The whole top of the card opens the accuracy line. The chip, not opacity, says it is old. */}
      {card.accuracy ? (
        <Touchable
          label={card.name}
          accessibilityState={{ expanded: props.expanded }}
          onPress={props.onToggle}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text variant="h2" style={{ flex: 1 }}>
              {card.name}
            </Text>
            <Icon name={props.expanded ? 'chevron-down' : 'chevron-right'} color={colors.muted} />
          </View>
        </Touchable>
      ) : (
        // Nothing to open (no position yet): a plain name, not a button that does nothing.
        <Text variant="h2">{card.name}</Text>
      )}
      {/* Green only for a fresh position. No position at all is neutral, an old one is a warning. */}
      <StatusChip
        tone={card.freshness === 'fresh' ? 'ok' : card.freshness === 'none' ? 'default' : 'warn'}
        icon={card.freshness === 'fresh' ? 'map-pin' : card.freshness === 'none' ? 'info' : 'clock'}
        label={card.headline}
      />
      {detail.map((line) =>
        line ? (
          <Text key={line} variant="small">
            {line}
          </Text>
        ) : null,
      )}
      {props.expanded && card.accuracy ? <Text variant="small">{card.accuracy}</Text> : null}
      {card.notice ? <Banner tone="warn" title={card.notice} /> : null}
      {props.onOpenMap ? (
        <Button
          variant="secondary"
          icon="navigation"
          fullWidth
          label={PARENT_COPY.map.openInMaps}
          onPress={props.onOpenMap}
        />
      ) : null}
    </View>
  );
}

function Plot({ points, size }: { points: PlotPoint[]; size: number }) {
  const { colors, radii } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.lg,
        backgroundColor: colors.surface,
        overflow: 'hidden',
      }}
    >
      {points.map((p) =>
        p.kind === 'place' ? (
          <PlaceMarker key={p.key} p={p} size={size} />
        ) : (
          <ChildMarker key={p.key} p={p} size={size} />
        ),
      )}
    </View>
  );
}

function PlaceMarker({ p, size }: { p: PlotPoint; size: number }) {
  const { colors } = useTheme();
  const d = Math.max(16, (p.r ?? 0) * 2 * size);
  return (
    <View
      style={{
        position: 'absolute',
        width: d,
        height: d,
        borderRadius: d / 2,
        borderWidth: 1,
        borderColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        left: p.x * size - d / 2,
        top: p.y * size - d / 2,
      }}
    >
      <Text variant="caption" tone="primary">
        {p.label}
      </Text>
    </View>
  );
}

function ChildMarker({ p, size }: { p: PlotPoint; size: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        left: p.x * size - 7,
        top: p.y * size - 7,
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: 7,
          // Old positions are drawn in the muted colour, not at half opacity.
          backgroundColor: p.dim ? colors.muted : colors.primary,
        }}
      />
      {/* A pill behind the name keeps it readable where two children are close. */}
      <View
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.line,
          borderWidth: 1,
          borderRadius: 8,
          paddingHorizontal: 4,
        }}
      >
        <Text variant="caption">{p.label}</Text>
      </View>
    </View>
  );
}
