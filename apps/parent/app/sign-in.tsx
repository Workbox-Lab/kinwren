import {
  PARENT_COPY,
  friendlyError,
  sendResetEmail,
  signInWithEmail,
  signUpWithEmail,
  validateAuthForm,
  type AuthMode,
} from '@kinwren/shared';
import { Banner, Button, Screen, Text, TextField } from '@kinwren/ui';
import { useState } from 'react';

export default function SignInScreen() {
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = PARENT_COPY.auth;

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
        setNotice(copy.resetNotice);
      }
      // Signing in or up changes the Auth state; the root layout then shows the next screen.
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={copy.titles[mode]}>
      <Text tone="muted">{copy.privacy}</Text>
      <TextField
        label={copy.email}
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
          label={mode === 'sign-up' ? copy.newPassword : copy.password}
          value={password}
          onChangeText={setPassword}
          secure
          showLabel={copy.showPassword}
          hideLabel={copy.hidePassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
          textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
        />
      )}
      {error ? <Banner tone="warn" title={error} announce /> : null}
      {notice ? <Banner tone="info" title={notice} announce /> : null}
      <Button
        size="lg"
        fullWidth
        label={mode === 'reset' ? copy.sendReset : copy.titles[mode]!}
        onPress={submit}
        busy={busy}
      />
      {mode !== 'sign-in' && (
        <Button
          variant="quiet"
          fullWidth
          label={copy.backToSignIn}
          onPress={() => switchTo('sign-in')}
        />
      )}
      {mode === 'sign-in' && (
        <>
          <Button
            variant="secondary"
            fullWidth
            label={copy.createAccount}
            onPress={() => switchTo('sign-up')}
          />
          <Button variant="quiet" fullWidth label={copy.forgot} onPress={() => switchTo('reset')} />
        </>
      )}
    </Screen>
  );
}
