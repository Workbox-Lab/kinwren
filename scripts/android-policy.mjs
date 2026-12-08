// Android policy: which permissions each app may declare, and which files must never be tracked.
// Used by validate-android.mjs and tested in android-policy.test.mjs.

const COMMON = [
  'android.permission.INTERNET',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
];

// One list per app. The parent app only reads: it must never get location or foreground-service
// permissions. The child list gains location and foreground-service entries with the location
// feature (not in this version). Add a permission to one app's list, its tests and the data inventory together.
export const ALLOWED_PERMISSIONS = {
  parent: [...COMMON],
  child: [...COMMON],
};

export const APPS = Object.keys(ALLOWED_PERMISSIONS);

// Rejected by name so the failure message says why. Anything else outside the allow-list is also rejected.
const FORBIDDEN = [
  [/RECORD_AUDIO/, 'microphone (ambient listening is a non-goal)'],
  [/CAMERA/, 'camera'],
  [/SMS|MMS/, 'SMS'],
  [/ACCESSIBILITY/, 'accessibility service (Play restricts it; not in this round)'],
  [/VPN/, 'VPN service (not in this round)'],
];

// Forbidden for the parent app by name, so the failure says why.
const FORBIDDEN_FOR_PARENT = [
  [/LOCATION|FOREGROUND_SERVICE/, 'location or foreground service (the parent app only reads)'],
];

/** `app` is 'parent' or 'child'. An unknown app is a mistake in the caller, so it throws. */
export function checkPermissions(permissions, app) {
  const allowed = ALLOWED_PERMISSIONS[app];
  if (!allowed) throw new Error(`Unknown app "${app}". Expected one of: ${APPS.join(', ')}`);
  const problems = [];
  for (const p of permissions) {
    const hit =
      FORBIDDEN.find(([re]) => re.test(p)) ??
      (app === 'parent' ? FORBIDDEN_FOR_PARENT.find(([re]) => re.test(p)) : undefined);
    if (hit) problems.push(`${p}: ${hit[1]} is forbidden in the ${app} app`);
    else if (!allowed.includes(p)) problems.push(`${p}: not in the ${app} allow-list`);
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
