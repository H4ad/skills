---
name: gh-change-viewer
description: Present proposed GitHub writes (new issues and pull requests, body edits, comments, and label, milestone, parent, assignee or project field changes) as one self-contained HTML page before anything is posted. Each change gets a card with the reasoning, the rendered body with a markdown toggle, a word-level diff of the live body against the proposed one, the placement, lint results, a warning when the live body changed after it was read, and a gh command to copy. Use it before every write to GitHub, whenever you draft issues, tasks, epics, PR bodies, comments or tracker edits for the user to approve, and when the user asks to see, review or compare the GitHub changes you propose.
---

# GitHub change viewer

Turns drafted GitHub writes into a page the user reads before saying yes, the way
`fix-viewer` does for code. A GitHub write notifies people and cannot be unsent,
so nothing is posted until the user approves it, item by item.

Everything runs through `scripts/ghview.py` next to this file. It needs Python 3.8+
and nothing outside the standard library. `fetch`, and the live-body check in
`build`, call `gh`.

```
python3 <skill-dir>/scripts/ghview.py fetch <workdir> <owner/repo>#<n>
python3 <skill-dir>/scripts/ghview.py build <workdir> [--offline]
```

## How the work is laid out

```
<workdir>/
  manifest.json             the words: titles, reasoning, placement, what was skipped
  <name>.md                 body of a new issue, PR or comment
  <repo>-<n>-live.md        body as fetch read it; never edit this one
  <repo>-<n>-new.md         the proposed body; edit this one
  index.html                the page
```

`fetch` writes both body files, and leaves an existing `-new.md` alone so a
re-fetch shows how your edit sits against the newer live body.

## Workflow

1. **Read the tracker's rules first**: which repo an item goes in, how it is
   worded, its templates, its linter, and where its placement comes from. Look
   for them before you draft.

2. **Pick the workdir.** Use the one the tracker's rules name. Otherwise use
   `<repo>/.agent/tmp/<topic>-gh/` when the project has an `.agent` directory,
   since that is outside git, or a directory outside the repository. Never inside
   a tracked directory.

3. **Check before you draft.** Search for a duplicate of every new item, and put
   what you ran and what it found in `checked`. The user decides from the page, so
   "no duplicate" without the search behind it is a claim they cannot judge.

4. **Draft.** For an edit, run `fetch`, then change only the passage that needs
   it in `-new.md`. Other people edit the same bodies, so never rebuild one from
   memory. For a new item, write `<name>.md` from the tracker's template.

5. **Write `manifest.json`**, shape below. Write for a reader who was not in the
   session: why each change, what you checked, what you rejected, and what only
   the user can decide.

6. **Build and look at it.** Run `build` and read its warnings: lint problems,
   a live body that changed since `fetch`, an edit with no change. Fix them and
   build again. Open the page (`xdg-open`). If a browser is available, take a
   screenshot first, for example
   `chromium --headless=new --window-size=1400,4000 --screenshot=<workdir>/shot.png file://<workdir>/index.html`.

7. **Report in chat, briefly.** Path to the page, how many changes of each kind,
   and the decisions waiting on the user. The page holds the detail.

8. **Post only after a yes, per item.** Approval for one write is not approval
   for the next. Right before posting, run `build` again: it re-reads every live
   body, and a red "Live body changed" chip means `fetch` and redo that edit. Run
   the command shown on the page, read the result back, then add its URL to the
   entry's `result` and build again, so the page records what was posted.

9. **Keep the workdir.** Never delete it or anything else under `.agent`. It is
   the record of what was proposed, what was posted and why.

Code changes do not belong on this page. Present them with `fix-viewer`, and link
that page from `summary` or `why` when an issue depends on a fix.

## manifest.json

