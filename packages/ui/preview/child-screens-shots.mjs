// Before and after screenshots of the child screens at 360 wide.
//   node preview/child-screens-shots.mjs <out-dir>
// Builds each screen from this checkout ("after") and from git ("before", BEFORE_REF), with fixed
// data from preview/mocks. Not part of `npm run check`.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2];
if (!outDir) throw new Error('usage: child-screens-shots.mjs <out-dir>');
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const T = '(tabs)';
const shots = [
  { name: 'home', file: `apps/child/app/${T}/home.tsx` },
  { name: 'sos', file: `apps/child/app/${T}/sos.tsx` },
  { name: 'sos-status-pushed', file: `apps/child/app/${T}/sos.tsx`, q: 'sig=pushed' },
  { name: 'sos-status-not-sent', file: `apps/child/app/${T}/sos.tsx`, q: 'sig=notsent' },
  { name: 'sos-armed', file: `apps/child/app/${T}/sos.tsx`, hold: true },
  { name: 'check-in', file: `apps/child/app/${T}/check-in.tsx` },
  { name: 'location-notice', file: 'apps/child/app/location.tsx', q: 'step=disclosure' },
  { name: 'pair-notice', file: 'apps/child/app/pair.tsx' },
  { name: 'about', file: `apps/child/app/${T}/about.tsx`, afterOnly: true },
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
    if (s.afterOnly && v.mode === 'before') continue;
    const id = `${v.mode}-${s.name}`;
    execFileSync('node', [join(here, 'build-screens.mjs'), v.mode, s.file, id], { stdio: 'inherit' });
    const dir = join(outDir, v.dir);
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const url = `${pathToFileURL(join(here, 'dist', `${id}.html`)).href}?width=360&scheme=${v.scheme}&legacy=${v.mode === 'before' ? 1 : 0}${s.q ? `&${s.q}` : ''}`;
    await page.goto(url);
    await page.waitForTimeout(400);
    if (s.hold) {
      const box = await page.getByRole('button', { name: 'Hold for SOS' }).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(2600);
      await page.mouse.up();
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
