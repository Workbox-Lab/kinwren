import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Source rules for packages/ui, checked on the files themselves.
const SRC = __dirname;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? files(join(dir, d.name))
      : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name)
        ? [join(dir, d.name)]
        : [],
  );
const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const sources = files(SRC).map(
  (f) => [f.slice(SRC.length + 1), stripComments(readFileSync(f, 'utf8'))] as const,
);
const components = sources.filter(([f]) => f.endsWith('.tsx'));

const VISIBLE_PROPS = [
  'accessibilityLabel',
  'accessibilityHint',
  'placeholder',
  'title',
  'label',
  'alt',
];

/** JSX text and string-literal values of the props a user or screen reader reads, via the TypeScript parser. */
function hardCodedStrings(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isJsxText(n) && n.text.trim()) out.push(`text: ${n.text.trim()}`);
    if (
      ts.isJsxAttribute(n) &&
      VISIBLE_PROPS.includes(n.name.getText()) &&
      n.initializer &&
      ts.isStringLiteral(n.initializer)
    ) {
      out.push(`${n.name.getText()}="${n.initializer.text}"`);
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return out;
}

describe('ui source: no user-visible string is hard-coded in a component', () => {
  it('finds the components', () => expect(components.length).toBeGreaterThan(12));

  it.each(components.map(([f, t]) => [f, t] as const))(
    '%s has no JSX text and no literal label',
    (f, text) => {
      expect(hardCodedStrings(f, text)).toEqual([]);
    },
  );

  it('the scanner catches a hard-coded string', () => {
    expect(hardCodedStrings('x.tsx', 'const a = <Text>Hello</Text>;')).toEqual(['text: Hello']);
    expect(hardCodedStrings('x.tsx', 'const a = <View accessibilityLabel="Close" />;')).toEqual([
      'accessibilityLabel="Close"',
    ]);
    expect(hardCodedStrings('x.tsx', 'const a = <Text>{props.title}</Text>;')).toEqual([]);
  });
});

describe('ui source: layout and colour rules', () => {
  it('uses start and end, never left and right (so RTL needs no rewrite)', () => {
    const bad = sources.flatMap(([f, t]) =>
      [
        ...t.matchAll(
          /\b(left|right|marginLeft|marginRight|paddingLeft|paddingRight|borderLeftWidth|borderRightWidth|borderLeftColor|borderRightColor)\s*:/g,
        ),
      ].map((m) => `${f}: ${m[1]}`),
    );
    expect(bad).toEqual([]);
  });

  it('never expresses state with opacity', () => {
    expect(sources.filter(([, t]) => /\bopacity\s*:/.test(t)).map(([f]) => f)).toEqual([]);
  });

  it('uses the sun colour only in tokens.ts and the empty-state illustration', () => {
    const users = sources
      .filter(([, t]) => /\bDECORATION\b|\bsun\b/.test(t))
      .map(([f]) => f)
      .sort();
    expect(users).toEqual(['EmptyState.tsx', 'contrast.ts', 'tokens.ts']);
  });

  it('never sets a text colour from the sun colour', () => {
    expect(sources.filter(([, t]) => /color\s*:\s*[^,}]*\b(sun|DECORATION)\b/.test(t))).toEqual([]);
  });

  it('caps font growth only through the chrome flag, never with a literal multiplier on body text', () => {
    const literal = sources
      .filter(([f]) => f !== 'Text.tsx')
      .filter(([, t]) => /maxFontSizeMultiplier/.test(t))
      .map(([f]) => f);
    expect(literal).toEqual([]);
  });
});
