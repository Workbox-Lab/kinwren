import {
  Button,
  ErrorText,
  Screen,
  TextField,
  colors,
  friendlyError,
  sendResetEmail,
  signInWithEmail,
  signUpWithEmail,
  validateAuthForm,
  type AuthMode,
} from '@kinwren/shared';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text } from 'react-native';

const TITLES: Record<AuthMode, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Create a parent account',
  reset: 'Reset your password',
};

export default function SignInScreen() {
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchTo = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
  };

  async function submit() {
    const problem = validateAuthForm({ mode, email, password });
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'sign-up') await signUpWithEmail(email, password);
      else if (mode === 'sign-in') await signInWithEmail(email, password);
      else {
        try {
          await sendResetEmail(email);
        } catch (e) {
          // An unknown address must look the same as a known one.
          if (!(e as { code?: string }).code?.endsWith('user-not-found')) throw e;
        }
        setNotice(
          'If an account exists for this email, a reset link is on its way. Check your spam folder too.',
        );
      }
      // Signing in or up changes the Auth state; the root layout then shows the next screen.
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
            {TITLES[mode]}
          </Text>
          <Text style={styles.note}>
            Kinwren parent accounts use an email address and a password. The email stays with the
            sign-in service. It is not saved in your family data.
          </Text>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
          />
          {mode !== 'reset' && (
            <TextField
              label={mode === 'sign-up' ? 'Password (at least 8 characters)' : 'Password'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
              textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
            />
          )}
          <ErrorText>{error}</ErrorText>
          {notice && <Text style={styles.note}>{notice}</Text>}
          <Button
            label={mode === 'reset' ? 'Send reset link' : TITLES[mode]}
            onPress={submit}
            busy={busy}
          />
          {mode !== 'sign-in' && (
            <Button label="Back to sign in" kind="secondary" onPress={() => switchTo('sign-in')} />
          )}
          {mode === 'sign-in' && (
            <>
              <Button
                label="Create a parent account"
                kind="secondary"
                onPress={() => switchTo('sign-up')}
              />
              <Button label="Forgot password" kind="secondary" onPress={() => switchTo('reset')} />
            </>
          )}
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '700', color: colors.ink, marginTop: 24 },
  note: { fontSize: 14, color: colors.muted, lineHeight: 20 },
});
