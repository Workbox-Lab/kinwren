// Before and after screenshots of the parent screens at 360 wide.
//   BEFORE_REF=<commit> node preview/parent-screens-shots.mjs <out-dir>
// Same method as child-screens-shots.mjs: fixed data from preview/mocks, old screens from git.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: parent-screens-shots.mjs <out-dir>');
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const T = '(tabs)';
const shots = [
  { name: 'map', file: `apps/parent/app/${T}/map.tsx` },
  { name: 'alerts', file: `apps/parent/app/${T}/alerts.tsx`, q: 'perm=denied' },
  { name: 'alerts-empty', file: `apps/parent/app/${T}/alerts.tsx`, q: 'alerts=empty' },
  { name: 'family-with-code', file: `apps/parent/app/${T}/family.tsx`, click: 'Make a code for a child' },
  { name: 'sign-in', file: 'apps/parent/app/sign-in.tsx' },
  { name: 'reset-password', file: 'apps/parent/app/sign-in.tsx', click: 'Forgot password' },
  { name: 'create-family', file: 'apps/parent/app/create-family.tsx' },
  { name: 'places', file: `apps/parent/app/${T}/places.tsx` },
  { name: 'places-with-position', file: `apps/parent/app/${T}/places.tsx`, click: 'last known position' },
  { name: 'controls', file: 'apps/parent/app/controls.tsx' },
];
const variants = [
  { mode: 'before', scheme: 'light', dir: 'before' },
  { mode: 'after', scheme: 'light', dir: 'after' },
  { mode: 'after', scheme: 'dark', dir: 'after-dark' },
];
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const written = [];
for (const s of shots) {
  for (const v of variants) {
    const id = `p-${v.mode}-${s.name}`;
    execFileSync('node', [join(here, 'build-screens.mjs'), v.mode, s.file, id], { stdio: 'inherit' });
    const dir = join(outDir, v.dir);
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const url = `${pathToFileURL(join(here, 'dist', `${id}.html`)).href}?width=360&personality=parent&scheme=${v.scheme}&legacy=${v.mode === 'before' ? 1 : 0}${s.q ? `&${s.q}` : ''}`;
    await page.goto(url);
    await page.waitForTimeout(400);
    if (s.click) {
      await page.getByRole('button', { name: s.click }).first().click();
      await page.waitForTimeout(300);
    }
    const file = join(dir, `${s.name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    if (errors.length) throw new Error(`page errors in ${id}: ${errors.join('; ')}`);
    written.push(file);
    await page.close();
  }
}
await browser.close();
console.log(written.join('\n'));
