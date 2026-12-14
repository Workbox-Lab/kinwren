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
import { CHILD_COPY } from './childCopy';
import { PARENT_COPY } from './parentCopy';
import { PLACES } from './schema';
import { nextStep } from './locationSharing';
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
  it('the parent app has no legacy white scene left either: every screen is on the design system', () => {
    const shell = strip(read('apps/parent/src/shell.tsx'));
    expect(shell).not.toMatch(/LEGACY/);
    expect(shell).toContain('backgroundColor: theme.colors.bg');
    const root = strip(read('apps/parent/app/_layout.tsx'));
    expect(root).not.toMatch(/LEGACY/);
    expect(root).toContain('contentStyle: { backgroundColor: theme.colors.bg }');
    expect(root).toContain('<StatusBar style="auto" />');
  });
  it('the child app has no legacy white scene left: every screen is on the design system', () => {
    const root = strip(read('apps/child/app/_layout.tsx'));
    expect(root).not.toMatch(/LEGACY/);
    expect(root).toContain('contentStyle: { backgroundColor: theme.colors.bg }');
    expect(root).toContain('<StatusBar style="auto" />');
    const shell = strip(read('apps/child/src/shell.tsx'));
    expect(shell).not.toMatch(/LEGACY/);
    expect(shell).toContain('backgroundColor: theme.colors.bg');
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

describe('every TextInput has a text colour and a placeholder colour (dark mode)', () => {
  const files = [
    ...['child', 'parent'].flatMap((a) => [
      ...listFiles(`apps/${a}/app`),
      ...listFiles(`apps/${a}/src`),
    ]),
    'packages/ui/src/TextField.tsx',
  ];
  it('finds the themed TextField, the only TextInput left', () => {
    const withInputs = files.filter((f) => read(f).includes('<TextInput'));
    expect(withInputs).toEqual(['packages/ui/src/TextField.tsx']);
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

// Guards for the child screens (design PR 3). Read from the source: nothing here runs on a phone.
const childScreens = [
  'apps/child/app/(tabs)/home.tsx',
  'apps/child/app/(tabs)/sos.tsx',
  'apps/child/app/(tabs)/check-in.tsx',
  'apps/child/app/(tabs)/about.tsx',
  'apps/child/app/location.tsx',
  'apps/child/app/pair.tsx',
  'apps/child/app/screen-time.tsx',
  'apps/child/app/chat.tsx',
];
const sosSource = () => strip(read('apps/child/app/(tabs)/sos.tsx'));

describe('child screens are on the design system', () => {
  it.each(childScreens)('%s uses no old shared UI (white page, own colours)', (f) => {
    const src = strip(read(f));
    const oldNames = [
      'Screen',
      'EmptyState',
      'Button',
      'TextField',
      'ErrorText',
      'colors',
      'TransparencyCard',
    ];
    const fromShared = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@kinwren\/shared'/g)]
      .flatMap((m) => m[1]!.split(','))
      .map((n) => n.trim());
    expect(fromShared.filter((n) => oldNames.includes(n))).toEqual([]);
    expect(src).not.toMatch(/StyleSheet\.create|#[0-9a-fA-F]{6}\b/);
  });
});

describe('child SOS screen rules', () => {
  it('Cancel is a secondary button in the countdown card, not next to the SOS circle', () => {
    const src = sosSource();
    const cancel = src.indexOf('SIGNAL_COPY.cancelLabel');
    expect(cancel).toBeGreaterThan(-1);
    // The button right before the label is secondary, large, and sits inside the armed Card.
    const before = src.slice(Math.max(0, cancel - 220), cancel);
    expect(before).toContain('variant="secondary"');
    const card = src.lastIndexOf('<Card tone="info">', cancel);
    const circle = src.lastIndexOf('<SosCircle', cancel);
    expect(card).toBeGreaterThan(circle);
    // Nothing in the armed branch of the circle is a Pressable or a button.
    const armedBranch = src.slice(src.indexOf("arm.s === 'armed' ? ("), src.indexOf('<Pressable'));
    expect(armedBranch).not.toMatch(/onPress|Button/);
  });
  it('the countdown is the focal element: display type, with the cancel sentence and a shrinking bar', () => {
    const src = sosSource();
    expect(src).toContain('variant="display"');
    expect(src).toContain('SIGNAL_COPY.cancelWindow(cancelLeft)');
    expect(src).toContain('<ProgressBar');
  });
  it('arm timing is still decided by armStep, and the ring only reads the held time', () => {
    const src = sosSource();
    expect(src).toContain('armStep(prev, event)');
    expect(src).toMatch(/heldMs=\{heldMs\}/);
    expect(src).not.toMatch(/setTimeout|holdMs=\{(?!SIGNAL\.holdMs)/);
  });
  it('vibrates once, only when SOS arms, and plays no sound', () => {
    const src = sosSource();
    expect(src.match(/Vibration\.vibrate\(/g)).toHaveLength(1);
    expect(src).toContain(
      'if (shouldVibrateOnArm(prev, step.state)) Vibration.vibrate(ARM_VIBRATION_MS)',
    );
    for (const f of ['apps/child/package.json', 'apps/child/app.config.ts']) {
      expect(read(f)).not.toMatch(/expo-av|expo-audio|expo-haptics|sound/i);
    }
    for (const f of childScreens) expect(strip(read(f))).not.toMatch(/expo-av|expo-audio|Audio\./);
  });
  it('the status card keeps every qualifier: the wrapper never asks the card to fold', () => {
    const card = strip(read('apps/child/src/SignalCard.tsx'));
    expect(card).toContain('stage={view.stage}');
    expect(card).not.toMatch(/collapsible|keep=/);
  });
  it('keeps the best-effort card and the position card on the screen', () => {
    const src = sosSource();
    expect(src).toContain('SIGNAL_COPY.sosBestEffort');
    expect(src).toContain('describeLocationForSos');
  });
});

describe('child Home, notices and text size', () => {
  it('Home has no SOS shortcut and sends nothing', () => {
    const src = strip(read('apps/child/app/(tabs)/home.tsx'));
    expect(src).not.toMatch(/\/sos|pressSignal|sendSignal|SIGNAL_COPY|armStep/);
  });
  it('Home shows each capability with its full text and who sees it', () => {
    const src = strip(read('apps/child/app/(tabs)/home.tsx'));
    expect(src).toContain('{props.c.childText}');
    expect(src).toContain('copy.whoParents');
    expect(src).toContain('copy.whoBoth');
    // Built and planned together cover the whole registry.
    expect(src).toContain("c.availability === 'built'");
    expect(src).toContain("c.availability !== 'built'");
  });
  it('the location accept button is last in the scrolling content: not pinned, not first', () => {
    const src = strip(read('apps/child/app/location.tsx'));
    const accept = src.indexOf('DISCLOSURE.accept');
    for (const heading of ['copy.seeHeading', 'copy.stopHeading', 'copy.notHeading']) {
      expect(src.indexOf(heading), heading).toBeGreaterThan(-1);
      expect(accept).toBeGreaterThan(src.indexOf(heading));
    }
    expect(src).not.toMatch(/position:\s*['"](absolute|sticky)['"]/);
    // Nothing else in the disclosure branch comes after the button.
    expect(src.slice(accept)).toMatch(
      /^DISCLOSURE\.accept\}\s*onPress=\{s\.acceptDisclosure\}\s*\/>\s*<\/>/,
    );
  });
  it('the pairing notice accept button is last in the scrolling content too', () => {
    const src = strip(read('apps/child/app/pair.tsx'));
    const accept = src.indexOf('PAIRING_NOTICE.accept');
    expect(accept).toBeGreaterThan(src.indexOf('groups.main'));
    expect(accept).toBeGreaterThan(src.indexOf('groups.trust'));
    expect(src).not.toMatch(/position:\s*['"](absolute|sticky)['"]/);
  });
  it('text scales fully: no font scaling is turned off or capped anywhere in the child app or ui', () => {
    const files = [...childScreens, 'apps/child/src/SignalCard.tsx', 'apps/child/src/shell.tsx'];
    for (const f of files) {
      expect(strip(read(f)), f).not.toMatch(/allowFontScaling|maxFontSizeMultiplier/);
    }
  });
  it('no child string offers a pause, a switch or a way for the child to stop sharing in the app', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(CHILD_COPY);
    walk(SHELL_COPY);
    expect(all.filter((s) => /\b(pause|switch|turn (it )?off|stop sharing)\b/i.test(s))).toEqual(
      [],
    );
    for (const f of childScreens) expect(strip(read(f)), f).not.toMatch(/\bSwitch\b/);
  });
});

// Review of PR 13: guards for SOS accessibility, the notice title, the Home chip and two contents.
describe('child SOS: accessibility and hold wiring', () => {
  it('keeps the TalkBack arm action, wired to the same arm event', () => {
    const src = sosSource();
    expect(src).toContain(
      "accessibilityActions={[{ name: 'arm', label: SIGNAL_COPY.armActionLabel }]}",
    );
    expect(src).toMatch(
      /onAccessibilityAction=\{\(e\) => \{\s*if \(e\.nativeEvent\.actionName === 'arm'\) dispatch\(\{ t: 'arm'/,
    );
    expect(src).toContain('accessibilityLabel={SIGNAL_COPY.holdLabel}');
    expect(src).toContain('accessibilityHint={SIGNAL_COPY.holdHint}');
  });
  it('keeps the polite live region that reads the armed sentence once', () => {
    const src = sosSource();
    expect(src).toMatch(/accessibilityLiveRegion="polite"[\s\S]{0,200}SIGNAL_COPY\.armedAnnounce/);
  });
  it('starts the hold on press in and ends it on press out', () => {
    const src = sosSource();
    expect(src).toContain("onPressIn={() => dispatch({ t: 'pressIn', now: Date.now() })}");
    expect(src).toContain("onPressOut={() => dispatch({ t: 'pressOut', now: Date.now() })}");
  });
  it('hides the status card button while armed, so there is only one Cancel', () => {
    expect(sosSource()).toContain("hideAction={arm.s === 'armed'}");
  });
});

describe('child location notice keeps its title', () => {
  it('DISCLOSURE.title heads the first card, then the paragraphs in order, the accept button last', () => {
    const src = strip(read('apps/child/app/location.tsx'));
    const title = src.indexOf('<Card icon="eye" title={DISCLOSURE.title}>');
    expect(title).toBeGreaterThan(-1);
    const order = ['groups.see', 'groups.stop', 'groups.not', 'DISCLOSURE.accept'].map((s) =>
      src.indexOf(s),
    );
    expect(order.every((i) => i > title)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('child Home chip', () => {
  it('"Parents can see it" shows only while location sharing is on', () => {
    const src = strip(read('apps/child/app/(tabs)/home.tsx'));
    expect(src).toMatch(/state\.location === 'on' \? \(\s*<StatusChip[^>]*copy\.parentsCanSee/);
  });
});

describe('child About notice and the location action buttons', () => {
  it('About repeats the whole pairing notice and its heading', () => {
    const src = strip(read('apps/child/app/(tabs)/about.tsx'));
    expect(src).toContain('PAIRING_NOTICE.lines.map');
    expect(src).toContain('CHILD_COPY.about.noticeHeading');
  });
  it('every step that needs a button has one: no step in the flow is left without an action', () => {
    const needs = new Set(['notifications', 'foreground', 'background', 'ready']);
    const seen = new Set<string>();
    for (let bits = 0; bits < 64; bits++) {
      const step = nextStep({
        paired: !!(bits & 1),
        disclosureAccepted: !!(bits & 2),
        notifications: !!(bits & 4),
        foreground: !!(bits & 8),
        background: !!(bits & 16),
        serviceRunning: !!(bits & 32),
      });
      seen.add(step);
      if (needs.has(step)) expect(CHILD_COPY.location.actions[step], step).toBeTruthy();
    }
    expect([...seen].sort()).toEqual([
      'background',
      'disclosure',
      'foreground',
      'not_paired',
      'notifications',
      'ready',
      'sharing',
    ]);
    expect(CHILD_COPY.location.actions.ready).toBe('Start sharing');
  });
});

// Guards for the parent screens (design PR 4). Read from the source: nothing here runs on a phone.
const parentScreens = [
  'apps/parent/app/(tabs)/map.tsx',
  'apps/parent/app/(tabs)/places.tsx',
  'apps/parent/app/(tabs)/alerts.tsx',
  'apps/parent/app/(tabs)/family.tsx',
  'apps/parent/app/sign-in.tsx',
  'apps/parent/app/create-family.tsx',
  'apps/parent/app/controls.tsx',
  'apps/parent/app/activity.tsx',
  'apps/parent/src/ComingLater.tsx',
];
const alertsSource = () => strip(read('apps/parent/app/(tabs)/alerts.tsx'));
const familySource = () => strip(read('apps/parent/app/(tabs)/family.tsx'));

describe('parent screens are on the design system', () => {
  it.each(parentScreens)('%s uses no old shared UI (white page, own colours)', (f) => {
    const src = strip(read(f));
    const oldNames = ['Screen', 'EmptyState', 'Button', 'TextField', 'ErrorText', 'colors'];
    const fromShared = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@kinwren\/shared'/g)]
      .flatMap((m) => m[1]!.split(','))
      .map((n) => n.trim());
    expect(fromShared.filter((n) => oldNames.includes(n))).toEqual([]);
    expect(src).not.toMatch(/StyleSheet\.create|#[0-9a-fA-F]{6}\b/);
  });
  it('text scales fully: nothing turns off or caps font scaling', () => {
    for (const f of [...parentScreens, 'apps/parent/src/NotificationBanner.tsx']) {
      expect(strip(read(f)), f).not.toMatch(/allowFontScaling|maxFontSizeMultiplier/);
    }
  });
  it('no screen has a TextInput of its own: every field is the themed TextField', () => {
    const withInput = [
      ...listFiles('apps/parent/app'),
      ...listFiles('apps/parent/src'),
      ...listFiles('apps/child/app'),
      ...listFiles('apps/child/src'),
    ].filter((f) => read(f).includes('<TextInput'));
    expect(withInput).toEqual([]);
  });
});

describe('parent Alerts', () => {
  it('acknowledging is unchanged: same call, only for an open alert, label says "a parent"', () => {
    const src = alertsSource();
    expect(src).toContain('await ackSignal({ familyId, ...v.ackTarget })');
    expect(src).toContain('if (!familyId || !v.ackTarget) return;');
    expect(src).toContain("state={v.ackable ? 'open' : 'seen'}");
    expect(src).toMatch(/v\.ackable \? \(\s*<Button[\s\S]*?label=\{copy\.acknowledge\}/);
    expect(PARENT_COPY.alerts.acknowledge).toBe('A parent has seen this');
    expect(src).toContain('busy={busyId === v.id}');
  });
  it('an SOS or pick-up keeps every line after it was seen (position and "call")', () => {
    const src = alertsSource();
    expect(src).toContain("v.type === 'sos' || v.type === 'pickup'");
    expect(src).toContain('keepLines={urgentKind ? v.lines.length : undefined}');
  });
  it('the notification warning is a warning banner (not urgent) with the permission actions', () => {
    const src = alertsSource();
    expect(src).toMatch(/<Banner\s+tone="warn"\s+announce\s+title=\{view\.title\}/);
    expect(src).toContain(
      "view.action === 'request' ? permission.request : permission.openSettings",
    );
  });
  it('the best-effort note stays on the screen, and the empty state keeps the emergency-number text', () => {
    const src = alertsSource();
    expect(src).toContain('copy.bestEffort');
    expect(src).toContain('copy.emptyBody');
    expect(PARENT_COPY.alerts.emptyBody).toContain('call your local emergency number');
    expect(PARENT_COPY.alerts.emptyBody).toContain('not an emergency service');
  });
  it('no parent string claims that help was sent or is coming', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(PARENT_COPY);
    expect(all.length).toBeGreaterThan(40);
    expect(
      all.filter((x) =>
        /\b(dispatch(ed)?|help is (on its way|coming)|(someone|a parent|parents) (is|are) (coming|on the way)|rescue)\b/i.test(
          x,
        ),
      ),
    ).toEqual([]);
  });
});

describe('parent Family', () => {
  it('removal still asks first and calls the same removal', () => {
    const src = familySource();
    expect(src).toContain('Alert.alert(text.title, text.body, [');
    expect(src).toContain('removeMember({ familyId, memberUid: item.uid })');
    expect(src).toContain("style: 'destructive'");
    expect(src).toContain('copy.remove(m.name)');
  });
  it('the pairing code is not selectable, is read out digit by digit, and is dropped on leaving', () => {
    const src = familySource();
    expect(src).toContain('selectable={false}');
    expect(src).toContain("copy.codeSpoken(visible.code.split('').join(' '))");
    expect(src).toContain('useFocusEffect(useCallback(() => () => setShown(null), []))');
    expect(src).not.toMatch(/console\.|AsyncStorage|SecureStore|setItem/);
  });
  it('sign out still asks first', () => {
    expect(familySource()).toContain('Alert.alert(PARENT_COPY.family.signOutTitle');
  });
});

describe('parent Map', () => {
  const src = () => strip(read('apps/parent/app/(tabs)/map.tsx'));
  it('is responsive, never draws old positions with opacity, and has no tiny text', () => {
    expect(src()).toContain('useWindowDimensions');
    expect(src()).not.toMatch(/\bSIZE\b|opacity|fontSize/);
    expect(src()).toContain('variant="caption"');
  });
  it('the card says a position is old with a chip and a word, and opens the map app from a button', () => {
    expect(src()).toContain('label={card.headline}');
    expect(src()).not.toContain('card.dim');
    expect(src()).toContain('label={PARENT_COPY.map.openInMaps}');
    expect(src()).toContain('accessibilityState={{ expanded: props.expanded }}');
  });
  it('the name row is a button only when there is an accuracy line to open', () => {
    expect(src()).toContain('{card.accuracy ? (\n        <Touchable');
    expect(src()).toContain('<Text variant="h2">{card.name}</Text>');
  });
  it('keeps the "never live" note and has no stale "not built yet" sentence', () => {
    expect(src()).toContain('copy.note');
    expect(PARENT_COPY.map.note).toContain('never live');
    expect(JSON.stringify(PARENT_COPY.map)).not.toMatch(/not built yet/i);
  });
});

describe('parent sign-in, reset and create family', () => {
  const signIn = () => strip(read('apps/parent/app/sign-in.tsx'));
  it('the password field uses the show/hide control, not a bare secure input', () => {
    expect(signIn()).toContain('secure');
    expect(signIn()).not.toContain('secureTextEntry');
    expect(signIn()).toContain('showLabel={copy.showPassword}');
  });
  it('reset says the same thing whether or not the address has an account', () => {
    expect(signIn()).toContain("endsWith('user-not-found')");
    expect(signIn()).toContain('setNotice(copy.resetNotice)');
    expect(PARENT_COPY.auth.resetNotice).toBe(
      'If an account exists for this email, a reset link is on its way. Check your spam folder too.',
    );
  });
  it('sign-in keeps the same validation and calls', () => {
    const src = signIn();
    for (const call of [
      'validateAuthForm({ mode, email, password })',
      'signInWithEmail(email, password)',
      'signUpWithEmail(email, password)',
      'sendResetEmail(email)',
    ]) {
      expect(src).toContain(call);
    }
    expect(strip(read('apps/parent/app/create-family.tsx'))).toContain(
      'await setFamilySession(familyId)',
    );
  });
});

// Review of PR 14: errors are announced, and the guarded behaviours cannot be removed silently.
describe('errors and results are announced to screen readers', () => {
  const cases: [string, string[]][] = [
    [
      'apps/parent/app/sign-in.tsx',
      [
        '<Banner tone="warn" title={error} announce />',
        '<Banner tone="info" title={notice} announce />',
      ],
    ],
    ['apps/parent/app/create-family.tsx', ['<Banner tone="warn" title={error} announce />']],
    [
      'apps/parent/app/(tabs)/family.tsx',
      [
        'title={codeError} announce',
        'title={copy.membersError} announce',
        'title={memberError} announce',
      ],
    ],
    [
      'apps/parent/app/(tabs)/alerts.tsx',
      ['title={ackError} announce', 'announce\n          title={view.title}'],
    ],
    ['apps/child/app/pair.tsx', ['<Banner tone="warn" title={error} announce />']],
    ['apps/child/app/(tabs)/sos.tsx', ['<Banner tone="warn" title={error} announce />']],
    ['apps/child/app/(tabs)/check-in.tsx', ['<Banner tone="warn" title={error} announce />']],
  ];
  it.each(cases)('%s announces its error banners', (file, needles) => {
    const src = strip(read(file));
    for (const n of needles) expect(src, n).toContain(n);
  });
  it('no error banner is left silent: every warn Banner that shows an error variable announces', () => {
    for (const [file] of cases) {
      const src = strip(read(file));
      const silent = [...src.matchAll(/<Banner tone="warn" title=\{(\w+)\} \/>/g)].map((m) => m[1]);
      expect(silent, file).toEqual([]);
    }
  });
});

describe('parent guarded behaviours stay wired', () => {
  it('Alerts shows the notification-permission banner whenever notifications are off', () => {
    expect(alertsSource()).toContain('{!view.on && (');
  });
  it('the Remove button asks first, and sign out asks first', () => {
    const src = familySource();
    expect(src).toContain('onPress={() => confirmRemove(m)}');
    expect(src).toContain('onPress={confirmSignOut}');
    expect(src).not.toMatch(/onPress=\{\(\) => removeMember/);
  });
  it('sign-in and create-family show the friendly error, not a fixed message', () => {
    expect(strip(read('apps/parent/app/sign-in.tsx'))).toContain('setError(friendlyError(e))');
    expect(strip(read('apps/parent/app/create-family.tsx'))).toContain(
      'setError(friendlyError(e))',
    );
  });
  it('a failed acknowledge is shown to the parent', () => {
    const src = alertsSource();
    expect(src).toContain('setAckError(copy.ackError)');
    expect(src).toContain('{ackError ? <Banner tone="warn" title={ackError} announce /> : null}');
  });
});

describe('parent Map chip and plot', () => {
  const src = () => strip(read('apps/parent/app/(tabs)/map.tsx'));
  it('is green only for a fresh position; "No location yet" is neutral, an old one is a warning', () => {
    expect(src()).toContain(
      "card.freshness === 'fresh' ? 'ok' : card.freshness === 'none' ? 'default' : 'warn'",
    );
  });
  it('places markers with left, not start: the plot is geography, east stays east in any language', () => {
    expect(src()).toContain('left: p.x * size');
    expect(src()).not.toMatch(/\bstart:/);
  });
});

describe('parent Places', () => {
  const src = () => strip(read('apps/parent/app/(tabs)/places.tsx'));
  it('has four themed fields with a visible label each, and no TextInput of its own', () => {
    expect(src()).not.toContain('<TextInput');
    expect(src().match(/<TextField\b/g)).toHaveLength(4);
    for (const l of ['copy.nameLabel', 'copy.latLabel', 'copy.lngLabel', 'copy.radiusLabel']) {
      expect(src(), l).toContain(`label={${l}}`);
    }
  });
  it('asks before deleting a place, and the delete control is a labelled 48 dp icon button', () => {
    const code = src();
    expect(code).toContain('Alert.alert(copy.deleteTitle(placeName), copy.deleteBody');
    expect(code).toContain('onPress={() => confirmDelete(p.id, p.name)}');
    expect(code).toContain('label={copy.delete(p.name)}');
    // deletePlace is only called from inside the confirmation.
    expect(code.match(/deletePlace\(/g)).toHaveLength(1);
    expect(code.indexOf('deletePlace(')).toBeGreaterThan(code.indexOf('Alert.alert('));
  });
  it('states the geofence limits where the parent sees them', () => {
    expect(code_note()).toContain('a few minutes late');
    expect(code_note()).toContain(`smallest radius is ${PLACES.minRadiusM} m`);
    expect(code_note()).toContain(`up to ${PLACES.maxPerFamily} places`);
    expect(src()).toContain('copy.note(PLACES.minRadiusM, PLACES.maxPerFamily)');
    expect(src()).toContain('helper={copy.radiusHelper(PLACES.minRadiusM, PLACES.maxRadiusM)}');
  });
  it('keeps the coordinates behind a disclosure and offers a child position first', () => {
    const code = src();
    expect(code).toContain('label={showCoords ? copy.hideCoords : copy.enterCoords}');
    expect(code.indexOf('copy.standingHere')).toBeLessThan(code.indexOf('label={copy.nameLabel}'));
    expect(code).toContain('copy.useChild(r.card.name');
  });
  it('saving with no position asks for one and does not call savePlace', () => {
    const code = src();
    const ask = code.indexOf('if (!hasPosition(lat, lng)) {');
    expect(ask).toBeGreaterThan(-1);
    expect(code.indexOf('await savePlace(')).toBeGreaterThan(ask);
    const block = code.slice(ask, code.indexOf('try {', ask));
    expect(block).toContain('setMessage(copy.choosePosition)');
    expect(block).toContain('setShowCoords(true)');
    expect(block).toContain('return;');
    expect(PARENT_COPY.places.choosePosition).toBe('Choose a position first');
  });
  it('the coordinate fields start closed', () => {
    expect(src()).toContain('const [showCoords, setShowCoords] = useState(false);');
  });
  it('the limits banner has a short title and the full text as its detail', () => {
    expect(src()).toContain('title={copy.noteTitle}');
    expect(src()).toContain('detail={copy.note(PLACES.minRadiusM, PLACES.maxPerFamily)}');
    expect(PARENT_COPY.places.noteTitle.length).toBeLessThan(40);
  });
  it('cannot save past the limit, and a save error is announced', () => {
    expect(src()).toContain('disabled={full}');
    expect(src()).toContain('<Banner tone="warn" title={message} announce />');
  });
});
const code_note = () => PARENT_COPY.places.note(PLACES.minRadiusM, PLACES.maxPerFamily);

describe('the old UI is gone and the device checklist points at real rows', () => {
  it('has no packages/shared/src/ui.tsx and does not export it', () => {
    expect(existsSync(join(ROOT, 'packages/shared/src/ui.tsx'))).toBe(false);
    expect(read('packages/shared/src/index.ts')).not.toMatch(/from '\.\/ui'/);
  });
  // Rows named in section M, with ranges ("K8 to K11") read in full.
  const planParts = () => {
    const plan = read('docs/TEST-PLAN-ANDROID.md');
    const m = plan.slice(
      plan.indexOf('## M. Final device pass'),
      plan.indexOf('## What this plan does not cover'),
    );
    // Only the last column of the M rows counts: a row id mentioned in prose does not.
    const toFill = m
      .split('\n')
      .filter((l) => /^\| M\d+\s+\|/.test(l))
      .map(
        (l) =>
          l
            .split('|')
            .filter((c) => c.trim() !== '')
            .pop() ?? '',
      )
      .join(' ; ');
    return { plan, m: toFill };
  };
  const expandRefs = (text: string): Set<string> => {
    const out = new Set<string>();
    for (const x of text.matchAll(/\b([JKLP])(\d+)(?:\s+to\s+(?:[JKLP])?(\d+))?\b/g)) {
      const from = Number(x[2]);
      const to = x[3] ? Number(x[3]) : from;
      for (let n = from; n <= to; n++) out.add(`${x[1]}${n}`);
    }
    return out;
  };
  const rowIds = (plan: string, letter: string) =>
    [...plan.matchAll(new RegExp(`^\\| (${letter}\\d+)\\s+\\|`, 'gm'))].map((x) => x[1]!);
  // Rows deliberately left out of section M. Empty: every J, K and L row must be named there.
  const EXCLUDED: string[] = [];

  it('TEST-PLAN section M only names rows that exist, and reads ranges in full', () => {
    const { plan, m } = planParts();
    expect(m.length).toBeGreaterThan(100);
    expect([...expandRefs('K8 to K11, L3')].sort()).toEqual(['K10', 'K11', 'K8', 'K9', 'L3']);
    for (const id of expandRefs(m)) {
      expect(plan, id).toMatch(new RegExp(`^\\| ${id}\\s+\\|`, 'm'));
    }
  });
  it('every J, K and L row is named in section M or in an explicit exclusions list', () => {
    const { plan, m } = planParts();
    const named = expandRefs(m);
    const all = ['J', 'K', 'L'].flatMap((l) => rowIds(plan, l));
    expect(all.length).toBeGreaterThan(30);
    expect(all.filter((id) => !named.has(id) && !EXCLUDED.includes(id))).toEqual([]);
  });
});

describe('parent copy: function-valued entries are scanned too', () => {
  const SAMPLES: unknown[][] = [
    [1],
    [150, 10],
    ['Home', 150],
    ['Mia', 'updated 4 min ago'],
    ['-26.2', '28.04'],
    ['x'],
  ];
  const collect = (v: unknown, out: string[]) => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      for (const args of SAMPLES) {
        try {
          collect((v as (...a: unknown[]) => unknown)(...args), out);
        } catch {
          /* wrong arguments for this function: skip */
        }
      }
    } else if (v && typeof v === 'object') Object.values(v).forEach((x) => collect(x, out));
  };
  it('calls every function with sample arguments and finds no forbidden phrase', () => {
    const out: string[] = [];
    collect(PARENT_COPY, out);
    const fns =
      JSON.stringify(PARENT_COPY, (_k, v) => (typeof v === 'function' ? '__fn__' : v)).match(
        /__fn__/g,
      ) ?? [];
    expect(fns.length).toBeGreaterThanOrEqual(10);
    expect(out.some((x) => x.includes('a few minutes late'))).toBe(true);
    expect(out.some((x) => x.includes('last known position'))).toBe(true);
    expect(out.flatMap((x) => forbiddenIn(x))).toEqual([]);
  });
  it('the scanner would catch a forbidden phrase inside a function', () => {
    const out: string[] = [];
    collect({ f: (n: number) => `Alerts always arrive within ${n} minutes.` }, out);
    expect(out.flatMap((x) => forbiddenIn(x)).length).toBeGreaterThan(0);
  });
});