```json
{
  "title": "Billing: tasks for the open audit items",
  "subtitle": "Source: the audit notes of 2026-10-21.",
  "repo": "acme/tracker",
  "lint": "scripts/lint-body.sh",
  "summary": ["Paragraph shown under the title."],
  "review": [{ "item": "AUD-3", "found": "...", "change": "..." }],
  "changes": [
    {
      "id": "aud3",
      "kind": "create",
      "item": "AUD-3",
      "title": "Retry failed invoice webhooks",
      "body": "aud3.md",
      "quote": "The requirement, quoted from its source.",
      "why": ["One reason per item."],
      "checked": ["`gh issue list -R acme/tracker --state all --search \"webhook retry\"`: no match."],
      "rejected": "The alternative and why not.",
      "placement": {
        "labels": ["task"], "milestone": "Q4",
        "parent": 120, "assignee": "octocat", "blockedBy": 131,
        "Project": "auto-add, Status Todo. Points and dates left empty"
      },
      "decision": "A question only the user can answer."
    },
    { "kind": "edit", "target": "#142", "title": "Document the invoice states", "why": "..." },
    { "kind": "comment", "target": "#118", "title": "Billing decisions", "body": "118-comment.md" },
    {
      "kind": "fields", "target": "#150", "title": "Move invoices to the new queue",
      "changes": [{ "field": "Status (project)", "from": "Todo", "to": "In Progress" }],
      "command": "gh project item-edit ..."
    }
  ],
  "skipped": [
    { "group": "No task for now", "item": "AUD-7", "title": "Invoice export", "why": "...", "revisit": "..." }
  ],
  "labels": { "checked": "Duplicate search" }
}
```

A full example is in `references/example-manifest.json`.

Top level:

- `repo` is the default for a `#123` target and for `#123` links in any text.
- `lint` is a command run on every body and title it is given as a file or on
  stdin as `-`. It should print one line per problem and exit non-zero, as
  `lint-body.sh` does. Each card shows "lint clean" or the problems.
- `review` is an optional table for what changed after a check of the drafts:
  duplicates found, facts corrected.
- `skipped` lists items that get no write, grouped by `group` (default
  "No change"). "Already covered" and "No task for now" are the usual groups.
- `labels` renames the boxes: `why`, `checked`, `rejected`, `decision`,
  `placement`, `review`, `skipped`.

Every entry in `changes`:

- `kind` is `create`, `edit`, `comment` or `fields`. Set `"pr": true` when the
  target or the new item is a pull request; `fetch` tells you when it is.
- `target` is `owner/repo#123`, or `#123` with the top-level `repo`. Every kind
  but `create` needs it.
- `id` is the anchor, `item` the source reference shown as a chip, `title` the
  issue title (for `create`, the title that gets posted).
- `quote`, `why`, `checked`, `rejected` and `decision` take a string or a list of
  strings, and any can be left out.
- `command` replaces the generated command; a string or a list, and `[]` for an
  entry with nothing to post on its own. `fields` entries need one, since
  project fields go through `gh project item-edit` with ids.
- `result` is the URL, or list of URLs, of what was posted. It adds a "Posted"
  chip and counts toward the "N of M posted" line.

By kind:

- `create`: `body` is the file. `placement` keys `labels`, `milestone`,
  `assignee`, `parent`, `blockedBy`, `type`, and for a PR `base`, `head`,
  `draft`, become `gh issue create` or `gh pr create` flags. `repo` there
  overrides the top level. Any other key, such as `"Project"`, is shown in
  the table and not passed to gh.
- `edit`: the files come from the target (`tracker-142-live.md` and
  `-new.md`). To diff against something that is not the live body, such as a
  rewrite still in draft, set `old`, `new` and `oldLabel`; then there is no live
  check.
- `comment`: `body` is the file.
- `fields`: `changes` is a list of `{ "field", "from", "to" }`.

Text fields take `code` in backticks, `[links](url)`, `**bold**`, and `#123` or
`owner/repo#123` references. Anything else is escaped.

## What the preview is

The body renderer covers what issue bodies use: headings, paragraphs with
GitHub's single line breaks, nested and task lists, tables, fenced code, quotes
and links. It is a preview. The "show markdown" toggle shows the exact text that
gets posted. HTML comments, which GitHub hides, appear in a folded box so the
agent-only notes in a body can be reviewed too.

Long unchanged runs in a diff fold behind a "Show N unchanged lines" button.
