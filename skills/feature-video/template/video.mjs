// Walkthrough script: one entry per scene, recorded in order. `SCENES=a,b node video.mjs` records a subset,
// `SHOTS=1` also saves a screenshot after each scene to ~/.cache/feature-video/<dir>/shots.
import { createRecorder } from './lib/recorder.mjs';

// Your own dev server, never one the user is working in.
const BASE = 'http://localhost:3000';

const recorder = await createRecorder({
	base: BASE,
	// End of the data the video shows. Leave undefined when the backend has live data.
	now: undefined,
	// Requests to abort, such as a chat or analytics widget: [/widget-host/i].
	block: [],
	// For a login that is the user's own, drop `login` and pass the session saved by `node lib/auth.mjs`:
	// storageState: 'auth.json',
	// A test account. Read it from the environment or the repo's test fixtures, and match the app's login form.
	async login({ page }) {
		await page.goto(`${BASE}/login`);
		await page.getByLabel('Email').fill(process.env.VIDEO_EMAIL);
		await page.getByLabel('Password').fill(process.env.VIDEO_PASSWORD);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((url) => !url.pathname.startsWith('/login'));
	},
	// Runs unrecorded before a partial run, to create the state the skipped scenes would have left.
	async setup() {},
});

await recorder.run({
	async open({ page, loading, caption, hold, moveTo }) {
		await loading(() => page.goto(`${BASE}/`), { grace: 0 });
		await caption('One sentence that says what this scene shows');
		await moveTo(900, 450, 800);
		await hold(3000);
	},
});
