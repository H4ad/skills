---
name: fix-viewer
description: Present proposed code changes as one self-contained HTML page with side-by-side, word-level diffs, a reasoning panel per change (what was claimed, what was checked, the change, tests, open decisions), status chips, a list of dropped findings with the reason, and a stacked git-apply patch per change. Use it whenever the user asks you to propose a code change, even a single one, and after a code review, an audit or a bug hunt, whenever fixes are proposed and the user should judge them before anything touches the tree. Also use it when the user asks to see, visualize, compare or walk through the fixes, diffs or changes you propose, or asks for a better way to look at review findings than a list in chat. For GitHub issues, PR bodies and comments, use gh-change-viewer instead.
---

# Fix viewer

Turns a batch of proposed changes into a page the user can read like a pull request
before deciding what lands: one section per change with its reasoning and its diff,
and a `git apply` command for each. Nothing touches the working tree until the user
says so.

Everything runs through `scripts/fixview.mjs` next to this file. It needs node 18+
and git, and no packages.

```
node <skill-dir>/scripts/fixview.mjs init  <workdir> <path>...   # run from inside the repo
node <skill-dir>/scripts/fixview.mjs step  <workdir>             # prints the new step dir
node <skill-dir>/scripts/fixview.mjs drop  <workdir> <NN>
node <skill-dir>/scripts/fixview.mjs build <workdir>
```

## How the work is laid out

```
<workdir>/
  steps/00/<repo paths>   untouched snapshot of every path a change may touch
  steps/01/<repo paths>   00 plus change 1
  steps/02/<repo paths>   01 plus change 2, and so on
  manifest.json           the words: titles, reasoning, status, dropped findings
  patches/NN-<slug>.patch one per step, plus all.patch (00 to the last step)
  index.html              the page
```

Each step is a full copy of the one before it with one more change, so every patch
reads on its own, and the patches apply in order. Edit only the files under the
newest step directory, never the live tree: the point is that the user decides.

## Workflow

1. **Pick the workdir.** Use `<repo>/.agent/tmp/<topic>-fixes/` when the project has
   an `.agent` directory, since that is outside git and reaches the other machine.
   Otherwise put it outside the repository. Never inside a tracked directory.

2. **Snapshot.** From the repo root, `init` the workdir with every path any change
   could touch: the component or package directory, its docs, its stories. Whole
   directories are cheap, and a file missing from `00` cannot get a diff later.
   If you do need another path later, run `init` again with it. It copies the path
   into every existing step, which is only right while that path has no change yet.

3. **One change per step.** Run `step`, edit the files under the printed directory,
   repeat. Keep one finding per step, tests and docs for that finding included, so
   its patch can be judged and applied alone.

4. **Verify before you present.** The page looks authoritative, so an unverified
   diff on it misleads more than a sentence in chat would. In the session this
   skill came from, two of eleven review findings were wrong and one first-draft
   fix failed its own test; only running the code showed it. For each change:
   - Check claims about libraries, browsers or runtimes in the installed source or
     with a small probe, not from memory.
   - Run the project's tests against the final step. A copy of the step directory
     placed beside the original (a sibling, so relative imports still resolve)
     usually works; delete the copy afterwards.
   - Run each new test against the original code too. A test that passes on both
     does not prove the fix.
   - Run the type checker, linter and formatter the project uses.
   - When a change is visible (layout, colour, spacing, copy), capture before and
     after screenshots of the same element at the same size and attach them to the
     entry with `screenshots`. A 2px offset is easy to miss in a diff and obvious
     in a pair of images. Save them under `<workdir>/shots/`, never in the repo.
     If the change is CSS only, injecting the step's rules into a running dev
     server is enough; otherwise build the step or render it from the copy.
   When a change turns out wrong, `drop` it: it reverse-applies the step from every
   later step, renumbers them and removes the manifest entry. Then add the finding
   to `dropped` with what you measured. A finding the user sees dropped with
   evidence is worth more than one that silently disappears.

5. **Write `manifest.json`.** Shape below, full example in
   `references/example-manifest.json`. Write for a reader who was not in the
   session: concrete evidence, what you ran, and what you could not run.

