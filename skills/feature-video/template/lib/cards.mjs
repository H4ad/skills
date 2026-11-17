// Renders every <section class="card" id="..."> in cards.html to <cache>/<id>.png at 1920x1080.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, CONFIG, VIDEO_DIR } from './recorder.mjs';

const { chromium } = await import(CONFIG.playwright);
mkdirSync(CACHE, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
await page.goto(`file://${join(VIDEO_DIR, 'cards.html')}`);
await page.evaluate(() => document.fonts.ready);
for (const id of await page.locator('section.card').evaluateAll((cards) => cards.map((card) => card.id))) {
	await page.locator(`#${id}`).screenshot({ path: join(CACHE, `${id}.png`) });
	process.stdout.write(`${join(CACHE, `${id}.png`)}\n`);
}
await browser.close();
