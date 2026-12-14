import {
  PARENT_COPY,
  auth,
  codeCountdown,
  createPairingCode,
  friendlyError,
  memberList,
  removeConfirmation,
  removeMember,
  signOutAndClear,
  useFamilySession,
  type MemberListItem,
} from '@kinwren/shared';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ListRow,
  Screen,
  StateView,
  Text,
  useTheme,
} from '@kinwren/ui';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { ComingLater } from '../../src/ComingLater';
import { useMembers, useNow } from '../../src/useFamilyData';

/** A code lives only in this screen's state: never saved, never logged, dropped on leaving. */
interface ShownCode {
  code: string;
  expiresAt: number;
}

export default function FamilyScreen() {
  const { colors, spacing, radii } = useTheme();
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
      { text: PARENT_COPY.family.cancel, style: 'cancel' },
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
    Alert.alert(PARENT_COPY.family.signOutTitle, PARENT_COPY.family.signOutBody, [
      { text: PARENT_COPY.family.cancel, style: 'cancel' },
      { text: PARENT_COPY.family.signOut, onPress: () => me && void signOutAndClear(me.uid) },
    ]);
  }

  const copy = PARENT_COPY.family;
  if (!familyId || !me) {
    return (
      <Screen topInset={false} bottomInset={false}>
        <EmptyState icon="users" title={copy.noFamilyTitle} body={copy.noFamilyBody} />
      </Screen>
    );
  }
  const list = members ? memberList(members, me.uid) : null;

  return (
    <Screen topInset={false} bottomInset={false}>
      <Card icon="key" title={copy.addHeading}>
        <Text variant="small" tone="muted">
          {copy.addNote}
        </Text>
        {visible && countdown ? (
          <View
            style={{
              borderWidth: 2,
              borderColor: colors.primary,
              backgroundColor: colors.primarySoft,
              borderRadius: radii.md,
              padding: spacing.lg,
              alignItems: 'center',
              gap: spacing.xs,
            }}
          >
            {/* Not selectable on purpose: the code is typed on the child's phone, never copied. */}
            <Text
              variant="display"
              selectable={false}
              accessibilityLabel={copy.codeSpoken(visible.code.split('').join(' '))}
              style={{ fontFamily: 'monospace', letterSpacing: 2 }}
            >
              {visible.code}
            </Text>
            <Text variant="small" tone="muted">
              {copy.expiresIn(countdown.label)}
            </Text>
          </View>
        ) : shown ? (
          <Text variant="small" tone="muted">
            {copy.expired}
          </Text>
        ) : null}
        {codeError ? <Banner tone="warn" title={codeError} announce /> : null}
        <Button
          size="lg"
          fullWidth
          label={visible ? copy.makeNewCode : copy.makeCode}
          onPress={makeCode}
          busy={busy === 'code'}
        />
      </Card>

      <Card icon="users" title={copy.peopleHeading}>
        {membersError ? (
          <Banner tone="warn" title={copy.membersError} announce />
        ) : memberError ? (
          <Banner tone="warn" title={memberError} announce />
        ) : null}
        {!list && !membersError && <StateView kind="loading" message={copy.loading} />}
        {list?.map((m) => (
          <View key={m.uid} style={{ gap: spacing.xs }}>
            <ListRow
              title={`${m.name}${m.isSelf ? copy.you : ''}`}
              subtitle={copy.memberLine(m.roleLabel, m.idTail)}
            />
            {m.canRemove && (
              <Button
                variant="danger"
                fullWidth
                label={copy.remove(m.name)}
                onPress={() => confirmRemove(m)}
                busy={busy === m.uid}
              />
            )}
          </View>
        ))}
        <Text variant="small" tone="muted">
          {copy.removeNote}
        </Text>
      </Card>

      <ComingLater />

      <Card icon="lock" title={copy.accountHeading}>
        <Text variant="small" tone="muted">
          {copy.signedInAs(me.email ?? copy.emailFallback)}
        </Text>
        <Button variant="secondary" fullWidth label={copy.signOut} onPress={confirmSignOut} />
      </Card>
    </Screen>
  );
}
