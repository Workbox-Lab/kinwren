// Validates Android configuration without needing any Firebase credentials.
//   node scripts/validate-android.mjs              static checks on the resolved Expo config
//   node scripts/validate-android.mjs --prebuild   also runs `expo prebuild` with a throwaway
//                                                  google-services.json and checks the manifest
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  checkChildLocationConfig,
  checkParentHasNoLocation,
  checkSosChannel,
  checkPermissions,
  findTrackedSecrets,
  parseManifestPermissions,
} from './android-policy.mjs';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const SOS_CHANNEL_ID = require(join(root, 'apps/parent/plugins/withSosChannel.js')).CHANNEL_ID;
const prebuild = process.argv.includes('--prebuild');
const apps = { parent: 'org.workboxlab.kinwren.parent', child: 'org.workboxlab.kinwren.child' };
const failures = [];
const fail = (msg) => failures.push(msg);

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');
for (const f of findTrackedSecrets(tracked.filter(Boolean)))
  fail(`tracked secret or credential file: ${f}`);

const run = (cmd, args, opts) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

function resolvedConfig(dir) {
  const env = { ...process.env };
  delete env.GOOGLE_SERVICES_JSON;
  return JSON.parse(run('npx', ['expo', 'config', '--json'], { cwd: dir, env })) ?? {};
}

const dummy = mkdtempSync(join(tmpdir(), 'kinwren-gs-'));
const dummyFile = join(dummy, 'google-services.json');

try {
  for (const [name, id] of Object.entries(apps)) {
    const dir = join(root, 'apps', name);
    const exp = resolvedConfig(dir);
    if (JSON.stringify(exp.platforms) !== '["android"]')
      fail(`${name}: platforms must be ["android"]`);
    if (exp.ios) fail(`${name}: ios config must not exist`);
    if (exp.android?.package !== id) fail(`${name}: android.package must be ${id}`);
    // Plugins can add a permission to the resolved config that blockedPermissions then removes
    // from the manifest (tools:node="remove"). The prebuild check below looks at the real manifest.
    const blocked = exp.android?.blockedPermissions ?? [];
    const declared = (exp.android?.permissions ?? []).filter((p) => !blocked.includes(p));
    console.log(`${name} config permissions: ${declared.join(', ') || '(none)'}`);
    for (const p of checkPermissions(declared, name)) fail(`${name}: ${p}`);
    const configProblems =
      name === 'child' ? checkChildLocationConfig(exp) : checkParentHasNoLocation(exp);
    for (const p of configProblems) fail(`${name}: ${p}`);

    if (prebuild) {
      writeFileSync(
        dummyFile,
        JSON.stringify({
          project_info: { project_number: '1', project_id: 'demo-kinwren' },
          client: [
            {
              client_info: {
                mobilesdk_app_id: '1:1:android:1',
                android_client_info: { package_name: id },
              },
              api_key: [{ current_key: 'dummy' }],
            },
          ],
          configuration_version: '1',
        }),
      );
      run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install', '--clean'], {
        cwd: dir,
        env: { ...process.env, CI: '1', GOOGLE_SERVICES_JSON: dummyFile },
      });
      const manifest = join(dir, 'android/app/src/main/AndroidManifest.xml');
      if (!existsSync(manifest)) fail(`${name}: prebuild produced no AndroidManifest.xml`);
      else {
        const requested = parseManifestPermissions(readFileSync(manifest, 'utf8'));
        console.log(`${name} manifest permissions: ${requested.join(', ') || '(none)'}`);
        for (const p of checkPermissions(requested, name)) fail(`${name} manifest: ${p}`);
      }
      if (name === 'parent') {
        const main = join(dir, 'android/app/src/main/java', ...id.split('.'), 'MainApplication.kt');
        if (!existsSync(main)) fail('parent: prebuild produced no MainApplication.kt');
        else
          for (const p of checkSosChannel(readFileSync(main, 'utf8'), SOS_CHANNEL_ID))
            fail(`parent: ${p}`);
      }
      if (name === 'child') {
        // The service type is declared by the expo-location library manifest and merged by Gradle,
        // so it is not in the prebuilt app manifest. Check the library declares it.
        const lib = join(root, 'node_modules/expo-location/android/src/main/AndroidManifest.xml');
        if (!existsSync(lib) || !/foregroundServiceType="location"/.test(readFileSync(lib, 'utf8')))
          fail('child: expo-location does not declare a location foreground service type');
      }
      rmSync(join(dir, 'android'), { recursive: true, force: true }); // generated and git-ignored
    }
    console.log(`ok  ${name} (${id})${prebuild ? ' + prebuild manifest' : ''}`);
  }
} catch (error) {
  fail(`command failed: ${error.stderr || error.message}`);
} finally {
  rmSync(dummy, { recursive: true, force: true });
}

if (failures.length) {
  console.error('\nAndroid validation FAILED:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
console.log('Android validation passed.');
if (!prebuild)
  console.log('(Run `npm run prebuild:check` to also generate and inspect the native manifest.)');
