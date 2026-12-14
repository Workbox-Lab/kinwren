import {
  EmptyState,
  PLACE_KINDS,
  PLACE_KIND_LABELS,
  PLACES,
  Screen,
  colors,
  deletePlace,
  savePlace,
  useFamilySession,
  type PlaceKind,
} from '@kinwren/shared';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useChildren, usePlaces } from '../../src/useFamilyData';

export default function PlacesScreen() {
  const familyId = useFamilySession();
  const { places, error } = usePlaces(familyId);
  const { rows } = useChildren(familyId);
  const [kind, setKind] = useState<PlaceKind>('home');
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState(String(PLACES.minRadiusM));
  const [message, setMessage] = useState<string | null>(null);

  if (!familyId || error) {
    return (
      <Screen>
        <EmptyState
          title={error ? 'Cannot show places' : 'No family selected'}
          body={
            error
              ? 'Kinwren could not read the places. If you were removed from this family, you no longer have access.'
              : 'Sign in and choose a family to set places.'
          }
        />
      </Screen>
    );
  }

  const located = (rows ?? []).filter((r) => r.latest);
  const full = (places?.length ?? 0) >= PLACES.maxPerFamily;

  async function add() {
    setMessage(null);
    try {
      await savePlace({
        familyId: familyId!,
        place: {
          name: name.trim() || PLACE_KIND_LABELS[kind],
          kind,
          lat: Number(lat),
          lng: Number(lng),
          radiusM: Number(radius),
        },
      });
      setName('');
      setLat('');
      setLng('');
    } catch (e) {
      setMessage((e as Error).message || 'Could not save the place.');
    }
  }

  return (
    <ScrollView>
      <Screen>
        <Text style={styles.note}>
          Your child sees these places. Alerts need two position updates in a row on the other side,
          so they can arrive a few minutes late. The smallest radius is {PLACES.minRadiusM} m
          because phone positions are not precise enough for less. You can have up to{' '}
          {PLACES.maxPerFamily} places.
        </Text>

        {(places ?? []).map((p) => (
          <View key={p.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{p.name}</Text>
              <Text style={styles.sub}>
                {PLACE_KIND_LABELS[p.kind]}, radius {p.radiusM} m
              </Text>
            </View>
            <Pressable
              onPress={() =>
                void deletePlace({ familyId, placeId: p.id }).catch((e) =>
                  setMessage((e as Error).message),
                )
              }
              accessibilityRole="button"
              accessibilityLabel={`Delete ${p.name}`}
            >
              <Text style={styles.danger}>Delete</Text>
            </Pressable>
          </View>
        ))}

        <View style={styles.form}>
          <Text style={styles.title}>Add a place</Text>
          <View style={styles.chips}>
            {PLACE_KINDS.map((k) => (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                style={[styles.chip, kind === k && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: kind === k }}
              >
                <Text style={kind === k ? styles.chipTextOn : styles.chipText}>
                  {PLACE_KIND_LABELS[k]}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.muted}
            placeholder={`Name (default: ${PLACE_KIND_LABELS[kind]})`}
            value={name}
            maxLength={PLACES.maxNameLength}
            onChangeText={setName}
          />
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.muted}
            placeholder="Latitude"
            keyboardType="numbers-and-punctuation"
            value={lat}
            onChangeText={setLat}
          />
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.muted}
            placeholder="Longitude"
            keyboardType="numbers-and-punctuation"
            value={lng}
            onChangeText={setLng}
          />
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.muted}
            placeholder="Radius in metres"
            keyboardType="number-pad"
            value={radius}
            onChangeText={setRadius}
          />
          {located.length > 0 && (
            <Text style={styles.sub}>
              Standing at the place? Use a child&apos;s last known position:
            </Text>
          )}
          {located.map((r) => (
            <Pressable
              key={r.card.uid}
              onPress={() => {
                setLat(String(r.latest!.lat));
                setLng(String(r.latest!.lng));
              }}
              accessibilityRole="button"
            >
              <Text style={styles.link}>
                Use {r.card.name}&apos;s last known position ({r.card.age?.toLowerCase()})
              </Text>
            </Pressable>
          ))}
          {full && (
            <Text style={styles.sub}>You have the most places allowed. Delete one first.</Text>
          )}
          {message && <Text style={styles.danger}>{message}</Text>}
          <Pressable
            style={[styles.button, full && styles.disabled]}
            disabled={full}
            onPress={() => void add()}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>Save place</Text>
          </Pressable>
        </View>
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
  },
  title: { fontSize: 16, fontWeight: '600', color: colors.ink },
  sub: { fontSize: 14, color: colors.muted },
  danger: { fontSize: 14, color: '#a12a2a' },
  form: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.ink },
  chipTextOn: { color: '#fff' },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    padding: 10,
    fontSize: 15,
    // Set on purpose: without it Android uses the theme's text colour, which is light in dark mode.
    color: colors.ink,
  },
  link: { fontSize: 15, color: colors.accent },
  button: { backgroundColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.4 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
