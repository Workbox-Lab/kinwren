import {
  Button,
  EmptyState,
  ErrorText,
  PAIRING_NOTICE,
  colors,
  Screen,
  TextField,
  cleanCodeInput,
  redeemPairingCode,
  setFamilySession,
  submitPairing,
} from '@kinwren/shared';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

/**
 * Child entry. Step 1 is the notice, step 2 is name and code. All typed values live in this
 * component only: leaving the screen (or a successful pairing, which swaps the route) drops them.
 * Nothing here is logged or written to storage.
 */
export default function PairScreen() {
  const [step, setStep] = useState<'notice' | 'entry'>('notice');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await submitPairing(
      { displayName, code },
      {
        redeem: redeemPairingCode,
        saveFamilyId: (id) => setFamilySession(id, { saveFirst: true }),
      },
    );
    setBusy(false);
    if (result.ok) setCode('');
    // On failure the name and code stay as typed so a typo can be fixed.
    else setError(result.message);
  }

  if (step === 'notice') {
    return (
      <ScrollView>
        <Screen>
          <EmptyState title={PAIRING_NOTICE.title} body={PAIRING_NOTICE.lines[0]}>
            {PAIRING_NOTICE.lines.slice(1).map((line) => (
              <Text key={line} style={{ marginTop: 8, color: colors.ink }}>
                {line}
              </Text>
            ))}
          </EmptyState>
          <Button label={PAIRING_NOTICE.accept} onPress={() => setStep('entry')} />
        </Screen>
      </ScrollView>
    );
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <Screen>
        <TextField
          label="Your name (your parents will see it)"
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={60}
          autoComplete="off"
          importantForAutofill="no"
        />
        <TextField
          label="Code from a parent"
          value={code}
          // Pasted text is cleaned of spaces and dashes; lower case is accepted and shown upper.
          onChangeText={(t) => setCode(cleanCodeInput(t))}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          spellCheck={false}
          maxLength={40}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Join the family" busy={busy} onPress={() => void send()} />
        <Button label="Read the notice again" kind="secondary" onPress={() => setStep('notice')} />
      </Screen>
    </ScrollView>
  );
}
