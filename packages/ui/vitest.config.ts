import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Component tests run under react-native-web in a DOM (jsdom), not on a phone. Layout is not
// computed in jsdom, so size rules are asserted on style props, never on measured size.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // Their CommonJS entry loads the native build, which Node cannot read. The ESM build lets
      // Vite pick the .web files.
      { find: /^react-native-svg$/, replacement: 'react-native-svg/lib/module/index.js' },
      {
        find: /^react-native-safe-area-context$/,
        replacement: 'react-native-safe-area-context/lib/module/index.js',
      },
      {
        find: '@react-native/assets-registry/registry',
        replacement: fileURLToPath(new URL('./test/assetsRegistry.ts', import.meta.url)),
      },
      {
        find: 'react-native/Libraries/Utilities/codegenNativeComponent',
        replacement: fileURLToPath(new URL('./test/codegenNativeComponent.ts', import.meta.url)),
      },
    ],
    extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    server: { deps: { inline: true } },
  },
});
