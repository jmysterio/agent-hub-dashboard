import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [
  process.env['CHROME_PATH'],
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', // every Windows 11 has this one
];

/** Tests only. The Chrome or Edge already on this computer. */
export function browserPath(): string {
  const browser = PLACES.find((p) => p && existsSync(p));
  if (!browser) throw new Error('This test needs Chrome or Edge. Install one, or set CHROME_PATH to it.');
  return browser;
}

/**
 * Tests only. Opens a page in the Chrome or Edge already on this computer and returns what its script's `result` was.
 * For what jsdom cannot do: it lays nothing out and runs no CSS animation. `script` is the body of a function.
 */
export function inBrowser<T>({ css, body, script }: { css: string; body: string; script: string }): T {
  const browser = browserPath();
  const dir = mkdtempSync(join(tmpdir(), 'neon-ops-'));
  try {
    const page = join(dir, 'page.html');
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${body}<script>document.title = encodeURIComponent(JSON.stringify((() => { ${script} })()))</script>`);
    const dom = execFileSync(browser, ['--headless', '--no-sandbox', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--disable-component-update', `--user-data-dir=${join(dir, 'profile')}`, '--window-size=1440,900', '--dump-dom', `file://${page}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 });
    return JSON.parse(decodeURIComponent(/<title>(.*?)<\/title>/.exec(dom)![1]!)) as T;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
