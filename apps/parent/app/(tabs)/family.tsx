import {
  Button,
  EmptyState,
  ErrorText,
  Screen,
  auth,
  codeCountdown,
  colors,
  createPairingCode,
  friendlyError,
  memberList,
  removeConfirmation,
  removeMember,
  signOutAndClear,
  useFamilySession,
  type MemberListItem,
} from '@kinwren/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ComingLater } from '../../src/ComingLater';
import { useMembers, useNow } from '../../src/useFamilyData';

/** A code lives only in this screen's state: never saved, never logged, dropped on leaving. */
interface ShownCode {
  code: string;
  expiresAt: number;
}

export default function FamilyScreen() {
  const familyId = useFamilySession();
  const me = auth().currentUser;
  const { members, error: membersError } = useMembers(familyId);
  const now = useNow(1000);
  const [shown, setShown] = useState<ShownCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Drop the code when this screen loses focus.
  useFocusEffect(useCallback(() => () => setShown(null), []));

  const countdown = shown ? codeCountdown(shown.expiresAt, now) : null;
  const visible = shown && countdown && !countdown.expired ? shown : null;

  async function makeCode() {
    if (!familyId) return;
    setBusy('code');
    setCodeError(null);
    try {
      const result = await createPairingCode({ familyId, role: 'child' });
      setShown({ code: result.code, expiresAt: result.expiresAt });
    } catch (e) {
      setShown(null);
      setCodeError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  function confirmRemove(item: MemberListItem) {
    const text = removeConfirmation(item);
    Alert.alert(text.title, text.body, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: text.confirmLabel,
        style: 'destructive',
        onPress: () => {
          if (!familyId) return;
          setBusy(item.uid);
          setMemberError(null);
          removeMember({ familyId, memberUid: item.uid })
            .catch((e) => setMemberError(friendlyError(e)))
            .finally(() => setBusy(null));
        },
      },
    ]);
  }

  function confirmSignOut() {
    Alert.alert('Sign out?', 'You will need your email and password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', onPress: () => me && void signOutAndClear(me.uid) },
    ]);
  }

  if (!familyId || !me) {
    return (
      <Screen>
        <EmptyState title="No family" body="Sign in to see your family." />
      </Screen>
    );
  }
  const list = members ? memberList(members, me.uid) : null;

  return (
    <ScrollView>
      <Screen>
        <Text style={styles.heading} accessibilityRole="header">
          Add a child's phone
        </Text>
        <Text style={styles.note}>
          Make a code and give it to your child. The code works once and stops working after 15
          minutes. When your child types it into Kinwren, their phone joins this family. Only share
          it with the child. Anyone who has it can join in that time.
        </Text>
        {visible && countdown ? (
          <View style={styles.codeBox}>
            <Text
              style={styles.code}
              selectable={false}
              accessibilityLabel={`Code ${visible.code.split('').join(' ')}`}
            >
              {visible.code}
            </Text>
            <Text style={styles.note}>Expires in {countdown.label}</Text>
          </View>
        ) : shown ? (
          <Text style={styles.note}>That code has expired. Make a new one.</Text>
        ) : null}
        <ErrorText>{codeError}</ErrorText>
        <Button
          label={visible ? 'Make a new code' : 'Make a code for a child'}
          onPress={makeCode}
          busy={busy === 'code'}
        />

        <Text style={styles.heading} accessibilityRole="header">
          People in this family
        </Text>
        <ErrorText>
          {membersError
            ? 'Cannot show the family. If you were removed, you no longer have access.'
            : memberError}
        </ErrorText>
        {!list && !membersError && <Text style={styles.note}>Loading.</Text>}
        {list?.map((m) => (
          <View key={m.uid} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>
                {m.name}
                {m.isSelf ? ' (you)' : ''}
              </Text>
              <Text style={styles.note}>
                {m.roleLabel}, ending {m.idTail}
              </Text>
            </View>
            {m.canRemove && (
              <Button
                label={`Remove ${m.name}`}
                kind="danger"
                onPress={() => confirmRemove(m)}
                busy={busy === m.uid}
              />
            )}
          </View>
        ))}
        <Text style={styles.note}>
          Removing a child's phone stops it sharing its location with you and signs it out of
          Kinwren. It is the only way to stop sharing from your side.
        </Text>

        <ComingLater />

        <Text style={styles.heading} accessibilityRole="header">
          Your account
        </Text>
        <Text style={styles.note}>Signed in as {me.email ?? 'your email account'}</Text>
        <Button label="Sign out" kind="secondary" onPress={confirmSignOut} />
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: '700', color: colors.ink, marginTop: 12 },
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  codeBox: {
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 4,
  },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 2, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
  },
  name: { fontSize: 16, fontWeight: '600', color: colors.ink },
});
