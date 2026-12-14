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
  'showLabel',
  'hideLabel',
  'closeLabel',
  'stateLabel',
  'showDetailsLabel',
  'hideDetailsLabel',
];
// A destructured or defaulted name that holds words: `showLabel = 'Show'`.
const WORDY_NAME = /(label|title|placeholder|hint|message|text|body|headline)$/i;

/** JSX text, literal values of the props a user or screen reader reads, and string defaults for them, via the TypeScript parser. */
function hardCodedStrings(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const isString = (
    n: ts.Node | undefined,
  ): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral =>
    !!n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n));
  const walk = (n: ts.Node) => {
    if (ts.isJsxText(n) && n.text.trim()) out.push(`text: ${n.text.trim()}`);
    if (ts.isJsxAttribute(n) && VISIBLE_PROPS.includes(n.name.getText()) && n.initializer) {
      const v = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer;
      if (isString(v)) out.push(`${n.name.getText()}="${v.text}"`);
    }
    // showLabel = 'Show' in a parameter list, or a default in an object pattern.
    if (ts.isBindingElement(n) && WORDY_NAME.test(n.name.getText()) && isString(n.initializer)) {
      out.push(`default ${n.name.getText()} = "${n.initializer.text}"`);
    }
    if (ts.isParameter(n) && WORDY_NAME.test(n.name.getText()) && isString(n.initializer)) {
      out.push(`default ${n.name.getText()} = "${n.initializer.text}"`);
    }
    // props.showLabel ?? 'Show' and props.showLabel || 'Show'
    if (
      ts.isBinaryExpression(n) &&
      (n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
        n.operatorToken.kind === ts.SyntaxKind.BarBarToken) &&
      isString(n.right) &&
      WORDY_NAME.test(n.left.getText().split('.').pop() ?? '')
    ) {
      out.push(`fallback ${n.left.getText()} -> "${n.right.text}"`);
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

  it('the scanner catches default words for label props and literal label expressions', () => {
    expect(
      hardCodedStrings('x.tsx', "function A({ showLabel = 'Show' }: P) { return null; }"),
    ).toEqual(['default showLabel = "Show"']);
    expect(hardCodedStrings('x.tsx', "function A(hideLabel = 'Hide') { return null; }")).toEqual([
      'default hideLabel = "Hide"',
    ]);
    expect(hardCodedStrings('x.tsx', "const a = props.showLabel ?? 'Show';")).toEqual([
      'fallback props.showLabel -> "Show"',
    ]);
    expect(hardCodedStrings('x.tsx', "const a = <T showLabel={'Show'} />;")).toEqual([
      'showLabel="Show"',
    ]);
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

  it('does not use fixed left or right text alignment or reversed rows (they break right-to-left)', () => {
    const bad = sources.flatMap(([f, t]) =>
      [
        ...t.matchAll(
          /textAlign\s*:\s*['"](left|right)['"]|flexDirection\s*:\s*['"]row-reverse['"]|writingDirection/g,
        ),
      ].map((m) => `${f}: ${m[0]}`),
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
