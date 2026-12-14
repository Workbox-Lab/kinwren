// Builds the child-screen preview for one screen. Usage:
//   node preview/build-screens.mjs after <screen-file> <out-name>
//   node preview/build-screens.mjs before <screen-file> <out-name>   (screens from git: BEFORE_REF)
// "before" reads the old screen files from git (default: the commit before the redesign) into
// preview/dist/before-src, so nothing old is kept in the tree. Output is gitignored.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const require = createRequire(import.meta.url);
const [mode, screenFile, outName] = process.argv.slice(2);
const dist = join(here, 'dist');
mkdirSync(dist, { recursive: true });

// The old transparency card was removed from the tree; the mock of @kinwren/shared still exports
// it (the old child Home needs it), so it always comes from git, at the commit that had it.
const ref = process.env.BEFORE_REF ?? 'de89579';
const oldDir = join(dist, 'before-src');
const oldCard = 'packages/shared/src/TransparencyCard.tsx';
mkdirSync(dirname(join(oldDir, oldCard)), { recursive: true });
for (const f of ['TransparencyCard.tsx', 'ui.tsx', 'capabilities.ts', 'schema.ts']) {
  writeFileSync(
    join(oldDir, 'packages/shared/src', f),
    execFileSync('git', ['show', `de89579:packages/shared/src/${f}`], { cwd: root }),
  );
}
let screenPath = join(root, screenFile);
let signalCardPath = join(root, 'apps/child/src/SignalCard.tsx');
if (mode === 'before') {
  const out = oldDir;
  for (const f of [screenFile, 'apps/child/src/SignalCard.tsx']) {
    mkdirSync(dirname(join(out, f)), { recursive: true });
    writeFileSync(join(out, f), execFileSync('git', ['show', `${ref}:${f}`], { cwd: root }));
  }
  screenPath = join(out, screenFile);
  for (const f of ['apps/parent/src/ComingLater.tsx']) {
    mkdirSync(dirname(join(out, f)), { recursive: true });
    writeFileSync(join(out, f), execFileSync('git', ['show', `${ref}:${f}`], { cwd: root }));
  }
  signalCardPath = join(out, 'apps/child/src/SignalCard.tsx');
}

const mock = (f) => join(here, 'mocks', f);
const dir = (m) => dirname(require.resolve(`${m}/package.json`));
// One copy of React for the screens (in apps/) and the components (in packages/).
const alias = {
  react: dir('react'),
  'react-dom': dir('react-dom'),
  'react-native': 'react-native-web',
  'react-native-svg': join(dirname(require.resolve('react-native-svg/package.json')), 'lib/module/index.js'),
  'react-native-safe-area-context': join(
    dirname(require.resolve('react-native-safe-area-context/package.json')),
    'lib/module/index.js',
  ),
  '@react-native/assets-registry/registry': join(here, '../test/assetsRegistry.ts'),
  'react-native/Libraries/Utilities/codegenNativeComponent': join(here, '../test/codegenNativeComponent.ts'),
  '@kinwren/shared': mock('shared.ts'),
  '@kinwren/ui': join(here, '../src/index.ts'),
  'screen-under-test': screenPath,
  'expo-router': mock('app.tsx'),
};

await build({
  entryPoints: [join(here, 'child-screens.tsx')],
  outfile: join(dist, `${outName}.js`),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  alias,
  resolveExtensions: ['.web.js', '.web.ts', '.web.tsx', '.tsx', '.ts', '.js', '.json'],
  define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true', global: 'window' },
  logLevel: 'warning',
  plugins: [
    {
      name: 'preview-mocks',
      setup(b) {
        b.onResolve({ filter: /fabric\/NativeSvgSoundModule$/ }, () => ({
          path: join(here, '../test/nativeSoundModule.ts'),
        }));
        // The apps' own hooks and the SignalCard wrapper (new or old, by mode).
        b.onResolve({ filter: /\/src\/(signals|useSignals|useLocationSharing|useMonitoringState)$/ }, () => ({
          path: mock('app.tsx'),
        }));
        b.onResolve({ filter: /\/src\/(useFamilyData|useNotifications)$/ }, () => ({
          path: mock('parent.tsx'),
        }));
        b.onResolve({ filter: /\/src\/ComingLater$/ }, () => ({
          path:
            mode === 'before'
              ? join(oldDir, 'apps/parent/src/ComingLater.tsx')
              : join(root, 'apps/parent/src/ComingLater.tsx'),
        }));
        b.onResolve({ filter: /shared\/src\/ui$/ }, () => ({
          path: join(oldDir, 'packages/shared/src/ui.tsx'),
        }));
        b.onResolve({ filter: /shared\/src\/TransparencyCard$/ }, () => ({
          path: join(oldDir, oldCard),
        }));
        b.onResolve({ filter: /\/src\/SignalCard$/ }, () => ({ path: signalCardPath }));
      },
    },
  ],
});
writeFileSync(
  join(dist, `${outName}.html`),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;padding:0}body{font-family:Roboto,system-ui,sans-serif}#root{display:flex}</style></head>
<body><div id="root"></div><script src="${outName}.js"></script></body></html>`,
);
console.log(`${mode} ${outName}`);
