import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import childConfig from '../../../apps/child/app.config';
import parentConfig from '../../../apps/parent/app.config';
import {
  CHILD_EXTRA_ROUTES,
  CHILD_TABS,
  PARENT_EXTRA_ROUTES,
  PARENT_TABS,
} from '../../ui/src/shell';
import { forbiddenIn } from './signalCopy';
import { SHELL_COPY } from './shellCopy';

// Guards for the app shell (design PR 2). Read from the source because nothing here can run on a
// phone: each test fails when the thing it guards is broken.
const ROOT = resolve(__dirname, '../../..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const APPS = [
  { app: 'child', tabs: CHILD_TABS, extra: CHILD_EXTRA_ROUTES },
  { app: 'parent', tabs: PARENT_TABS, extra: PARENT_EXTRA_ROUTES },
] as const;

describe.each(APPS)('$app app: routes and files', ({ app, tabs, extra }) => {
  it('has a file for every tab under app/(tabs) and for every extra screen under app/', () => {
    for (const t of tabs)
      expect(existsSync(join(ROOT, `apps/${app}/app/(tabs)/${t.route}.tsx`)), t.route).toBe(true);
    for (const r of extra) {
      expect(existsSync(join(ROOT, `apps/${app}/app/${r.route}.tsx`)), r.route).toBe(true);
      // Not left behind as a tab file: a second file would make a second route.
      expect(existsSync(join(ROOT, `apps/${app}/app/(tabs)/${r.route}.tsx`)), r.route).toBe(false);
    }
  });

  it('gives every route a label in the scanned copy', () => {
    for (const r of [...tabs, ...extra]) expect(SHELL_COPY.tabs[r.route], r.route).toBeTruthy();
  });

  it('does not use hidden tabs (Expo Router 58 sends a focused hidden tab back to the first tab)', () => {
    expect(strip(read(`apps/${app}/app/(tabs)/_layout.tsx`))).not.toMatch(
      /href:\s*null|hidden:\s*true/,
    );
  });

  it('registers the extra screens in the root stack, inside the signed-in guard, with a header', () => {
    const root = strip(read(`apps/${app}/app/_layout.tsx`));
    const guard = root.indexOf(
      app === 'child' ? "guard={route === 'paired'}" : "guard={route === 'app'}",
    );
    const list = root.indexOf(
      app === 'child' ? 'CHILD_EXTRA_ROUTES.map' : 'PARENT_EXTRA_ROUTES.map',
    );
    expect(guard).toBeGreaterThan(-1);
    expect(list).toBeGreaterThan(guard);
    expect(root.slice(list)).toMatch(/headerShown:\s*true/);
  });

  it('wraps the app in a theme that follows the phone (no fixed scheme)', () => {
    const root = strip(read(`apps/${app}/app/_layout.tsx`));
    expect(root).toMatch(new RegExp(`<ThemeProvider personality="${app}">`));
    expect(root).not.toMatch(/<ThemeProvider[^>]*scheme=/);
    expect(root).toContain('SystemUI.setBackgroundColorAsync');
  });
});

describe('child: location sharing stays reachable', () => {
  it('About opens Location, Screen time and Chat', () => {
    const about = strip(read('apps/child/app/(tabs)/about.tsx'));
    for (const r of CHILD_EXTRA_ROUTES) expect(about).toContain(`router.navigate('/${r.route}')`);
  });
  it('the Location screen still holds the notice and permission steps', () => {
    const loc = read('apps/child/app/location.tsx');
    expect(loc).toContain('DISCLOSURE');
    expect(loc).toContain('useLocationSharing');
  });
});

