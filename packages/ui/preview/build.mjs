// Builds the gallery into preview/dist (gitignored). Run: npm run preview -w @kinwren/ui
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const dist = join(here, 'dist');
mkdirSync(dist, { recursive: true });

// Same substitutions as vitest.config.ts: react-native becomes react-native-web, and two native
// libraries use their ESM build so the .web files are picked.
const alias = {
  'react-native': 'react-native-web',
  'react-native-svg': join(dirname(require.resolve('react-native-svg/package.json')), 'lib/module/index.js'),
  'react-native-safe-area-context': join(
    dirname(require.resolve('react-native-safe-area-context/package.json')),
    'lib/module/index.js',
  ),
  '@react-native/assets-registry/registry': join(here, '../test/assetsRegistry.ts'),
  'react-native/Libraries/Utilities/codegenNativeComponent': join(here, '../test/codegenNativeComponent.ts'),
};

await build({
  entryPoints: [join(here, 'gallery.tsx')],
  outfile: join(dist, 'gallery.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  alias,
  plugins: [
    {
      // react-native-svg requires its native sound module lazily; there is none in a browser.
      name: 'stub-native-sound',
      setup(b) {
        b.onResolve({ filter: /fabric\/NativeSvgSoundModule$/ }, () => ({
          path: join(here, '../test/nativeSoundModule.ts'),
        }));
      },
    },
  ],
  resolveExtensions: ['.web.js', '.web.ts', '.web.tsx', '.tsx', '.ts', '.js', '.json'],
  define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true', global: 'window' },
  logLevel: 'warning',
});

writeFileSync(
  join(dist, 'index.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;padding:0}body{font-family:Roboto,system-ui,sans-serif}#root{display:flex}</style></head>
<body><div id="root"></div><script src="gallery.js"></script></body></html>`,
);
console.log(`Gallery built: ${join(dist, 'index.html')}`);
