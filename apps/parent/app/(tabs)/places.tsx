import {
  PARENT_COPY,
  PLACE_KINDS,
  PLACE_KIND_LABELS,
  PLACES,
  deletePlace,
  hasPosition,
  savePlace,
  useFamilySession,
  type PlaceKind,
} from '@kinwren/shared';
import {
  Banner,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  Icon,
  ListRow,
  Screen,
  Text,
  TextField,
  Touchable,
  useTheme,
  type IconName,
} from '@kinwren/ui';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useChildren, usePlaces } from '../../src/useFamilyData';

const KIND_ICON: Record<PlaceKind, IconName> = {
  home: 'home',
  school: 'users',
  grandma: 'heart',
  other: 'map-pin',
};

export default function PlacesScreen() {
  const familyId = useFamilySession();
  const { places, error } = usePlaces(familyId);
  const { rows } = useChildren(familyId);
  const { colors, spacing } = useTheme();
  const [kind, setKind] = useState<PlaceKind>('home');
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState(String(PLACES.minRadiusM));
  const [showCoords, setShowCoords] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const copy = PARENT_COPY.places;

  if (!familyId || error) {
    return (
      <Screen topInset={false} bottomInset={false}>
        {error ? (
          <Card tone="warn" icon="alert-triangle" title={copy.errorTitle}>
            <Text>{copy.errorBody}</Text>
          </Card>
        ) : (
          <EmptyState icon="map-pin" title={copy.noFamilyTitle} body={copy.noFamilyBody} />
        )}
      </Screen>
    );
  }

  const located = (rows ?? []).filter((r) => r.latest);
  const full = (places?.length ?? 0) >= PLACES.maxPerFamily;

  async function add() {
    setMessage(null);
    // An empty position would be saved as 0, 0. Ask for one, and show the fields.
    if (!hasPosition(lat, lng)) {
      setShowCoords(true);
      setMessage(copy.choosePosition);
      return;
    }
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
      setShowCoords(false);
    } catch (e) {
      setMessage((e as Error).message || copy.saveFailed);
    }
  }

  // Deleting a place is not undoable and changes alerts for the whole family: ask first.
  function confirmDelete(id: string, placeName: string) {
    Alert.alert(copy.deleteTitle(placeName), copy.deleteBody, [
      { text: copy.cancel, style: 'cancel' },
      {
        text: copy.deleteConfirm,
        style: 'destructive',
        onPress: () => {
          void deletePlace({ familyId: familyId!, placeId: id }).catch((e) =>
            setMessage((e as Error).message),
          );
        },
      },
    ]);
  }

  return (
    <Screen topInset={false} bottomInset={false}>
      <Banner
        tone="info"
        title={copy.noteTitle}
        detail={copy.note(PLACES.minRadiusM, PLACES.maxPerFamily)}
      />

      {(places ?? []).length === 0 && places ? <Text tone="muted">{copy.empty}</Text> : null}
      {(places ?? []).map((p) => (
        <Card key={p.id}>
          <ListRow
            title={p.name}
            subtitle={copy.subtitle(PLACE_KIND_LABELS[p.kind], p.radiusM)}
            leading={<Icon name={KIND_ICON[p.kind]} color={colors.primary} />}
            trailing={
              <Touchable label={copy.delete(p.name)} onPress={() => confirmDelete(p.id, p.name)}>
                <Icon name="trash" color={colors.danger.fg} />
              </Touchable>
            }
          />
        </Card>
      ))}

      <Card icon="plus" title={copy.addHeading}>
        {located.length > 0 && (
          <View style={{ gap: spacing.sm }}>
            <Text variant="small" tone="muted">
              {copy.standingHere}
            </Text>
            {located.map((r) => (
              <Button
                key={r.card.uid}
                variant="secondary"
                icon="map-pin"
                fullWidth
                label={copy.useChild(r.card.name, (r.card.age ?? '').toLowerCase())}
                onPress={() => {
                  setLat(String(r.latest!.lat));
                  setLng(String(r.latest!.lng));
                  setShowCoords(true);
                }}
              />
            ))}
          </View>
        )}

        <Text variant="bodyStrong">{copy.kindLabel}</Text>
        <ChipGroup
          options={PLACE_KINDS.map((k) => ({ value: k, label: PLACE_KIND_LABELS[k] }))}
          value={kind}
          onChange={setKind}
        />
        <TextField
          label={copy.nameLabel}
          helper={copy.nameHelper(PLACE_KIND_LABELS[kind])}
          value={name}
          maxLength={PLACES.maxNameLength}
          onChangeText={setName}
        />

        {showCoords ? (
          <>
            <TextField
              label={copy.latLabel}
              keyboardType="numbers-and-punctuation"
              value={lat}
              onChangeText={setLat}
            />
            <TextField
              label={copy.lngLabel}
              keyboardType="numbers-and-punctuation"
              value={lng}
              onChangeText={setLng}
            />
          </>
        ) : lat && lng ? (
          <Text variant="small">{copy.positionSet(lat, lng)}</Text>
        ) : null}
        <Button
          variant="quiet"
          fullWidth
          label={showCoords ? copy.hideCoords : copy.enterCoords}
          onPress={() => setShowCoords((s) => !s)}
        />

        <TextField
          label={copy.radiusLabel}
          helper={copy.radiusHelper(PLACES.minRadiusM, PLACES.maxRadiusM)}
          keyboardType="number-pad"
          value={radius}
          onChangeText={setRadius}
        />

        {full && <Banner tone="info" title={copy.full} />}
        {message ? <Banner tone="warn" title={message} announce /> : null}
        <Button size="lg" fullWidth label={copy.save} disabled={full} onPress={() => void add()} />
      </Card>
    </Screen>
  );
}