describe('parent: Coming later rows and the Alerts dot', () => {
  it('Family shows the Coming later block and it opens Controls and Activity', () => {
    expect(strip(read('apps/parent/app/(tabs)/family.tsx'))).toContain('<ComingLater />');
    const rows = strip(read('apps/parent/src/ComingLater.tsx'));
    for (const r of PARENT_EXTRA_ROUTES) expect(rows).toContain(`router.navigate('/${r.route}')`);
  });
  it('only the Alerts tab gets the dot, and only through alertsDot', () => {
    const shell = strip(read('apps/parent/src/shell.tsx'));
    expect(shell).toMatch(/dot:\s*t\.route === 'alerts' && alertsDot\(/);
    expect(strip(read('apps/parent/app/(tabs)/_layout.tsx'))).toContain(
      'alertsOpenSos={openSos > 0}',
    );
  });
  it('the dot reads open SOS only (watchOpenSos), not every alert', () => {
    const hook = strip(read('apps/parent/src/useFamilyData.ts'));
    const body = hook.slice(hook.indexOf('export function useOpenSosCount'));
    expect(body.slice(0, body.indexOf('export function useMembers'))).toContain('watchOpenSos(');
  });
});

describe('stale "not built yet" text is gone from Map and Places', () => {
  it.each(['map', 'places'])('%s does not say the sign-in screens are not built', (name) => {
    const text = strip(read(`apps/parent/app/(tabs)/${name}.tsx`));
    expect(text).not.toMatch(/not built yet/i);
    expect(text).not.toMatch(/sign-in and family screens/i);
  });
});

describe('dark mode wiring and permissions', () => {
  it.each([
    ['child', childConfig],
    ['parent', parentConfig],
  ])('%s app follows the phone setting', (_n, config) => {
    expect(config.userInterfaceStyle).toBe('automatic');
  });
  it('declares no new permission', () => {
    expect(childConfig.android?.permissions).toEqual([
      'android.permission.INTERNET',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_LOCATION',
    ]);
    expect(parentConfig.android?.permissions).toEqual([
      'android.permission.INTERNET',
      'android.permission.POST_NOTIFICATIONS',
    ]);
  });
  it('pages not yet rebuilt keep a white scene and a dark status bar so their dark text stays readable', () => {
    for (const app of ['child', 'parent']) {
      const root = strip(read(`apps/${app}/app/_layout.tsx`));
      expect(root).toContain('contentStyle: { backgroundColor: LEGACY_SCENE_BACKGROUND }');
      expect(root).toMatch(/StatusBar style=\{route === '(unpaired|app)' \? /);
    }
    expect(strip(read('apps/child/src/shell.tsx'))).toContain("['home', 'check-in', 'sos']");
    // The parent list too: empty, it would put a dark scene behind dark text on four screens.
    expect(strip(read('apps/parent/src/shell.tsx'))).toContain(
      "['map', 'alerts', 'places', 'family']",
    );
  });
});

describe('SOS stays as it was', () => {
  it('the SOS tab only navigates: the tab bar adapter calls navigateToTab and nothing else', () => {
    const shell = strip(read('apps/child/src/shell.tsx'));
    expect(shell).toContain('onPress: () => navigateToTab(route.key)');
    expect(shell).not.toMatch(/enqueue|sendSignal|armStep|pressSignal/);
  });
  it('the shell words contain no forbidden phrase', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(SHELL_COPY);
    expect(all.length).toBeGreaterThan(30);
    expect(all.flatMap((s) => forbiddenIn(s))).toEqual([]);
  });
});

// A TextInput with no colour takes the Android theme's text colour, which is light in dark mode
// (userInterfaceStyle is automatic), on a legacy page that stays white. So every TextInput in a
// screen that is not on the design system needs an explicit text colour and a placeholder colour.
function listFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? listFiles(`${dir}/${d.name}`)
      : d.name.endsWith('.tsx') && !d.name.includes('.test.')
        ? [`${dir}/${d.name}`]
        : [],
  );
}

/** Problems with TextInput elements in one file's source: names the element and what is missing. */
export function textInputProblems(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const colored = new Set<string>();
  const out: string[] = [];
  const inputs: ts.JsxOpeningLikeElement[] = [];
  const walk = (n: ts.Node) => {
    // StyleSheet.create({ name: { ..., color: ... } })
    if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer)) {
      const hasColor = n.initializer.properties.some(
        (p) => ts.isPropertyAssignment(p) && p.name.getText() === 'color',
      );
      if (hasColor) colored.add(n.name.getText());
    }
    if (
      (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) &&
      n.tagName.getText() === 'TextInput'
    ) {
      inputs.push(n);
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  for (const el of inputs) {
    const attrs = el.attributes.properties.filter(ts.isJsxAttribute);
    const style = attrs.find((a) => a.name.getText() === 'style')?.initializer?.getText() ?? '';
    const styleOk =
      /\bcolor\s*:/.test(style) ||
      [...colored].some((name) => new RegExp(`styles\\.${name}\\b`).test(style));
    const placeholder = attrs.some((a) => a.name.getText() === 'placeholderTextColor');
    // A spread ({...input}) may carry them; the shared TextField sets both before the spread.
    if (!styleOk) out.push(`${file}: TextInput without a text colour (${style || 'no style'})`);
    if (!placeholder) out.push(`${file}: TextInput without placeholderTextColor`);
  }
  return out;
}

describe('legacy screens: every TextInput has a text colour (dark mode)', () => {
  const files = [
    ...['child', 'parent'].flatMap((a) => [
      ...listFiles(`apps/${a}/app`),
      ...listFiles(`apps/${a}/src`),
    ]),
    'packages/shared/src/ui.tsx',
  ];
  it('finds the Places form and the shared TextField', () => {
    const withInputs = files.filter((f) => read(f).includes('<TextInput'));
    expect(withInputs).toContain('apps/parent/app/(tabs)/places.tsx');
    expect(withInputs).toContain('packages/shared/src/ui.tsx');
  });
  it.each(files.filter((f) => read(f).includes('<TextInput')))('%s', (f) => {
    expect(textInputProblems(f, read(f))).toEqual([]);
  });
  it('the check catches a TextInput with no colour', () => {
    const bad =
      'const s = StyleSheet.create({ input: { padding: 1 } }); const a = <TextInput style={s.input} />;';
    expect(textInputProblems('x.tsx', bad).length).toBe(2);
    const good =
      'const styles = StyleSheet.create({ input: { color: \'#000\' } }); const a = <TextInput style={styles.input} placeholderTextColor="#555" />;';
    expect(textInputProblems('x.tsx', good)).toEqual([]);
  });
});
