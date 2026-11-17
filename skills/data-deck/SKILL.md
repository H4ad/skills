---
name: data-deck
description: Build a short teaching slide deck (Slidev) that explains a technical change with measured data from real examples, such as a CI optimization, a performance fix, an infra change or a proposal, then export it to PDF and optionally publish it as static HTML to Cloudflare Pages. Includes a template with animated before/after job timelines, a GitHub checks mock, contact sheets for checking layout, a GitHub Actions timing fetcher and a publish script. Use when the user asks for a presentation, slides, a deck or a talk about a change, wants to teach or present a problem and the time or cost saved, or asks to publish a deck.
---

# Data deck

A deck that teaches one change: the problem on a real example, the numbers, why
the obvious fix fails, the design, before and after on real examples, what it
saves, and how to roll it out. Every number comes from data you fetched, and every
estimate says it is one.

Scripts live in `scripts/` next to this file, the starting deck in `template/`.

```
scripts/scaffold.sh <deck-dir>                   copy the template, install, build once
scripts/gha-fetch.mjs --repo o/r --workflow x.yaml [--workflow ...] --since YYYY-MM-DD --out <dir>
scripts/contact-sheet.py <png-dir> <out-prefix> [slide numbers]
scripts/publish.sh <deck-dir> <folder-name>      build as HTML, deploy to Cloudflare Pages, check the URL
```

Publishing needs `PR_DOCS_DIR` (the Cloudflare Pages checkout), `PR_DOCS_HOST`
(the site URL) and `PR_DOCS_PROJECT` (the Pages project name).

## Workflow

1. **Check the idea before presenting it.** If the deck sells a proposal nobody
   has reviewed, review it first (Claude Code: `/code-review`). In the session this
   skill came from, the review found a hole that became the best slide ("Trap 3").
   A deck makes a wrong design look settled.

2. **Measure.** Put fetch and analysis scripts in `<repo>/.agent/tmp/<topic>-deck/`,
   so the numbers can be rerun. For CI, `gha-fetch.mjs` gets runs, jobs with
   timings, and each run's PR file list (same-repo PRs mapped by branch, merge queue
   runs by `gh-readonly-queue/.../pr-N-` branch). Then:
   - Replay the proposal on the data: which jobs would skip, runner time, median
     wait per category of change.
   - Pick the example for each category at the median, not the best case.
   - Look at failures in the data. Failures on code the PR did not touch make a
     strong slide, but read a few logs first: in the source session, 15 of 16
     "unrelated" build failures turned out to be real errors.
   - Write down the real window. The runs endpoint stops at 1000 runs, so "30 days"
     can come back as 3 weeks.

3. **Scaffold** in `~/scratch/<repo>-<topic>` (outside the repo, so `node_modules` and
   `dist` stay out of git): `scripts/scaffold.sh ~/scratch/<name>`. Put the
   example timelines in `data/examples.json` (shape in the template).

4. **Write the slides** in this order. Drop a slide rather than pad one.
   1. Cover: title and one subtitle line. No source, data or date label on the
      cover or any other slide; where the numbers came from goes in the report.
   2. One real example, small enough to read (a 3-file PR that ran 20 jobs).
   3. The numbers: three big figures, then the split by category.
   4. A second symptom if the data has one (failures on untouched code).
   5. The obvious fix, then each trap that breaks it, with its evidence.
   6. The design (mermaid), then the key code, then the non-obvious details.
   7. The safety net and the escape hatch.
   8. Before and after on 2 or 3 real examples, one click each.
   9. What it saves, with the case that does not improve stated plainly.
   10. Rollout, when order matters. Limits and open questions.

5. **Check every slide as an image**, not in your head:
   `pnpm png`, then `scripts/contact-sheet.py .shots/slide .shots/sheet` and read
   the sheets. Fix overflow, wrapped table cells and callouts that cover bars.
   Then `pnpm pdf` for a PDF with one page per click.

6. **Publish only when asked**, since the Pages site is public. Check the slides hold no
   local paths or private data, then `scripts/publish.sh ~/scratch/<name> <repo>-<topic>`.
   It builds with the right base path, deploys the whole Pages project as the
   deploy-docs skill does, and waits until the page and its first script answer
   200. Republishing the same deck updates the same folder.

7. **Report** the deck folder, the PDF path, the URL if published, how the numbers
   were made, and which ones are estimates.

## Slide rules

- One idea per slide. A slide that needs a scroll is two slides.
- Long expressions become shorthand: `if: <not merge queue> && <under 3000 files>`.
  Keep the real code in the patch, not on the slide.
- Inside an HTML block, markdown renders only with a blank line after the opening
  tag and before the closing one. Otherwise use `<code>`.
- Component state follows clicks with `clicks: N` in the slide frontmatter and
  `:after="$clicks >= 1"` on the component.
- `Timeline` bars: `{ group, name, start, end, skip?, added? }` in seconds. `skip`
  hatches the bar after the click, `added` shows a new job only after it, and
  `lead` is a new job that delays the others.
- `Checks` mimics the GitHub merge box: `state` is `success`, `pending`, `skipped`
  or `failure`, and `required` adds the badge.
- `.tight` on a wrapper shrinks a table, `.small-code` shrinks a code block.
- Persisted text follows the writing rules: no em dash, no banned words, sentence
  case titles.

## Gotchas

- pnpm's `minimumReleaseAge` rejects freshly published versions, so the scaffold
  installs without version pins.
- Slidev 53 can resolve `markdown-it` 15 under `@comark/markdown-it`, which fails
  with `ERR_PACKAGE_PATH_NOT_EXPORTED ... lib/token.mjs`. The scaffold detects it
  and pins `markdown-it` to `^14`.
- The default theme ships a CSS rule that lightningcss refuses
  (`Invalid token in pseudo element`), so the template's `vite.config.ts` turns CSS
  minification off. That file must not import `vite`: Slidev cannot resolve it
  from the deck folder.
- `routerMode: hash` in the headmatter makes slide links work on static hosting.
  Cloudflare Pages reads `_redirects` only at the site root, so `publish.sh`
  removes the one Slidev writes.
- Right after a deploy, the custom domain can answer 404 for new assets for a few
  seconds. `publish.sh` retries before it reports a failure.
- When editing slides with a script, `---` also appears in markdown table rows.
  Match `\n---\n` or a heading, never a bare `---`.
- To stop a preview server, kill it by port (`fuser -k 4040/tcp`). `pkill -f` with
  the server's command line also matches the shell that runs it.
