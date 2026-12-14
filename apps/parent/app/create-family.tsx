import {
  PARENT_COPY,
  auth,
  createFamily,
  friendlyError,
  setFamilySession,
  signOutAndClear,
  validateDisplayName,
} from '@kinwren/shared';
import { Banner, Button, Screen, Text, TextField } from '@kinwren/ui';
import { useState } from 'react';

export default function CreateFamilyScreen() {
  const [familyName, setFamilyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = PARENT_COPY.createFamily;

  async function submit() {
    const problem =
      validateDisplayName(familyName, 'The family name') ??
      validateDisplayName(displayName, 'Your name');
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const { familyId } = await createFamily({
        familyName: familyName.trim(),
        displayName: displayName.trim(),
      });
      // The family id is also stored on the server, so a reinstall can find it again.
      await setFamilySession(familyId);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={copy.title}>
      <Text tone="muted">{copy.note}</Text>
      <TextField
        label={copy.familyName}
        value={familyName}
        onChangeText={setFamilyName}
        maxLength={60}
      />
      <TextField
        label={copy.yourName}
        value={displayName}
        onChangeText={setDisplayName}
        maxLength={60}
      />
      {error ? <Banner tone="warn" title={error} announce /> : null}
      <Button size="lg" fullWidth label={copy.create} onPress={submit} busy={busy} />
      <Button
        variant="quiet"
        fullWidth
        label={copy.signOut}
        onPress={() => {
          const uid = auth().currentUser?.uid;
          if (uid) void signOutAndClear(uid);
        }}
      />
    </Screen>
  );
}
