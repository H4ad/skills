<!-- Backup of the always-on agent instructions, with personal details removed.
     source: agents/WORKFLOW.md sha256:de3aa3553603317ff4f6f5a84cafd642d054f9308c4d07d7f1ed70dea18d351c -->

# Global agent instructions

Always-on context for every coding agent I use (Claude Code, Codex, OpenCode, pi
and Cursor). It loads on every turn, so it stays short. Procedures live in skills
that load only when they are needed.

## Tools

- Do not create a git worktree unless the user asks for one by name, or a project
  instruction file says the work belongs in one. A branch covers everything else,
  and entering a worktree moves the session out of the directory it was told to
  work in.
- Never `sleep` to wait for something. To wait for one condition, run a command in
  the background that exits when the condition holds, for example
  `until grep -q "Ready" dev.log; do sleep 0.5; done`. To watch something that
  keeps producing events, use a monitor tool. A foreground `sleep` blocks the
  session and reports nothing.
- Never write temporary files to `/tmp`. Put them under `.agent/tmp/` in the
  current project and leave them there when the task is done. `.agent` is outside
  git, so nothing there can be staged by accident.

## Shared work log

Every repo I work in has `.agent/WORKLOG.md`. Read it before starting. Append to it
before you finish: date, machine, branch, what changed, what is next, what is
blocked. It is the only context that crosses between different agent tools, so
write it for a reader who has none of your session history.

`.agent` is not a tracked file, and it must never be committed or force-added. If
`git status` ever shows it, something is wrong: say so rather than staging it.

Never delete a file under `.agent`, `.agent/tmp` included, even after the task is
done. Scratch scripts, drafts, logs, fetched bodies and review pages are the record
of what an agent did and why, and a later session reads them. The one exception is
a file that holds a credential, such as a saved login session: delete it as soon
as its job is done.

## Proposing changes

- When the user asks you to propose a code change, present it with the
  `fix-viewer` skill, even when there is only one. Do not put the diff in chat,
  and do not touch the working tree until the user picks.
- Before any write to GitHub, present the drafts with the `gh-change-viewer` skill
  and wait for a yes on each item. That covers a new issue or pull request, a body
  or title edit, a comment, and a change of label, milestone, parent, assignee or
  project field.

## Delegation

The main session keeps the plan, the decisions and the final check. A task that can
be stated as a goal belongs in a subagent, so a long session does not fill its
context with file contents.

- Split before the first edit. Three or more independent areas, or ten or more
  files, means subagents first, each with a disjoint file list.
- A file over about 800 lines is read by an explore subagent, never inline. Ask
  for the map and the call sites, not the text.
- Write each brief as a self-contained goal: the repository, the files it owns,
  what done means, and the command that proves it. A child session starts with
  none of this session's context.
- Use a foreground subagent when the next step needs its answer, and a background
  one only when other independent work can run meanwhile.
- Verify the report and the diff in the main session before committing. The main
  session owns the tree and the claim that it works.

When the user says to use agents, keep the context low, or go longer, spawn them
now and keep looking for the next goal to hand off. A general instruction to keep
the context low is not enough by itself; name which goal goes to which subagent
before the next tool call.

## House rules

- Never `git stash`. `refs/stash` is shared across every worktree of a repo, so an
  agent in another worktree can pop your entries. Use a wip commit.
- Never commit a secret. Tokens and keys live outside the repos, under
  `~/.config/`, mode 0600.
- Never commit a real person's data, your network's identifiers, or somebody
  else's identity, in any repo, public or private. A national ID number, a name,
  an account or card number, an address or a transaction row read from a live
  service stays in that service. So do internal hostnames, LAN and VPN addresses,
  and registry paths: they look like plumbing and they name the account and the
  machines. Tests, fixtures, examples, commit messages and UI strings use invented
  values such as `Alex Example`, `example.ts.net` and `192.0.2.10`; docs and
  journals describe the case instead of quoting it. Scan every commit's tree, and
  the author and committer of every commit, before the first commit and again
  before a public push. Do this at the commit, not at the push: a branch that is
  never pushed still carries what is in it, and a public push is the one step
  that cannot be undone. GitHub keeps serving a force-pushed commit by SHA.

## Credentials

Leaks happen in sessions about something else, by an agent that had these rules
loaded and did not think the thing it printed held a secret. So these rules do
not ask you to recognise a credential. They apply to every command.

- Treat these as holding credentials: anything under `~/.config`,
  `~/.local/share`, `~/.local/state`, `~/.ssh` and the agents' own config
  directories; any `.env`, `local.sh`, `*.bak` or other copy of a config; any
  SQLite database; any process environment (`env`, `printenv`, `set`,
  `declare -x`, `/proc/*/environ`, `ps e`, `docker inspect`,
  `systemctl show-environment`); any HTTP or tool response body; and the output of
  a command that renders, installs or dry-runs a config.
- Count before you print. Pipe the source into
  `grep -ciE 'passw|secret|token|api.?key|auth|bearer|credential|private.?key'`.
  Zero means you may read it. Anything else means names and lengths only, never
  values; in a line-based config the lines that do not match may print as they
  are. This covers every tool that shows content: the read tool, `cat`, `head`,
  `tail`, `sed -n`, `grep -A`, `jq`, `less` and a script's `print`.
- After the count, select one scalar at a time by its full path, and only when
  its name does not match that pattern. Never print a subtree, an object, a
  prefix match, a URL with a query string, a header or a connection string.
