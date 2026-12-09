// Fires one test SOS, pick-up or I'm OK for a child in YOUR OWN Firebase project, so a person can
// watch a real parent phone show the heads-up, tap it through to the Alerts tab and acknowledge it
// before the child button exists (Round 4a). Not shipped in either app.
//
//   npm run build --workspace @kinwren/functions
//   node scripts/fire-test-sos.mjs --project <projectId> --family <familyId> --child <childUid>
//        [--kind sos|pickup|ok] [--confirm]
//
// It runs the same sendSignal code the deployed callable runs (functions/lib/signals.js), as the
// child, so the stored records, the push and the rules behave exactly like a real press.
// Without --confirm it only prints what it would do. It WRITES a real alert into the family you
// name (kept 30 days, 7 for ok) and pushes to that family's parent phones: use a test family.
//   Real project: needs Application Default Credentials for that project
//                 (gcloud auth application-default login, or GOOGLE_APPLICATION_CREDENTIALS).
//   Emulator:     set FIRESTORE_EMULATOR_HOST; the push is printed instead of sent (FCM has no emulator).
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

const { values } = parseArgs({
  options: {
    project: { type: 'string' },
    family: { type: 'string' },
    child: { type: 'string' },
    kind: { type: 'string', default: 'sos' },
    confirm: { type: 'boolean', default: false },
  },
});
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!values.project || !values.family || !values.child) {
  fail(
    'Usage: node scripts/fire-test-sos.mjs --project <id> --family <familyId> --child <childUid> [--kind sos|pickup|ok] [--confirm]',
  );
}
if (!['sos', 'pickup', 'ok'].includes(values.kind)) fail('--kind must be sos, pickup or ok.');
const built = resolve(root, 'functions/lib/signals.js');
if (!existsSync(built)) fail('Build first: npm run build --workspace @kinwren/functions');

const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
console.log(
  `${values.confirm ? 'Firing' : 'Would fire'} a test ${values.kind} as child ${values.child} in family ${values.family}`,
);
console.log(
  `  project: ${values.project}${emulator ? ' (Firestore emulator, push printed only)' : ' (REAL project)'}`,
);
if (!values.confirm) {
  console.log('Dry run. Add --confirm to write the alert and push to the parent phones.');
  process.exit(0);
}

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { sendSignal } = require(built);

initializeApp({ projectId: values.project });
const messaging = emulator
  ? {
      async sendEachForMulticast(message) {
        console.log('Push that would be sent:', JSON.stringify(message, null, 2));
        return { responses: message.tokens.map(() => ({ success: true })) };
      },
    }
  : getMessaging();

const now = Date.now();
const id = `test-${randomBytes(9).toString('hex')}`;
try {
  const result = await sendSignal(
    getFirestore(),
    messaging,
    values.child,
    { familyId: values.family, id, kind: values.kind, pressedAt: now },
    now,
  );
  console.log('\nResult:', result);
  console.log(`Alert document: families/${values.family}/alerts/sig_${values.child}_${id}`);
  console.log(
    result.pushAttempted
      ? '\nFCM accepted the push for at least one parent phone. Now on that phone: see the heads-up, tap it (Alerts tab opens), press "A parent has seen this". Record what you saw in docs/TEST-PLAN-ANDROID.md section 4a.'
      : values.kind === 'ok'
        ? "\nI'm OK is stored and shown in Alerts, never pushed."
        : '\nNo push was accepted. The alert is stored: open the parent app Alerts tab. Check the parent phone has signed in and allowed notifications (a device token record must exist).',
  );
} catch (error) {
  fail(`Failed: ${error.code ?? ''} ${error.message}`);
}
