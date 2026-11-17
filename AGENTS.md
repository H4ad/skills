# Working in this repository

This repository publishes agent skills. The canonical working copies live in a
private repository; `skills/` here is refreshed with a local sync script.

## Rules

- `skills/<name>/SKILL.md` is the entry point. The `name` in the frontmatter must
  match the folder name.
- Keep every file a skill needs inside its own folder. Refer to paths relative to
  the skill directory, never to `~/.claude/skills` or an absolute home path.
- Never add personal paths, internal hostnames, tokens, customer data or private
  repository names.
- Run `node scripts/validate.mjs` before committing. The sync script next to it
  is local and ignored by git; never commit it.
- Do not edit `skills/` by hand unless the change is only for the published copy.
  Changes that should reach the author's machines belong in the private working
  repository.
- `global-prompt/WORKFLOW.md` is a hand-edited copy of the private always-on
  instructions with personal details removed. When the sync warns that the source
  changed, port the new rules by hand, leave out anything personal, and update the
  `sha256:` in its header.
