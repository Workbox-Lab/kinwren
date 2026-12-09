import {
  EmptyState,
  Screen,
  colors,
  geoUri,
  plot,
  useFamilySession,
  type PlotPoint,
} from '@kinwren/shared';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useChildren, usePlaces } from '../../src/useFamilyData';

const SIZE = 300;

export default function MapScreen() {
  const familyId = useFamilySession();
  const { rows, error } = useChildren(familyId);
  const { places } = usePlaces(familyId);
  const [selected, setSelected] = useState<string | null>(null);

  if (!familyId) {
    return (
      <Screen>
        <EmptyState
          title="No family selected"
          body="Sign in and choose a family to see where your children are. The sign-in and family screens are not built yet."
        />
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen>
        <EmptyState
          title="Cannot show the map"
          body="Kinwren could not read the family. If you were removed from this family, you no longer have access."
        />
      </Screen>
    );
  }
  if (!rows) {
    return (
      <Screen>
        <EmptyState title="Loading" body="Reading the family." />
      </Screen>
    );
  }
  if (rows.length === 0) {
    return (
      <Screen>
        <EmptyState
          title="No children yet"
          body="Create a pairing code for a child. A child appears here after their phone shows the location notice and they have allowed location."
        />
      </Screen>
    );
  }

  const located = rows.filter((r) => r.latest);
  const points = plot(
    located.map((r) => ({ ...r.card, lat: r.latest!.lat, lng: r.latest!.lng })),
    places ?? [],
  );

  return (
    <ScrollView>
      <Screen>
        <Text style={styles.note}>
          Positions are the last one each phone sent, never live. Sharing is best effort: it can
          pause when Android closes the app, the phone restarts or it has no signal.
        </Text>
        {points.length > 0 && (
          <View style={styles.plot} accessibilityLabel="Plot of places and children">
            {points.map((p) => (
              <Marker key={p.key} p={p} />
            ))}
          </View>
        )}
        <Text style={styles.small}>
          Drawn without a map background. Open a child in your map app for streets.
        </Text>
        {rows.map(({ card, latest }) => (
          <Pressable
            key={card.uid}
            style={[styles.card, card.dim && styles.dim]}
            onPress={() => setSelected(selected === card.uid ? null : card.uid)}
            accessibilityRole="button"
          >
            <Text style={styles.name}>{card.name}</Text>
            <Text style={styles.headline}>{card.headline}</Text>
            {card.age && <Text style={styles.line}>{card.age}</Text>}
            {card.speed && <Text style={styles.line}>{card.speed}</Text>}
            {card.battery && <Text style={styles.line}>{card.battery}</Text>}
            {selected === card.uid && card.accuracy && (
              <Text style={styles.line}>{card.accuracy}</Text>
            )}
            {card.notice && <Text style={styles.notice}>{card.notice}</Text>}
            {latest && (
              <Text
                style={styles.link}
                onPress={() =>
                  void Linking.openURL(geoUri(latest.lat, latest.lng, `${card.name}, last known`))
                }
                accessibilityRole="link"
              >
                Open in your map app
              </Text>
            )}
          </Pressable>
        ))}
      </Screen>
    </ScrollView>
  );
}

function Marker({ p }: { p: PlotPoint }) {
  if (p.kind === 'place') {
    const d = Math.max(16, (p.r ?? 0) * 2 * SIZE);
    return (
      <View
        style={[
          styles.place,
          {
            width: d,
            height: d,
            borderRadius: d / 2,
            left: p.x * SIZE - d / 2,
            top: p.y * SIZE - d / 2,
          },
        ]}
      >
        <Text style={styles.placeLabel}>{p.label}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.dot, { left: p.x * SIZE - 7, top: p.y * SIZE - 7 }, p.dim && styles.dim]}>
      <Text style={styles.dotLabel}>{p.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  small: { fontSize: 12, color: colors.muted },
  plot: {
    width: SIZE,
    height: SIZE,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    overflow: 'hidden',
  },
  place: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeLabel: { fontSize: 11, color: colors.accent },
  dot: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.accent,
  },
  dotLabel: { position: 'absolute', top: 15, left: -10, fontSize: 11, color: colors.ink },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 4 },
  dim: { opacity: 0.5 },
  name: { fontSize: 18, fontWeight: '600', color: colors.ink },
  headline: { fontSize: 14, color: colors.muted },
  line: { fontSize: 15, color: colors.ink },
  notice: { fontSize: 14, color: '#8a4b00' },
  link: { fontSize: 15, color: colors.accent, paddingTop: 4 },
});
