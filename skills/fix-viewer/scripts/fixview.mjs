#!/usr/bin/env node
// fix-viewer: stacked snapshots of proposed changes, rendered as one HTML page with
// side-by-side word-level diffs, plus a git-apply patch per change.
//
//   fixview.mjs init  <workdir> <path>...   snapshot repo paths into steps/00 (run inside the repo)
//   fixview.mjs step  <workdir>             copy the last step to the next one, print its path
//   fixview.mjs drop  <workdir> <NN>        take step NN out of the stack, renumber the rest
//   fixview.mjs build <workdir>             write patches/ and index.html from manifest.json
//
// Needs node 18+ and git. No packages.
import { spawnSync } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

const [command, workdirArg, ...rest] = process.argv.slice(2);

function fail(message) {
	console.error(`fixview: ${message}`);
	process.exit(1);
}

function git(args, options = {}) {
	const result = spawnSync('git', args, { encoding: 'utf8', ...options });
	return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

const pad2 = (n) => String(n).padStart(2, '0');

function listSteps(workdir) {
	const dir = join(workdir, 'steps');
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((name) => /^\d{2}$/.test(name))
		.sort();
}

function readManifest(workdir) {
	const path = join(workdir, 'manifest.json');
	if (!existsSync(path)) fail(`no manifest.json in ${workdir}`);
	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch (error) {
		fail(`manifest.json does not parse: ${error.message}`);
	}
}

function writeManifest(workdir, manifest) {
	writeFileSync(join(workdir, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
}

// ---------------------------------------------------------------- init

function init(workdir, paths) {
	const top = git(['rev-parse', '--show-toplevel']);
	if (top.status !== 0) fail('run init from inside the git repository the changes are for');
	const repoRoot = top.stdout.trim();
	if (paths.length === 0) fail('init needs at least one path to snapshot');

	const repoPaths = paths.map((p) => {
		const abs = resolve(p);
		if (!existsSync(abs)) fail(`no such path: ${p}`);
		const rel = relative(repoRoot, abs);
		if (rel.startsWith('..') || isAbsolute(rel)) fail(`${p} is outside ${repoRoot}`);
		return rel;
	});

	const steps = listSteps(workdir);
	const targets = steps.length === 0 ? ['00'] : steps;
	for (const step of targets) {
		for (const rel of repoPaths) {
			const dest = join(workdir, 'steps', step, rel);
			if (existsSync(dest)) {
				console.log(`  keep ${step}/${rel}`);
				continue;
			}
			cpSync(join(repoRoot, rel), dest, { recursive: true });
			console.log(`  copy ${rel} -> steps/${step}`);
		}
	}

	const manifestPath = join(workdir, 'manifest.json');
	if (existsSync(manifestPath)) {
		const manifest = readManifest(workdir);
		manifest.paths = [...new Set([...(manifest.paths ?? []), ...repoPaths])];
		writeManifest(workdir, manifest);
	} else {
		writeManifest(workdir, {
			title: 'Proposed changes',
			subtitle: '',
			repoRoot,
			paths: repoPaths,
			summary: [],
			fixes: [],
			dropped: [],
		});
	}
	console.log(`ready: ${workdir}`);
	console.log(`next: fixview.mjs step ${workdir}`);
}

// ---------------------------------------------------------------- step

function step(workdir) {
	const steps = listSteps(workdir);
	if (steps.length === 0) fail(`no steps in ${workdir}, run init first`);
	const last = steps.at(-1);
	const next = pad2(Number(last) + 1);
	cpSync(join(workdir, 'steps', last), join(workdir, 'steps', next), { recursive: true });
	console.log(join(workdir, 'steps', next));
}

// ---------------------------------------------------------------- diff

function stepDiff(workdir, from, to) {
	const result = git(
		['diff', '--no-index', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', '-U3', from, to],
		{ cwd: join(workdir, 'steps') },
	);
	if (result.status !== 0 && result.status !== 1) fail(result.stderr.trim());
	// git names the files by the step directories, so strip them to get repo paths.
	return result.stdout
		.split('\n')
		.map((line) =>
			/^(diff --git |--- |\+\+\+ |rename from |rename to )/.test(line)
				? line.replaceAll(`a/${from}/`, 'a/').replaceAll(`a/${to}/`, 'a/')
						.replaceAll(`b/${from}/`, 'b/').replaceAll(`b/${to}/`, 'b/')
						.replace(/^rename (from|to) \d{2}\//, 'rename $1 ')
				: line,
		)
		.join('\n');
}

// ---------------------------------------------------------------- drop

function drop(workdir, target) {
	const steps = listSteps(workdir);
	if (!/^\d{2}$/.test(target ?? '') || !steps.includes(target) || target === '00') {
		fail(`drop needs a step from 01 to ${steps.at(-1)}`);
	}
	const prev = pad2(Number(target) - 1);
	const patch = stepDiff(workdir, prev, target);
	const later = steps.filter((s) => s > target);

	// Check every later step first, so a conflict leaves the stack untouched. The ceiling
	// keeps git from finding a repository above the workdir: inside one, `git apply`
	// would read the patch paths from that repository's root.
	const patchFile = join(workdir, `.drop-${target}.patch`);
	writeFileSync(patchFile, patch);
	const env = { ...process.env, GIT_CEILING_DIRECTORIES: join(workdir, 'steps') };
	for (const s of later) {
		const check = git(['apply', '-R', '--check', patchFile], { cwd: join(workdir, 'steps', s), env });
		if (check.status !== 0) {
			rmSync(patchFile);
			fail(`step ${target} does not come out of step ${s} cleanly:\n${check.stderr.trim()}`);
		}
	}
	for (const s of later) {
		git(['apply', '-R', patchFile], { cwd: join(workdir, 'steps', s), env });
	}
	rmSync(patchFile);
	rmSync(join(workdir, 'steps', target), { recursive: true });
	for (const s of later) {
		renameSync(join(workdir, 'steps', s), join(workdir, 'steps', pad2(Number(s) - 1)));
	}

	if (existsSync(join(workdir, 'manifest.json'))) {
		const manifest = readManifest(workdir);
		const removed = manifest.fixes.filter((f) => f.step === target);
		manifest.fixes = manifest.fixes
			.filter((f) => f.step !== target)
			.map((f) => (f.step > target ? { ...f, step: pad2(Number(f.step) - 1) } : f));
		writeManifest(workdir, manifest);
		for (const fix of removed) {
			console.log(`removed "${fix.title}" from fixes. Add it to dropped with the reason.`);
		}
	}
	console.log(`dropped step ${target}, ${later.length} later step(s) renumbered`);
}

// ---------------------------------------------------------------- parse and render

function parsePatch(text) {
	const files = [];
	let file;
	let hunk;
	for (const line of text.split('\n')) {
		if (line.startsWith('diff --git ')) {
			const path = line.slice(line.lastIndexOf(' b/') + 3);
			file = { path, hunks: [], adds: 0, dels: 0, note: '' };
			files.push(file);
			hunk = undefined;
		} else if (!file) {
			continue;
		} else if (line.startsWith('new file')) {
			file.note = 'new file';
		} else if (line.startsWith('deleted file')) {
			file.note = 'deleted';
		} else if (line.startsWith('Binary files')) {
			file.note = 'binary, not shown';
		} else if (line.startsWith('rename from')) {
			file.note = `renamed from ${line.slice('rename from '.length)}`;
		} else if (line.startsWith('@@')) {
			const m = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/.exec(line);
			hunk = { oldStart: +m[1], newStart: +m[2], header: m[3].trim(), lines: [] };
			file.hunks.push(hunk);
		} else if (line.startsWith('--- ') || line.startsWith('+++ ')) {
			hunk = undefined;
		} else if (hunk && /^[ +-]/.test(line)) {
			hunk.lines.push({ kind: line[0], text: line.slice(1) });
			if (line[0] === '+') file.adds++;
			if (line[0] === '-') file.dels++;
		}
	}
	return files;
}

const esc = (s) =>
	String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// Prose fields take `code` spans and nothing else, so text never turns into markup.
const prose = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

let TAB = '  ';
const tabs = (s) => s.replaceAll('\t', TAB);

const tokenize = (s) => s.match(/\s+|[A-Za-z0-9_$]+|[^\sA-Za-z0-9_$]/g) ?? [];

// Token-level LCS. Lines in a diff are short, and very long pairs fall back to
// marking the whole line, which is what a reader would see anyway.
function lcsOps(a, b) {
	const n = a.length;
	const m = b.length;
	if (n * m > 60000) return null;
	const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
		}
	}
	const ops = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (a[i] === b[j]) {
			ops.push(['=', a[i]]);
			i++;
			j++;
		} else if (dp[i + 1][j] >= dp[i][j + 1]) {
			ops.push(['-', a[i++]]);
		} else {
			ops.push(['+', b[j++]]);
		}
	}
	while (i < n) ops.push(['-', a[i++]]);
	while (j < m) ops.push(['+', b[j++]]);
	return ops;
}

function similarity(a, b) {
	const ops = lcsOps(tokenize(a), tokenize(b));
	if (!ops) return 0;
	return ops.reduce((sum, [op, tok]) => sum + (op === '=' ? tok.trim().length : 0), 0);
}

function wordDiff(oldText, newText) {
	const ops = lcsOps(tokenize(tabs(oldText)), tokenize(tabs(newText)));
	if (!ops) return [`<mark>${esc(tabs(oldText))}</mark>`, `<mark>${esc(tabs(newText))}</mark>`];
	let left = '';
	let right = '';
	// Merge runs so a changed phrase is one mark, not one per token.
	let run = { op: null, text: '' };
	const flush = () => {
		if (!run.op) return;
		const v = esc(run.text);
		if (run.op === '=') {
			left += v;
			right += v;
		} else if (run.op === '-') left += `<mark>${v}</mark>`;
		else right += `<mark>${v}</mark>`;
		run = { op: null, text: '' };
	};
	for (const [op, tok] of ops) {
		if (op !== run.op) flush();
		run.op = op;
		run.text += tok;
	}
	flush();
	return [left, right];
}

// Rows of [oldNo, oldHtml, oldKind, newNo, newHtml, newKind].
function hunkRows(hunk) {
	const rows = [];
	let o = hunk.oldStart;
	let n = hunk.newStart;
	const lines = hunk.lines;
	for (let i = 0; i < lines.length; ) {
		if (lines[i].kind === ' ') {
			const html = esc(tabs(lines[i].text));
			rows.push([o++, html, 'ctx', n++, html, 'ctx']);
			i++;
			continue;
		}
		const dels = [];
		const adds = [];
		while (i < lines.length && lines[i].kind === '-') dels.push(lines[i++].text);
		while (i < lines.length && lines[i].kind === '+') adds.push(lines[i++].text);
		// Slide the shorter run to where its lines match best, so an inserted comment is
		// not paired with the line it sits above.
		const shorter = dels.length < adds.length ? dels : adds;
		const longer = shorter === dels ? adds : dels;
		let best = 0;
		let bestScore = -1;
		for (let offset = 0; offset <= longer.length - shorter.length; offset++) {
			const score = shorter.reduce((sum, line, k) => sum + similarity(line, longer[offset + k]), 0);
			if (score > bestScore) {
				best = offset;
				bestScore = score;
			}
		}
		const padRun = (run) =>
			run === shorter
				? [
						...Array(best).fill(undefined),
						...run,
						...Array(longer.length - shorter.length - best).fill(undefined),
					]
				: run;
		const left = padRun(dels);
		const right = padRun(adds);
		for (let k = 0; k < longer.length; k++) {
			const d = left[k];
			const a = right[k];
			if (d !== undefined && a !== undefined) {
				const [l, r] = wordDiff(d, a);
				rows.push([o++, l, 'del', n++, r, 'add']);
			} else if (d !== undefined) {
				rows.push([o++, esc(tabs(d)), 'del', '', '', 'empty']);
			} else {
				rows.push(['', '', 'empty', n++, esc(tabs(a)), 'add']);
			}
		}
	}
	return rows;
}

function renderFile(file) {
	let split = '';
	let unified = '';
	for (const hunk of file.hunks) {
		const label = `@@ ${esc(hunk.header)}`;
		split += `<tr class="hunk"><td colspan="4">${label}</td></tr>`;
		unified += `<tr class="hunk"><td colspan="3">${label}</td></tr>`;
		const rows = hunkRows(hunk);
		for (const [on, oh, ok, nn, nh, nk] of rows) {
			split += `<tr><td class="ln ${ok}">${on}</td><td class="code ${ok}">${oh}</td><td class="ln ${nk}">${nn}</td><td class="code ${nk}">${nh}</td></tr>`;
		}
		// Unified keeps git's order: a run of deletions, then its additions.
		const dels = [];
		const adds = [];
		const flush = () => {
			for (const r of dels) unified += `<tr><td class="ln del">${r[0]}</td><td class="ln del"></td><td class="code del"><span class="sign">-</span>${r[1]}</td></tr>`;
			for (const r of adds) unified += `<tr><td class="ln add"></td><td class="ln add">${r[3]}</td><td class="code add"><span class="sign">+</span>${r[4]}</td></tr>`;
			dels.length = 0;
			adds.length = 0;
		};
		for (const r of rows) {
			if (r[2] === 'ctx') {
				flush();
				unified += `<tr><td class="ln">${r[0]}</td><td class="ln">${r[3]}</td><td class="code"><span class="sign"> </span>${r[1]}</td></tr>`;
			} else {
				if (r[2] === 'del') dels.push(r);
				if (r[5] === 'add') adds.push(r);
			}
		}
		flush();
	}
	const note = file.note ? `<span class="note">${esc(file.note)}</span>` : '';
	const body = file.hunks.length
		? `<div class="scroll"><table class="diff split"><colgroup><col class="lncol"><col><col class="lncol"><col></colgroup>${split}</table>
<table class="diff unified"><colgroup><col class="lncol"><col class="lncol"><col></colgroup>${unified}</table></div>`
		: '';
	return `<details class="file" open>
<summary><span class="path">${esc(file.path)}${note}</span><span class="counts"><span class="plus">+${file.adds}</span> <span class="minus">-${file.dels}</span></span></summary>
${body}
</details>`;
}

const DEFAULT_LABELS = {
	claim: 'Review said',
	found: 'What I checked',
	change: 'The change',
	tests: 'Tests',
	decision: 'Your call',
	why: 'Why no change',
	proposed: 'Proposed changes, apply in order',
	droppedGroup: 'Dropped after checking',
	droppedChip: 'Dropped',
	screenshots: 'Screenshots',
	before: 'Before',
	after: 'After',
};

const STATUSES = new Set(['fix', 'doc', 'cleanup', 'risk']);

function box(label, value, className = '') {
	if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) {
		return '';
	}
	const content = Array.isArray(value)
		? `<ul>${value.map((v) => `<li>${prose(v)}</li>`).join('')}</ul>`
		: `<p>${prose(value)}</p>`;
	return `<div class="box ${className}"><h3>${esc(label)}</h3>${content}</div>`;
}

const IMAGE_TYPES = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
};

