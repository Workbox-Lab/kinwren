// Round 1 Android policy: which permissions an app may declare, and which files must never be tracked.
// Used by validate-android.mjs and tested in android-policy.test.mjs.

export const ALLOWED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
];

// Rejected by name so the failure message says why. Anything else outside the allow-list is also rejected.
const FORBIDDEN = [
  [/RECORD_AUDIO/, 'microphone (ambient listening is a non-goal)'],
  [/CAMERA/, 'camera'],
  [/SMS|MMS/, 'SMS'],
  [/ACCESSIBILITY/, 'accessibility service (Play restricts it; not in this round)'],
  [/VPN/, 'VPN service (not in this round)'],
];

export function checkPermissions(permissions) {
  const problems = [];
  for (const p of permissions) {
    const hit = FORBIDDEN.find(([re]) => re.test(p));
    if (hit) problems.push(`${p}: ${hit[1]} is forbidden in this round`);
    else if (!ALLOWED_PERMISSIONS.includes(p)) problems.push(`${p}: not in the allow-list`);
  }
  return problems;
}

/** Permissions a manifest asks for. Entries marked tools:node="remove" are removals, not requests. */
export function parseManifestPermissions(xml) {
  const out = [];
  for (const m of xml.matchAll(/<uses-permission(?:-sdk-23)?\b([^>]*)>/g)) {
    const attrs = m[1] ?? '';
    if (/tools:node="remove"/.test(attrs)) continue;
    const name = /android:name="([^"]+)"/.exec(attrs)?.[1];
    if (name) out.push(name);
  }
  return out;
}

const SECRET_PATTERNS = [
  /(^|\/)google-services\.json$/,
  /(^|\/)GoogleService-Info\.plist$/,
  /(^|\/)service-account[^/]*\.json$/,
  /-adminsdk-[^/]*\.json$/,
  /\.(pem|key|jks|keystore)$/,
  /(^|\/)\.env(\.(?!example$)[^/]+)?$/,
  /(^|\/)\.firebaserc$/,
];

export function findTrackedSecrets(files) {
  return files.filter((f) => SECRET_PATTERNS.some((re) => re.test(f)));
}
