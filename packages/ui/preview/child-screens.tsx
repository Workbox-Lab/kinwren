// Renders one child screen with fixed data, for before/after screenshots. Preview only.
// ?screen=home|sos|check-in|location|pair|about  &scheme=light|dark  &width=360
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, paletteFor, type Scheme } from '../src';
// @ts-expect-error resolved by the build script to the screen files of this checkout or the old one
import Screen from 'screen-under-test';

const q = new URLSearchParams(location.search);
const scheme: Scheme = q.get('scheme') === 'dark' ? 'dark' : 'light';
const width = Number(q.get('width')) || 360;
const legacy = q.get('legacy') === '1';
const personality = q.get('personality') === 'parent' ? 'parent' : 'child';

createRoot(document.getElementById('root')!).render(
  <SafeAreaProvider
    initialMetrics={{
      frame: { x: 0, y: 0, width, height: 740 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    }}
  >
    <ThemeProvider personality={personality} scheme={scheme}>
      <View
        style={{
          width,
          minHeight: 600,
          // The old screens drew on a white page; the new ones sit on the theme background.
          backgroundColor: legacy ? '#ffffff' : paletteFor(scheme, personality).bg,
        }}
      >
        <Screen />
      </View>
    </ThemeProvider>
  </SafeAreaProvider>,
);