// Images are inlined as data URIs so the page stays one file that can be moved or sent.
function imageTag(workdir, src, alt, warnings, where) {
	const path = isAbsolute(src) ? src : join(workdir, src);
	const type = IMAGE_TYPES[extname(path).toLowerCase()];
	if (!type) {
		warnings.push(`${where}: ${src} is not one of ${Object.keys(IMAGE_TYPES).join(', ')}`);
		return '';
	}
	if (!existsSync(path)) {
		warnings.push(`${where}: screenshot ${src} does not exist`);
		return `<div class="missing">missing: ${esc(src)}</div>`;
	}
	const data = readFileSync(path).toString('base64');
	return `<img src="data:${type};base64,${data}" alt="${esc(alt)}" loading="lazy">`;
}

// Each entry is { src, caption } for one image, or { before, after, caption } for a pair shown
// side by side. A bare string is a src.
function screenshots(workdir, list, labels, warnings, where) {
	if (!Array.isArray(list) || !list.length) return '';
	const shots = list.map((raw) => {
		const shot = typeof raw === 'string' ? { src: raw } : raw;
		const caption = shot.caption ? `<figcaption>${prose(shot.caption)}</figcaption>` : '';
		if (shot.before || shot.after) {
			const side = (label, src) =>
				src
					? `<div class="side"><div class="side-label">${esc(label)}</div>${imageTag(workdir, src, `${label}: ${shot.caption ?? src}`, warnings, where)}</div>`
					: '';
			return `<figure class="shot pair"><div class="sides">${side(shot.beforeLabel ?? labels.before, shot.before)}${side(shot.afterLabel ?? labels.after, shot.after)}</div>${caption}</figure>`;
		}
		if (!shot.src) {
			warnings.push(`${where}: a screenshot entry has neither src nor before/after`);
			return '';
		}
		return `<figure class="shot">${imageTag(workdir, shot.src, shot.caption ?? shot.src, warnings, where)}${caption}</figure>`;
	});
	return `<div class="shots"><h3>${esc(labels.screenshots)}</h3>${shots.join('')}</div>`;
}

