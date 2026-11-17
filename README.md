# Agent skills

A small collection of agent skills I use every day. They follow the
[Agent Skills](https://agentskills.io) format, so the same folder works in Claude
Code, OpenCode, Codex, Cursor and any other agent that reads `SKILL.md`.

## Install

This repository is private. Authenticate with GitHub first, for example with
`gh auth login`, or set `GITHUB_TOKEN`. The skills CLI uses the credentials
already configured for the repository URL. People you share it with need access
to the repository and the same setup.

The [skills CLI](https://github.com/vercel-labs/skills) finds every skill in this
repository and installs it into the right directory for each agent:

```bash
# all skills, available in every project
npx skills add H4ad/skills --all -g

# one skill, into the current project
npx skills add H4ad/skills --skill fix-viewer
```

Omit `-g` to install into the current project. To see the skills without
installing anything:

```bash
npx skills add H4ad/skills --list
```

## Skills

| Skill | Use it when |
| --- | --- |
| [fix-viewer](skills/fix-viewer/SKILL.md) | You have a batch of proposed fixes and want to judge them as diffs before anything touches the tree. |
| [gh-change-viewer](skills/gh-change-viewer/SKILL.md) | You drafted GitHub issues, PR bodies, comments or field changes and want to judge them, with diffs against the live bodies, before anything is posted. |
| [data-deck](skills/data-deck/SKILL.md) | You need a short Slidev deck that explains a change with measured data. |
| [feature-video](skills/feature-video/SKILL.md) | You need a 1080p walkthrough of a web feature, recorded from the real UI. |

## What a skill contains

```
skills/<name>/
  SKILL.md        instructions and frontmatter
  scripts/        helpers the skill runs
  references/     examples read only when needed
  template/       a starting point the skill copies
```

The folder name is the installed name. Everything the skill needs stays inside
its folder, and paths are relative to the skill directory, so a skill keeps
working after `npx skills` copies it somewhere else.

## Adding or changing a skill

This repository is a publish-only mirror. The working copies live in a private
infra repository and are linked into `~/.agents/skills` and `~/.claude/skills` on
my machines. Edit there, then refresh the mirror with a local sync script. It
copies the published skills, removes personal paths and hostnames, and stops if a
known replacement no longer matches. The sync script is kept out of git. Run the
validator before committing:

```bash
node scripts/validate.mjs
```

## Global prompt

[global-prompt/WORKFLOW.md](global-prompt/WORKFLOW.md) is a backup of the always-on
instructions I load into every agent: tools, the work log, delegation, git,
credentials and writing rules. The parts about my own machines, services and
identities are removed. It is edited by hand, not generated.

## License

MIT. See [LICENSE](LICENSE).
