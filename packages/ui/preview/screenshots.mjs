// Photographs the built gallery: parent and child, light and dark, at 320, 360 and 411 wide.
// Run `npm run preview -w @kinwren/ui` first. Output goes to preview/screenshots (gitignored).
// Needs a Chrome or Chromium: set CHROME_PATH, or it tries the usual macOS and Playwright locations.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'screenshots');
mkdirSync(out, { recursive: true });

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (existsSync(mac)) return mac;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  if (existsSync(cache)) {
    const dir = readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
    if (dir) {
      for (const sub of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = join(cache, dir, sub);
        if (existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
const written = [];
for (const personality of ['parent', 'child']) {
  for (const scheme of ['light', 'dark']) {
    for (const width of [320, 360, 411]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      const url = pathToFileURL(join(here, 'dist/index.html')).href + `?personality=${personality}&scheme=${scheme}&width=${width}`;
      await page.goto(url);
      await page.waitForSelector('h1');
      await page.waitForTimeout(300);
      const file = join(out, `${personality}-${scheme}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      written.push(`${file}${overflow > 0 ? `  (HORIZONTAL OVERFLOW ${overflow}px)` : ''}`);
      if (errors.length) throw new Error(`page errors in ${file}: ${errors.join('; ')}`);
      await page.close();
    }
  }
}
await browser.close();
console.log(written.join('\n'));
