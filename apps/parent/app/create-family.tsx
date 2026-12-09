import {
  Button,
  ErrorText,
  Screen,
  TextField,
  auth,
  colors,
  createFamily,
  friendlyError,
  setFamilySession,
  signOutAndClear,
  validateDisplayName,
} from '@kinwren/shared';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text } from 'react-native';

export default function CreateFamilyScreen() {
  const [familyName, setFamilyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    <KeyboardAvoidingView style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Screen>
          <Text style={styles.title} accessibilityRole="header">
            Create your family
          </Text>
          <Text style={styles.note}>
            You become the first parent. Next you can make a code for your child's phone. Kinwren
            saves the family name and the name you type here. Your email is not saved with them.
          </Text>
          <TextField
            label="Family name"
            value={familyName}
            onChangeText={setFamilyName}
            maxLength={60}
          />
          <TextField
            label="Your name"
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={60}
          />
          <ErrorText>{error}</ErrorText>
          <Button label="Create family" onPress={submit} busy={busy} />
          <Button
            label="Sign out"
            kind="secondary"
            onPress={() => {
              const uid = auth().currentUser?.uid;
              if (uid) void signOutAndClear(uid);
            }}
          />
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '700', color: colors.ink, marginTop: 24 },
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
});
