#!/usr/bin/env node
// Fetch GitHub Actions runs, their jobs and each run's PR file list, for decks
// that measure CI time. Needs an authenticated `gh`.
//
// usage: gha-fetch.mjs --repo owner/name --workflow goci.yaml [--workflow ...]
//                      --since 2026-09-07 --out <dir>
//
// Writes <out>/runs-<workflow>.json, jobs-<workflow>.json and prfiles.json.
// Re-running skips files that already exist, so delete one to refresh it.
// The runs endpoint returns at most 1000 runs per query, so a busy repo yields
// a shorter window than --since asks for. The script prints the real window.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const run = promisify(execFile);
const args = { workflow: [] };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k === 'workflow') args.workflow.push(process.argv[i + 1]);
  else args[k] = process.argv[i + 1];
}
if (!args.repo || !args.since || !args.out || !args.workflow.length) {
  console.error('usage: gha-fetch.mjs --repo owner/name --workflow file.yaml --since YYYY-MM-DD --out dir');
  process.exit(2);
}
mkdirSync(args.out, { recursive: true });

const gh = async (a) => (await run('gh', a, { maxBuffer: 1 << 28 })).stdout;
const lines = (s) => s.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const pool = async (items, n, fn) => {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]).catch((e) => ({ error: String(e).slice(0, 200) }));
    }
  }));
  return out;
};
const file = (f) => `${args.out}/${f}`;
const load = (f) => JSON.parse(readFileSync(file(f)));

const prs = lines(await gh(['pr', 'list', '-R', args.repo, '--state', 'all', '-L', '1000', '--search', `updated:>=${args.since}`,
  '--json', 'number,headRefName,createdAt,isCrossRepository', '--jq', '.[] | tojson']));
const byBranch = {};
for (const p of prs) (byBranch[p.headRefName] ||= []).push(p);

for (const wf of args.workflow) {
  const rf = `runs-${wf}.json`;
  if (!existsSync(file(rf))) {
    const runs = lines(await gh(['api', '--paginate', `repos/${args.repo}/actions/workflows/${wf}/runs?created=>=${args.since}&per_page=100`,
      '--jq', '.workflow_runs[] | {id, event, conclusion, head_sha, head_branch, run_started_at, run_attempt, prs: [.pull_requests[].number]}']));
    for (const r of runs) {
      if (r.prs.length) continue;
      const mq = r.head_branch?.match(/^gh-readonly-queue\/.+\/pr-(\d+)-/);
      if (mq) { r.prs = [+mq[1]]; continue; }
      const c = (byBranch[r.head_branch] || []).filter((p) => !p.isCrossRepository && p.createdAt <= r.run_started_at)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (c.length) r.prs = [c[0].number];
    }
    writeFileSync(file(rf), JSON.stringify(runs));
    const t = runs.map((r) => r.run_started_at).sort();
    console.log(`${wf}: ${runs.length} runs, ${t[0]} to ${t.at(-1)}`);
  }
  const jf = `jobs-${wf}.json`;
  if (!existsSync(file(jf))) {
    const todo = load(rf).filter((r) => r.conclusion && !['skipped', 'action_required'].includes(r.conclusion));
    const res = await pool(todo, 8, async (r) => ({
      id: r.id,
      jobs: lines(await gh(['api', `repos/${args.repo}/actions/runs/${r.id}/jobs?per_page=100&filter=latest`,
        '--jq', '.jobs[] | {name, conclusion, created_at, started_at, completed_at}'])),
    }));
    writeFileSync(file(jf), JSON.stringify(res));
    console.log(`${wf}: jobs for ${res.length} runs, ${res.filter((x) => x.error).length} errors`);
  }
}

const pf = 'prfiles.json';
const have = new Map(existsSync(file(pf)) ? load(pf).map((x) => [x.n, x]) : []);
const need = [...new Set(args.workflow.flatMap((wf) => load(`runs-${wf}.json`).flatMap((r) => r.prs)))].filter((n) => !have.has(n));
const got = await pool(need, 8, async (n) => ({
  n,
  files: lines(await gh(['api', '--paginate', `repos/${args.repo}/pulls/${n}/files?per_page=100`, '--jq', '.[] | {f: .filename, p: .previous_filename}']))
    .flatMap((x) => [x.f, x.p].filter(Boolean)),
}));
got.forEach((x, i) => have.set(need[i], { n: need[i], ...x }));
writeFileSync(file(pf), JSON.stringify([...have.values()]));
console.log(`prfiles: ${have.size} PRs, ${[...have.values()].filter((x) => x.error).length} errors`);
