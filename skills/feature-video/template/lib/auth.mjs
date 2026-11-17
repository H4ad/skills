// Opens a visible browser on <url> for a person to sign in, then saves the session for createRecorder({ storageState }).
// Usage: node lib/auth.mjs <url> <out.json> [done-pattern]. The file holds a live session: keep it out of git and delete it after recording.
import { chmodSync } from 'node:fs';
import { CONFIG } from './recorder.mjs';

const [url, out, done = '^(?!.*/login)'] = process.argv.slice(2);
if (!url || !out) {
	process.stderr.write('usage: node lib/auth.mjs <url> <out.json> [done-pattern]\n');
	process.exit(2);
}
const { chromium } = await import(CONFIG.playwright);
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
await page.goto(url);
const pattern = new RegExp(done);
await page.waitForURL((current) => pattern.test(current.pathname + current.search), { timeout: 30 * 60_000 });
await page.waitForLoadState('networkidle').catch(() => {});
await context.storageState({ path: out });
chmodSync(out, 0o600);
await browser.close();
process.stdout.write(`saved session to ${out}\n`);
