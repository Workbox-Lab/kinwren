import {
  CHILD_COPY,
  PAIRING_NOTICE,
  cleanCodeInput,
  pairingGroups,
  redeemPairingCode,
  setFamilySession,
  submitPairing,
} from '@kinwren/shared';
import { Banner, Button, Card, Screen, Text, TextField } from '@kinwren/ui';
import { useState } from 'react';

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
    const groups = pairingGroups(PAIRING_NOTICE.lines);
    return (
      <Screen>
        {/* No wording changed. The accept button is the last thing on the page, so reaching it
            means scrolling past the whole notice. */}
        <Card icon="shield" title={PAIRING_NOTICE.title}>
          {groups.main.map((line) => (
            <Text key={line}>{line}</Text>
          ))}
        </Card>
        <Card tone="warn" icon="info">
          {groups.trust.map((line) => (
            <Text key={line} variant="bodyStrong">
              {line}
            </Text>
          ))}
        </Card>
        <Button
          size="lg"
          fullWidth
          label={PAIRING_NOTICE.accept}
          onPress={() => setStep('entry')}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <TextField
        label={CHILD_COPY.pair.nameLabel}
        value={displayName}
        onChangeText={setDisplayName}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={60}
        autoComplete="off"
        importantForAutofill="no"
      />
      <TextField
        label={CHILD_COPY.pair.codeLabel}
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
      {error ? <Banner tone="warn" title={error} announce /> : null}
      <Button
        size="lg"
        fullWidth
        label={CHILD_COPY.pair.join}
        busy={busy}
        onPress={() => void send()}
      />
      <Button
        variant="quiet"
        fullWidth
        label={CHILD_COPY.pair.readAgain}
        onPress={() => setStep('notice')}
      />
    </Screen>
  );
}