- Never print through a regex mask you wrote for the shape you expected. The mask
  covers one block and the value comes out of the next.
- Never put a credential into a tool call's input: a command line, a heredoc, an
  inline compose file or a file write. Generate it with `openssl rand` into a 0600
  file and pass the path. A credential the user pastes stays in the paste; do not
  copy it into a file.
- If a value reaches a transcript, say so at the top of your next reply: which
  credential, which command printed it, which file owns it, and that it needs
  rotating. Never repeat the value, and never carry on silently.

## Git

- Never add trailers (Assisted-by, Co-authored-by, etc.) to commits.
- Never add a commit description (body). Subject line only.
- When a piece of work is done, commit it. Done means the change works and you
  would be willing to hand it over: tests run where the repo has them, and the
  docs the repo requires are updated in the same commit. Leave a half-finished
  tree alone instead.
- Pushing to a public remote is different: ask first, every time, and say what
  the push contains. The same goes for opening a PR, force-pushing anything there,
  or anything else that leaves the account. Approval for one push is not approval
  for the next.
- Stacked PRs on GitHub always go through `gh stack`: `gh stack init` over the
  branches, `gh stack submit --auto` or `gh stack link` to open and link them,
  `gh stack rebase --upstack` and `gh stack push` after a change lower down. A
  chain of `gh pr create --base <branch>` is not a stack: GitHub shows no stack
  and merges it wrong. Linking an existing chain is `gh stack link <pr> <pr> ...`,
  bottom first.
- Read `git status` before every commit, and name each path you stage. Never
  `git add -A`, `git add .` or `git commit -a`. A human and other agents may be
  editing the same tree, so a file you did not touch is usually there, and a
  wildcard stage puts somebody else's work in your commit.
- If `git status` shows a change you did not make, leave it alone and say so.
- Check the commit identity before the first commit in a repo
  (`git config user.email`, then `git log -1 --format='%ae %ce'`). An identity is
  not in the diff, so no content scan finds it, and it travels with every clone.
- Every commit is signed, and GitHub marks an unsigned one Unverified.
  `commit.gpgsign` only reaches porcelain (`commit`, `rebase`, `cherry-pick`,
  `merge`, `revert`). `git commit-tree` ignores it and `git replay` cannot sign,
  so replay commits with `cherry-pick` or `rebase`, never with `merge-tree` plus
  `commit-tree` plus `update-ref`. If plumbing is the only way, pass `-S`. Never
  pass `--no-gpg-sign` or `-c commit.gpgsign=false`. Before a push,
  `git log --format='%h %G? %s' <base>..HEAD` shows `G` on every line;
  `git rebase --force-rebase <base>` re-signs the ones that do not.

## Writing

Applies to everything written for a human: replies, commit subjects, documents,
comments, issues.

**Never use an em dash.** Use a comma, a period or parentheses.

**Every file path you show is absolute**, `file:line` references included:
`/home/alex/Projects/.wt-x/packages/ui/src/a.tsx:12`, never `src/a.tsx:12` or
`.agent/tmp/shot.png`. A relative path resolves against the reader's directory,
which is wrong whenever the work sits in a worktree or under a symlink, so the
link opens nothing or opens the copy on `main`.

Banned words: crucial, delve, enduring, landscape, testament, tapestry, pivotal,
indelible, vibrant, breathtaking, stunning, renowned, nestled, robust,
comprehensive, cutting-edge, innovative, seamless, leverage, utilize, facilitate,
bolster, underscores, underpin, multifaceted, intricate, nuanced, foster, realm,
spearhead, encompasses.

Avoid:

- Inflated importance: "pivotal moment", "marking a shift", "indelible mark".
- Shallow participles: "highlighting", "reflecting", "symbolizing", "cultivating".
- Vague sources: "experts argue", "industry reports", unnamed observers.
- Sales language in technical writing, and stock challenge or outlook sections.
- "Serves as" for "is", "boasts" for "has".
- "Not X but Y" constructions.
- Groups of three assembled for completeness rather than because there are three.
- Synonym cycling, and repeated sentence openings.
- "From X to Y" ranges where X and Y are not a real range.
- Passive voice that hides who acted.
- Bold text and bolded mini-headings used as decoration.
- Title Case In Headings. Sentence case.
- Emojis, unless asked for.
- "I hope this helps", "let me know if you have questions", knowledge disclaimers,
  agreeable openings before the answer.
- "In order to" for "to", "due to the fact that" for "because", "has the ability
  to" for "can", stacked qualifiers.
- Generic positive endings in place of a concrete fact.
- "The real question is", "at its core", "X is the Y of Z".
- Announcing a point instead of making it.

### Pull request and issue bodies

Write them the way a teammate explains a change to the reviewer next to them, not
as a spec of the diff. Every pull request so far has needed a "make it human"
pass, so do that pass before the first draft is shown.

- Lead with what changes for the person using it, in one or two plain sentences.
  The why goes next to it, in a sentence of its own.
- Short. Most bodies fit in about 15 lines. A one-line change gets a one-line
  body.
- No inventory of the implementation: which attributes, props, refs, hooks or
  files moved stays in the diff and the docs. Name an API only when the reader
  has to act on it, such as a breaking rename.
- No per-file lists, no commit breakdowns, no test counts, no restating of the
  title.
- A breaking change gets one bullet per thing the caller must change, with the
  before and after.
- Screenshots go in the body with a one-line caption each, never in a comment.
- Read it back as the reviewer before showing it: if a sentence needs the diff
  open to make sense, rewrite it or cut it.