function slugify(s) {
	return String(s)
		.toLowerCase()
		.replace(/`/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 50);
}

// ---------------------------------------------------------------- build

function build(workdir) {
	const manifest = readManifest(workdir);
	const steps = listSteps(workdir);
	if (steps.length < 2) fail('need steps/00 and at least one change step');
	const labels = { ...DEFAULT_LABELS, ...(manifest.labels ?? {}) };
	TAB = ' '.repeat(manifest.tabSize ?? 2);
	const repoRoot = manifest.repoRoot;
	const warnings = [];

	const fixes = [...(manifest.fixes ?? [])].sort((a, b) => a.step.localeCompare(b.step));
	const described = new Set(fixes.map((f) => f.step));
	for (const s of steps.slice(1)) {
		if (!described.has(s)) warnings.push(`step ${s} has no entry in manifest.fixes`);
	}
	for (const f of fixes) {
		if (!steps.includes(f.step)) fail(`manifest names step ${f.step}, which does not exist`);
		if (f.status && !STATUSES.has(f.status)) {
			warnings.push(`step ${f.step}: status "${f.status}" is not one of ${[...STATUSES].join(', ')}`);
		}
	}

	// The patches only apply to the tree the baseline was taken from.
	if (repoRoot && existsSync(repoRoot)) {
		for (const rel of manifest.paths ?? []) {
			const live = join(repoRoot, rel);
			const base = join(workdir, 'steps', '00', rel);
			const cmp = git(['diff', '--no-index', '--quiet', base, live]);
			if (cmp.status === 1) warnings.push(`${rel} changed in the repo since init, so the patches may not apply`);
		}
	}

	const patchDir = join(workdir, 'patches');
	rmSync(patchDir, { recursive: true, force: true });
	mkdirSync(patchDir, { recursive: true });
	const insideRepo = repoRoot && !relative(repoRoot, resolve(workdir)).startsWith('..');
	const patchRef = (name) =>
		insideRepo ? relative(repoRoot, join(resolve(workdir), 'patches', name)) : join(resolve(workdir), 'patches', name);

	const nav = [];
	const sections = [];
	const ordered = steps.slice(1);
	for (const [index, s] of ordered.entries()) {
		const fix = fixes.find((f) => f.step === s) ?? { step: s, title: `Step ${s}` };
		const patch = stepDiff(workdir, steps[index], s);
		const name = `${s}-${fix.slug ?? slugify(fix.title)}.patch`;
		writeFileSync(join(patchDir, name), patch);
		const files = parsePatch(patch);
		const adds = files.reduce((sum, f) => sum + f.adds, 0);
		const dels = files.reduce((sum, f) => sum + f.dels, 0);
		const status = fix.status ?? 'fix';
		const statusLabel = fix.statusLabel ?? status;
		const id = `fix-${index + 1}`;
		nav.push(
			`<a href="#${id}"><span class="num">${index + 1}</span><span class="t">${prose(fix.title)}</span><span class="chip ${esc(status)}">${esc(statusLabel)}</span></a>`,
		);
		const apply = `git apply ${patchRef(name)}`;
		const meta = [fix.ref, fix.where].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('');
		sections.push(`<section id="${id}" class="entry">
<header><h2><span class="num">${index + 1}</span>${prose(fix.title)}</h2>
<div class="meta"><span class="chip ${esc(status)}">${esc(statusLabel)}</span>${meta}<span class="plus">+${adds}</span><span class="minus">-${dels}</span></div></header>
<div class="grid">
${box(labels.claim, fix.claim)}${box(labels.found, fix.found)}${box(labels.change, fix.change)}${box(labels.tests, fix.tests)}${box(labels.decision, fix.decision, 'decision')}
</div>
${screenshots(workdir, fix.screenshots, labels, warnings, `step ${s}`)}
<div class="apply"><code>${esc(apply)}</code><button data-copy="${esc(apply)}">Copy</button></div>
${files.length ? files.map(renderFile).join('\n') : '<p class="empty-step">This step changes no file.</p>'}
</section>`);
	}

	writeFileSync(join(patchDir, 'all.patch'), stepDiff(workdir, '00', steps.at(-1)));

	for (const [index, d] of (manifest.dropped ?? []).entries()) {
		const id = `drop-${index + 1}`;
		nav.push(
			`<a href="#${id}"><span class="num">×</span><span class="t">${prose(d.title)}</span><span class="chip dropped">${esc(labels.droppedChip)}</span></a>`,
		);
		const meta = [d.ref, d.where].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('');
		sections.push(`<section id="${id}" class="entry">
<header><h2><span class="num">×</span>${prose(d.title)}</h2>
<div class="meta"><span class="chip dropped">${esc(labels.droppedChip)}</span>${meta}</div></header>
<div class="grid">${box(labels.claim, d.claim)}${box(labels.why, d.why)}</div>
${screenshots(workdir, d.screenshots, labels, warnings, `dropped ${index + 1}`)}
</section>`);
	}

	const allApply = `git apply ${patchRef('all.patch')}`;
	const summary =
		(manifest.summary ?? []).map((p) => `<p>${prose(p)}</p>`).join('\n') +
		screenshots(workdir, manifest.screenshots, labels, warnings, 'summary');
	const droppedNav = nav.slice(ordered.length);
	const html = TEMPLATE.replaceAll('{{TITLE}}', esc(manifest.title ?? 'Proposed changes'))
		.replace('{{SUBTITLE}}', prose(manifest.subtitle ?? ''))
		.replace('{{PROPOSED_LABEL}}', esc(labels.proposed))
		.replace('{{NAV_FIXES}}', nav.slice(0, ordered.length).join('\n'))
		.replace(
			'{{NAV_DROPPED}}',
			droppedNav.length ? `<div class="group">${esc(labels.droppedGroup)}</div>\n${droppedNav.join('\n')}` : '',
		)
		.replace('{{SUMMARY}}', summary)
		.replaceAll('{{ALL_APPLY}}', esc(allApply))
		.replace('{{SECTIONS}}', sections.join('\n'));
	writeFileSync(join(workdir, 'index.html'), html);

	if (repoRoot && existsSync(repoRoot)) {
		const check = git(['apply', '--check', join(resolve(workdir), 'patches', 'all.patch')], { cwd: repoRoot });
		if (check.status !== 0) warnings.push(`all.patch does not apply to the repo right now:\n${check.stderr.trim()}`);
	}

	console.log(`wrote ${join(workdir, 'index.html')}`);
	console.log(`wrote ${ordered.length + 1} patches in ${patchDir}`);
	for (const w of warnings) console.log(`warning: ${w}`);
}

const TEMPLATE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{TITLE}}</title>
<style>
:root { color-scheme: light dark; --bg:#fff; --fg:#1f2328; --muted:#59636e; --line:#d1d9e0; --panel:#f6f8fa;
  --add:#dafbe1; --addmark:#aceebb; --del:#ffebe9; --delmark:#ff818266; --hunk:#ddf4ff; --accent:#0969da;
  --fix:#1a7f37; --doc:#9a6700; --cleanup:#8250df; --risk:#cf222e; --dropped:#6e7781; }
@media (prefers-color-scheme: dark) { :root { --bg:#0d1117; --fg:#e6edf3; --muted:#9198a1; --line:#30363d; --panel:#151b23;
  --add:#12261e; --addmark:#2ea04366; --del:#25171c; --delmark:#f8514966; --hunk:#121d2f; --accent:#4493f8;
  --fix:#3fb950; --doc:#d29922; --cleanup:#ab7df8; --risk:#f85149; --dropped:#9198a1; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--fg); font:14px/1.5 system-ui, sans-serif; display:grid; grid-template-columns: 330px 1fr; }
nav { position:sticky; top:0; height:100vh; overflow:auto; border-right:1px solid var(--line); padding:16px 12px; background:var(--panel); }
nav h1 { font-size:15px; margin:0 0 4px; }
nav .sub { color:var(--muted); font-size:12px; margin-bottom:12px; }
nav a { display:grid; grid-template-columns: 22px 1fr; gap:2px 6px; padding:8px; border-radius:6px; color:inherit; text-decoration:none; }
nav a:hover { background:var(--bg); }
nav a .chip { grid-column:2; justify-self:start; }
nav .group { margin:14px 8px 4px; font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
nav .controls { display:flex; gap:6px; margin:10px 0; }
nav button, .apply button { font:inherit; font-size:12px; padding:3px 10px; border:1px solid var(--line); background:var(--bg); color:var(--fg); border-radius:6px; cursor:pointer; }
nav button[aria-pressed=true] { border-color:var(--accent); color:var(--accent); }
.num { font-weight:600; color:var(--muted); }
main { padding:24px 32px 80px; min-width:0; }
.summary { border:1px solid var(--line); border-radius:8px; padding:12px 16px; background:var(--panel); margin-bottom:24px; }
.summary p { margin:4px 0; }
.entry { margin-bottom:40px; scroll-margin-top:16px; }
.entry header h2 { font-size:18px; margin:0 0 6px; display:flex; gap:10px; align-items:baseline; }
.meta { display:flex; flex-wrap:wrap; gap:10px; align-items:center; color:var(--muted); font-size:12px; margin-bottom:12px; }
.chip { font-size:11px; font-weight:600; padding:1px 8px; border-radius:999px; border:1px solid currentColor; }
.chip.fix { color:var(--fix); } .chip.doc { color:var(--doc); } .chip.cleanup { color:var(--cleanup); }
.chip.risk { color:var(--risk); } .chip.dropped { color:var(--dropped); }
.plus { color:var(--fix); font-weight:600; } .minus { color:var(--risk); font-weight:600; }
.grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:12px; margin-bottom:12px; }
.box { border:1px solid var(--line); border-radius:8px; padding:10px 14px; }
.box h3 { margin:0 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
.box p, .box ul { margin:0; } .box ul { padding-left:18px; } .box li + li { margin-top:4px; }
.box.decision { border-color:var(--doc); }
code { font:12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; background:var(--panel); border:1px solid var(--line); border-radius:4px; padding:0 4px; }
.apply { display:flex; gap:8px; align-items:center; margin:8px 0 12px; }
.file { border:1px solid var(--line); border-radius:8px; margin-bottom:12px; overflow:hidden; }
.file summary { display:flex; justify-content:space-between; padding:8px 12px; background:var(--panel); cursor:pointer; font:12px ui-monospace, monospace; border-bottom:1px solid var(--line); }
.file .note { margin-left:10px; color:var(--muted); font-style:italic; }
.scroll { overflow-x:auto; }
table.diff { width:100%; border-collapse:collapse; table-layout:fixed; font:12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; }
col.lncol { width:46px; }
td { padding:0 8px; vertical-align:top; }
td.code { white-space:pre-wrap; overflow-wrap:anywhere; }
td.ln { text-align:right; color:var(--muted); user-select:none; }
td.add { background:var(--add); } td.del { background:var(--del); }
td.empty { background:var(--panel); }
td.add mark { background:var(--addmark); color:inherit; border-radius:2px; }
td.del mark { background:var(--delmark); color:inherit; border-radius:2px; }
tr.hunk td { background:var(--hunk); color:var(--muted); padding:4px 8px; }
.split td.code + td.ln { border-left:1px solid var(--line); }
.sign { display:inline-block; width:1.2em; color:var(--muted); user-select:none; }
.empty-step { color:var(--muted); font-style:italic; }
.shots { margin:0 0 12px; }
.shots h3 { margin:0 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
.shot { margin:0 0 12px; border:1px solid var(--line); border-radius:8px; padding:10px; background:var(--panel); }
.shot img { display:block; max-width:100%; height:auto; border-radius:4px; cursor:zoom-in; }
.shot figcaption { margin-top:6px; color:var(--muted); font-size:12px; }
.shot .sides { display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:10px; align-items:start; }
.shot .side-label { font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); margin-bottom:4px; }
.shot .missing { color:var(--risk); font:12px ui-monospace, monospace; }
#zoom { position:fixed; inset:0; background:#000c; display:none; place-items:center; padding:24px; cursor:zoom-out; z-index:10; }
#zoom.open { display:grid; }
#zoom img { max-width:100%; max-height:100%; }
body.unified table.split, body:not(.unified) table.unified { display:none; }
@media (max-width: 1000px) { body { grid-template-columns: 1fr; } nav { position:static; height:auto; } }
</style></head>
<body>
<nav>
<h1>{{TITLE}}</h1>
<div class="sub">{{SUBTITLE}}</div>
<div class="controls"><button id="split" aria-pressed="true">Split</button><button id="unified" aria-pressed="false">Unified</button><button id="collapse">Collapse files</button></div>
<div class="group">{{PROPOSED_LABEL}}</div>
{{NAV_FIXES}}
{{NAV_DROPPED}}
</nav>
<main>
<div class="summary">
{{SUMMARY}}
<div class="apply"><code>{{ALL_APPLY}}</code><button data-copy="{{ALL_APPLY}}">Copy</button></div>
</div>
{{SECTIONS}}
</main>
<div id="zoom"><img alt=""></div>
<script>
const zoom = document.getElementById('zoom');
document.querySelectorAll('.shot img').forEach((img) => (img.onclick = () => {
  zoom.firstElementChild.src = img.src;
  zoom.firstElementChild.alt = img.alt;
  zoom.classList.add('open');
}));
zoom.onclick = () => zoom.classList.remove('open');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') zoom.classList.remove('open'); });
const setMode = (unified) => {
  document.body.classList.toggle('unified', unified);
  document.getElementById('split').setAttribute('aria-pressed', String(!unified));
  document.getElementById('unified').setAttribute('aria-pressed', String(unified));
};
document.getElementById('split').onclick = () => setMode(false);
document.getElementById('unified').onclick = () => setMode(true);
document.getElementById('collapse').onclick = (e) => {
  const files = [...document.querySelectorAll('details.file')];
  const open = files.some((f) => f.open);
  files.forEach((f) => (f.open = !open));
  e.target.textContent = open ? 'Expand files' : 'Collapse files';
};
document.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => {
  await navigator.clipboard.writeText(b.dataset.copy);
  b.textContent = 'Copied';
  setTimeout(() => (b.textContent = 'Copy'), 1200);
}));
</script>
</body></html>`;

// ---------------------------------------------------------------- main

if (!command || !workdirArg) {
	console.log('usage: fixview.mjs <init|step|drop|build> <workdir> [args]');
	process.exit(command ? 1 : 0);
}
const workdir = resolve(workdirArg);
switch (command) {
	case 'init':
		mkdirSync(workdir, { recursive: true });
		init(workdir, rest);
		break;
	case 'step':
		step(workdir);
		break;
	case 'drop':
		drop(workdir, rest[0]);
		break;
	case 'build':
		build(workdir);
		break;
	default:
		fail(`unknown command ${command}`);
}
