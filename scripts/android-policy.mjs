// Android policy: which permissions each app may declare, and which files must never be tracked.
// Used by validate-android.mjs and tested in android-policy.test.mjs.

const COMMON = [
  'android.permission.INTERNET',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
];

// Location sharing runs on the child phone only. Background location and a location foreground
// service need all of these on Android 14 and later (minSdk 26, targetSdk 36 in apps/child).
export const CHILD_LOCATION = [
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_LOCATION',
];

// One list per app. The parent app only reads: it must never get location or foreground-service
// permissions. Add a permission to one app's list, its tests and the data inventory together.
export const ALLOWED_PERMISSIONS = {
  parent: [...COMMON],
  child: [...COMMON, ...CHILD_LOCATION],
};

// What the child app's Expo config must say for the permissions above to be legal to ship.
export const CHILD_LOCATION_REQUIREMENTS = { minSdk: 26, targetSdk: 34 };

/**
 * Checks the child's resolved Expo config for the location disclosure basics: the expo-location
 * plugin with background location and the foreground service on, and SDK levels that support them.
 * Returns problems; an empty list means fine.
 */
export function checkChildLocationConfig(expoConfig) {
  const problems = [];
  const plugins = expoConfig?.plugins ?? [];
  const loc = plugins.find((p) => (Array.isArray(p) ? p[0] : p) === 'expo-location');
  const opts = Array.isArray(loc) ? (loc[1] ?? {}) : {};
  if (!loc) problems.push('expo-location plugin is missing');
  else {
    if (opts.isAndroidBackgroundLocationEnabled !== true)
      problems.push('expo-location: isAndroidBackgroundLocationEnabled must be true');
    if (opts.isAndroidForegroundServiceEnabled !== true)
      problems.push('expo-location: isAndroidForegroundServiceEnabled must be true');
  }
  const build = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')?.[1]
    ?.android;
  if (!build || build.minSdkVersion < CHILD_LOCATION_REQUIREMENTS.minSdk)
    problems.push(`minSdkVersion must be at least ${CHILD_LOCATION_REQUIREMENTS.minSdk}`);
  if (!build || build.targetSdkVersion < CHILD_LOCATION_REQUIREMENTS.targetSdk)
    problems.push(`targetSdkVersion must be at least ${CHILD_LOCATION_REQUIREMENTS.targetSdk}`);
  return problems;
}

/** The parent app must not use the location plugin or any location library. */
export function checkParentHasNoLocation(expoConfig) {
  const names = (expoConfig?.plugins ?? []).map((p) => (Array.isArray(p) ? p[0] : p));
  return names
    .filter((n) => /location|task-manager/.test(n))
    .map((n) => `parent app plugin ${n} is not allowed`);
}

/**
 * The parent app must create the notification channel that SOS and pick-up pushes name
 * (SIGNAL.channelId, apps/parent/plugins/withSosChannel.js). Checks the prebuilt MainApplication.
 */
export function checkSosChannel(mainApplicationSource, channelId) {
  const problems = [];
  if (!mainApplicationSource.includes(`"${channelId}"`))
    problems.push(`MainApplication does not create the notification channel "${channelId}"`);
  if (!/IMPORTANCE_HIGH/.test(mainApplicationSource))
    problems.push('the SOS notification channel is not created with IMPORTANCE_HIGH');
  return problems;
}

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