6. **Build and look at it.** Run `build`, read its warnings, then open the page
   (`xdg-open` on Linux, `open` on macOS). If a browser tool is available, take a
   screenshot and check the page before you hand it over.

7. **Report in chat, briefly.** Path to the page, how many changes and how many
   dropped, the one-line result of verification, the `git apply` command for
   `all.patch`, and any open decision. The page holds the detail, so the chat
   message should not repeat it.

## Applying later

When the user picks changes, run `build` first: it warns when a snapshotted path
changed in the repo since `init`, and checks that `all.patch` still applies. Then,
from the repo root, `git apply` the chosen patches in step order, or `all.patch`
for everything. A patch can depend on an earlier one, and `git apply --check`
reports that before anything is written.

Afterwards, compare the live paths with the last applied step (`diff -r`), run the
project's checks on the real tree, and update any docs that describe behaviour a
change altered. Commit only if the user's rules for the project allow it.

If the tree moved and the patches no longer apply, start a new workdir from the
current tree and replay each change, using the old patches as the reference.

## manifest.json

```json
{
  "title": "RadioCards review: proposed fixes",
  "subtitle": "feat/radio-cards, `packages/ui/src/radio-cards`. Nothing applied.",
  "repoRoot": "/abs/path/to/repo",
  "paths": ["packages/ui/src/radio-cards"],
  "summary": ["Paragraph shown above the changes.", "Verification: ..."],
  "fixes": [
    {
      "step": "01",
      "slug": "required-only-while-empty",
      "status": "fix",
      "statusLabel": "Fix, engine-dependent",
      "title": "Drop `required` from the cards once one is checked",
      "ref": "Review finding 1",
      "where": "radio-cards.tsx",
      "claim": "What the review or the user said.",
      "found": ["What you checked, one finding per item."],
      "change": ["What the patch does, and its side effects."],
      "tests": "Which tests prove it, and that they fail on the original.",
      "decision": "Optional. A question only the user can answer.",
      "screenshots": [
        { "before": "shots/cards-before.png", "after": "shots/cards-after.png", "caption": "Default size." },
        { "src": "shots/focus.png", "caption": "Keyboard focus, after the change." }
      ]
    }
  ],
  "dropped": [
    { "title": "...", "ref": "Review finding 2", "where": "file.tsx", "claim": "...", "why": "..." }
  ],
  "labels": { "claim": "Review said" },
  "tabSize": 2
}
```

- `init` writes `repoRoot` and `paths`. Leave them as written.
- `step` links an entry to its step directory. `build` warns about a step with no
  entry, and fails on an entry whose step does not exist.
- `status` picks the chip colour: `fix` green, `doc` amber, `cleanup` purple,
  `risk` red. `statusLabel` is the text on the chip, so say what kind of change it
  is: "Fix, behaviour change", "Doc and test only", "Type safety".
- `claim`, `found`, `change`, `tests` and `decision` each take a string or a list
  of strings, and any of them can be left out. They render as the boxes "Review
  said", "What I checked", "The change", "Tests" and "Your call". Rename a box
  through `labels` when the changes did not come from a review, for example
  `{"claim": "Problem"}`. Other keys in `labels`: `why` (the dropped box),
  `proposed`, `droppedGroup`, `droppedChip`.
- Text fields are plain text with `code` spans in backticks, nothing else. HTML in
  them is escaped.
- `slug` names the patch file. Without it, the title is slugified.
- `screenshots` is optional on each fix, on each dropped entry, and at the top
  level (shown under the summary). Each item is `{ "before", "after", "caption" }`
  for a side-by-side pair, `{ "src", "caption" }` for one image, or a bare path.
  Paths are relative to the workdir, or absolute. `beforeLabel` and `afterLabel`
  rename the two sides of one pair; `labels.before`, `labels.after` and
  `labels.screenshots` rename them for the whole page. `build` inlines the images
  as data URIs, so the page stays one file, and warns about a missing file or a
  type other than png, jpg, gif, webp or svg. Click an image to see it full size.
