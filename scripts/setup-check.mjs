// Checks that YOUR Firebase project is configured. Fails with a clear message when it is not.
// Not part of `npm run check`: the local check must pass without anyone's credentials.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { javaMajor } from './java.mjs';

const root = resolve(import.meta.dirname, '..');
const problems = [];
const need = (ok, msg) => ok || problems.push(msg);

// Minimal .env reader; real environment variables win.
const envFile = resolve(root, '.env');
const env = { ...process.env };
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) env[m[1]] = m[2];
  }
}

const rc = resolve(root, '.firebaserc');
let projectId;
if (!existsSync(rc)) {
  problems.push(
    '.firebaserc is missing. Copy .firebaserc.example to .firebaserc and set your Firebase project id.',
  );
} else {
  projectId = JSON.parse(readFileSync(rc, 'utf8')).projects?.default;
  need(
    projectId && projectId !== 'your-firebase-project-id',
    '.firebaserc still has the placeholder project id.',
  );
}

const gsPath = resolve(root, env.GOOGLE_SERVICES_JSON || 'google-services.json');
if (!existsSync(gsPath)) {
  problems.push(
    `google-services.json not found at ${gsPath}. Download it from your Firebase project (Project settings > Your apps) or set GOOGLE_SERVICES_JSON.`,
  );
} else {
  try {
    const gs = JSON.parse(readFileSync(gsPath, 'utf8'));
    const packages = (gs.client ?? []).map((c) => c.client_info?.android_client_info?.package_name);
    for (const id of ['org.workboxlab.kinwren.parent', 'org.workboxlab.kinwren.child'])
      need(
        packages.includes(id),
        `google-services.json has no Android app ${id}. Register it in your Firebase project.`,
      );
    if (projectId)
      need(
        gs.project_info?.project_id === projectId,
        `google-services.json project (${gs.project_info?.project_id}) differs from .firebaserc (${projectId}).`,
      );
  } catch {
    problems.push(`${gsPath} is not valid JSON.`);
  }
}

need(javaMajor() >= 21, 'Java 21 or newer is required for the Firebase emulators (rules tests).');

if (problems.length) {
  console.error('Kinwren setup check FAILED:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  console.error('\nSee docs/SETUP.md.');
  process.exit(1);
}
console.log('Setup check passed.');
