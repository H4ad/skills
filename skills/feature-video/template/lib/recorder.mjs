// Records a walkthrough as CDP screencast frames with an injected cursor, captions and key badges.
// Time spent paused (data loading) is cut from the timeline. Writes <cache>/frames.txt for build.sh.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { highlight } from './highlight.mjs';

const LIB = dirname(fileURLToPath(import.meta.url));
export const VIDEO_DIR = dirname(LIB);
export const CONFIG = JSON.parse(readFileSync(join(VIDEO_DIR, 'video.config.json'), 'utf8'));
export const CACHE = join(homedir(), '.cache', 'feature-video', basename(VIDEO_DIR));

/** Lines `from` to `to` (1-based, inclusive) of a file for `code()`, dedented, tabs as two spaces. */
export function snippet(file, from, to) {
	const lines = readFileSync(file, 'utf8').split('\n').slice(from - 1, to).map((line) => line.replace(/\t/g, '  '));
	const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
	return lines.map((line) => line.slice(indent)).join('\n');
}

/** Elements that mean "still loading". Recording stays paused while any is on screen. */
export const DEFAULT_LOADERS =
	'[data-testid$="-loading"], [aria-busy="true"], .animate-spin, .ant-skeleton, .ant-spin-spinning';

export async function createRecorder({
	base,
	viewport = { width: 1440, height: 810 },
	scale = 4 / 3,
	now,
	block = [],
	loaders = DEFAULT_LOADERS,
	storageState,
	login,
	setup,
	// Fast holds: a hold waits `settle` ms of real time for transitions to finish, then adds the rest to the video
	// clock without waiting, since nothing on screen changes. Only for pages that are still between actions (slide
	// decks); a live app can repaint during a hold. FAST=1 turns it on without editing video.mjs.
	fast = process.env.FAST === '1',
	settle: fastSettle = 550,
}) {
	const { chromium } = await import(CONFIG.playwright);
	const frameDir = join(CACHE, 'frames');
	const shotDir = join(CACHE, 'shots');
	rmSync(frameDir, { recursive: true, force: true });
	mkdirSync(frameDir, { recursive: true });
	mkdirSync(shotDir, { recursive: true });

	const browser = await chromium.launch();
	const context = await browser.newContext({ viewport, deviceScaleFactor: scale, storageState });
	for (const pattern of block) await context.route(pattern, (route) => route.abort());
	const offset = now ? Date.parse(now) - Date.now() : 0;
	await context.addInitScript({
		content: readFileSync(join(LIB, 'overlay.js'), 'utf8').replaceAll('__OFFSET__', String(offset)),
	});
	const page = await context.newPage();
	const problems = [];
	page.on('pageerror', (error) => problems.push(`pageerror: ${error.message.slice(0, 200)}`));

	// SPA navigations never reach a new load state, so idle is tracked by hand.
	let inflight = 0;
	let lastNetwork = Date.now();
	page.on('request', () => {
		inflight += 1;
		lastNetwork = Date.now();
	});
	const settled = () => {
		inflight = Math.max(0, inflight - 1);
		lastNetwork = Date.now();
	};
	page.on('requestfinished', settled);
	page.on('requestfailed', settled);
	const busy = () =>
		page
			.evaluate((selector) => [...document.querySelectorAll(selector)].some((el) => el.getClientRects().length > 0), loaders)
			.catch(() => true);

	async function waitIdle(quiet = 800, timeout = 40_000) {
		const start = Date.now();
		while (Date.now() - start < timeout) {
			if (inflight === 0 && Date.now() - lastNetwork > quiet && !(await busy())) return;
			await page.waitForTimeout(100);
		}
		problems.push(`idle timeout at ${page.url().slice(0, 80)}`);
	}

	// Frames arrive only when the screen changes, so each frame lasts until the next one.
	const cdp = await context.newCDPSession(page);
	const frames = [];
	let seq = 0;
	let paused = true;
	let vt = 0;
	let lastReal = Date.now();
	let pending = null;
	const vnow = () => (paused ? vt : vt + (Date.now() - lastReal));
	function pause() {
		vt = vnow();
		paused = true;
	}
	function resume() {
		lastReal = Date.now();
		paused = false;
		if (pending) {
			frames.push({ file: pending, t: vt });
			pending = null;
		}
	}
	let lastFrameAt = Date.now();
	cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
		lastFrameAt = Date.now();
		cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
		seq += 1;
		const file = join(frameDir, `${String(seq).padStart(6, '0')}.jpg`);
		writeFileSync(file, Buffer.from(data, 'base64'));
		if (paused) pending = file;
		else frames.push({ file, t: vnow() });
	});

	async function hold(ms) {
		if (!fast || paused || ms <= fastSettle) return page.waitForTimeout(ms);
		await page.waitForTimeout(fastSettle);
		// Frames arrive only on change and can lag behind the page; skip only once they stop, so the frame that
		// stays on screen for the skipped time is the settled one, never the middle of a transition.
		const limit = Date.now() + 2000;
		while (Date.now() - lastFrameAt < 250 && Date.now() < limit) await page.waitForTimeout(50);
		pause();
		vt += ms - fastSettle;
		resume();
	}
	const caption = (html) => page.evaluate((h) => window.__demo?.caption(h), html);
	const keys = (list, ms) => page.evaluate(([l, m]) => window.__demo?.keys(l, m), [list, ms]);
	const blur = () => page.evaluate(() => document.activeElement?.blur?.());
	/**
	 * Slides in an editor-style panel. `source` is the snippet; `start` numbers its first line and `mark`
	 * lists line numbers to highlight. `code(null)` hides it, `markCode([...])` moves the highlight.
	 */
	const code = (source, { file, start, mark, side, width } = {}) =>
		page.evaluate((spec) => window.__demo?.code(spec), source == null ? null : { lines: highlight(source), file, start, mark, side, width });
	const markCode = (mark) => page.evaluate((m) => window.__demo?.markCode(m), mark);

	let mouse = { x: viewport.width / 2, y: viewport.height * 0.57 };
	async function moveTo(x, y, ms = 650) {
		const steps = Math.max(10, Math.round(ms / 16));
		const from = { ...mouse };
		for (let i = 1; i <= steps; i += 1) {
			const p = i / steps;
			const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
			await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
			await page.waitForTimeout(14);
		}
		mouse = { x, y };
	}
	/** Moves to the element; dx/dy are offsets from its top-left corner, default its centre. */
	async function pointAt(locator, { dx, dy, ms } = {}) {
		await locator.scrollIntoViewIfNeeded();
		const box = await locator.boundingBox();
		await moveTo(box.x + (dx ?? box.width / 2), box.y + (dy ?? box.height / 2), ms);
	}
	async function clickOn(locator, options) {
		await pointAt(locator, options);
		await hold(160);
		await page.mouse.down();
		await hold(60);
		await page.mouse.up();
	}
	/** Wheel scroll under the cursor, in steps so it reads as motion. */
	async function scroll(dy, ms = 900) {
		const steps = Math.round(ms / 30);
		for (let i = 0; i < steps; i += 1) {
			await page.mouse.wheel(0, dy / steps);
			await page.waitForTimeout(30);
		}
	}
	/**
	 * Runs an action that loads data: keeps `grace` ms of the transition, cuts the wait, shows `settle` ms more.
	 * `grace: 0` pauses before the action, so a `goto` cuts straight to the loaded page without a blank frame.
	 */
	async function loading(action, { grace = 300, settle = 600 } = {}) {
		if (grace === 0) pause();
		await action();
		await hold(grace);
		pause();
		await waitIdle();
		await hold(settle);
		resume();
	}
	/** Shows the key badge, then presses the keys together. Keys as Playwright names: ['Shift', 'x', 'c']. */
	async function chord(list, label) {
		await keys(label, 1700);
		await hold(350);
		for (const key of list) await page.keyboard.down(key);
		for (const key of [...list].reverse()) await page.keyboard.up(key);
	}
	/** The closest container with a table around a visible title, for dashboard-style panels. */
	const panel = (title) => page.getByText(title, { exact: true }).first().locator('xpath=ancestor::*[.//tbody][1]');
	const rows = (title) => panel(title).locator('tbody tr:not([aria-hidden="true"])');
	const shot = (name) => page.screenshot({ path: join(shotDir, `${name}.png`) });

	const api = {
		page, context, CACHE, hold, caption, keys, code, markCode, blur, moveTo, pointAt, clickOn, scroll, loading, chord,
		waitIdle, pause, resume, panel, rows, shot, problems,
		/** Milliseconds of recorded video so far, with paused stretches cut. Narration is placed on this clock. */
		vtime: vnow,
		get mouse() {
			return mouse;
		},
	};

	/** Logs in, runs `setup` when only some scenes are selected, records each scene and writes frames.txt. */
	async function run(scenes) {
		const only = process.env.SCENES?.split(',').filter(Boolean);
		await login?.(api);
		await waitIdle();
		if (only) await setup?.(api, only);
		await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
		for (const [name, scene] of Object.entries(scenes)) {
			if (only && !only.includes(name)) continue;
			const start = vnow();
			try {
				await scene(api);
			} catch (error) {
				problems.push(`${name}: ${error.message.split('\n')[0]}`);
				await shot(`fail-${name}`);
				break;
			}
			if (process.env.SHOTS) await shot(name);
			process.stdout.write(`${name} ${((vnow() - start) / 1000).toFixed(1)}s\n`);
		}
		pause();
		await cdp.send('Page.stopScreencast');
		await browser.close();

		const end = vt + 500;
		const lines = frames.map((frame, i) => {
			const next = frames[i + 1]?.t ?? end;
			return `file '${frame.file}'\nduration ${Math.max(0.001, (next - frame.t) / 1000).toFixed(3)}`;
		});
		if (frames.length) lines.push(`file '${frames.at(-1).file}'`);
		writeFileSync(join(CACHE, 'frames.txt'), `${lines.join('\n')}\n`);
		const unique = [...new Set(problems)];
		process.stdout.write(`${frames.length} frames, ${(end / 1000).toFixed(1)}s, ${unique.length} problems\n${unique.join('\n')}\n`);
		if (unique.length) process.exitCode = 1;
	}

	api.run = run;
	return api;
}
