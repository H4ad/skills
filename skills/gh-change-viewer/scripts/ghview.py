#!/usr/bin/env python3
"""Render proposed GitHub changes as one self-contained HTML page.

  ghview.py fetch <workdir> <owner/repo>#<n>   live body to <repo>-<n>-live.md, copy to -new.md
  ghview.py build <workdir> [--offline]        manifest.json to index.html

Python 3.8+ and the standard library only. `gh` is needed for fetch, and for the
live-body check in build unless --offline. See ../SKILL.md.
"""
import argparse
import datetime
import difflib
import html
import json
import os
import pathlib
import re
import shlex
import subprocess
import sys

esc = html.escape
warnings = []


def warn(msg):
	warnings.append(msg)
	print('warning:', msg, file=sys.stderr)


# ---------------------------------------------------------------- GitHub

TARGET = re.compile(r'^(?:([\w.-]+/[\w.-]+))?#(\d+)$')


def parse_target(target, default_repo):
	m = TARGET.match(target.strip())
	if not m or not (m.group(1) or default_repo):
		sys.exit(f'bad target {target!r}: use owner/repo#123, or #123 with "repo" set in the manifest')
	return m.group(1) or default_repo, int(m.group(2))


def live_names(repo, num):
	name = repo.split('/')[1]
	return f'{name}-{num}-live.md', f'{name}-{num}-new.md'


def normalize(text):
	"""CRLF from the web editor and trailing blank lines are not edits."""
	text = text.replace('\r\n', '\n').rstrip('\n')
	return text + '\n' if text else ''


def gh_issue(repo, num):
	"""Issue or pull request, through the issues endpoint, which serves both."""
	r = subprocess.run(['gh', 'api', f'repos/{repo}/issues/{num}'], capture_output=True, text=True)
	if r.returncode:
		raise RuntimeError(r.stderr.strip() or f'gh exited {r.returncode}')
	out = r.stdout
	# gh runs under mise, which has printed a line of its own on stdout before.
	return json.loads(out[out.index('{'):])


def cmd_fetch(workdir, target):
	repo, num = parse_target(target, None)
	data = gh_issue(repo, num)
	live, new = live_names(repo, num)
	body = normalize(data.get('body') or '')
	(workdir / live).write_text(body)
	kind = 'pull request' if data.get('pull_request') else 'issue'
	print(f'{repo}#{num} ({kind}) "{data.get("title")}"')
	print(f'  wrote {workdir / live}')
	if (workdir / new).exists():
		print(f'  kept  {workdir / new} (it exists; diff it against the new live body)')
	else:
		(workdir / new).write_text(body)
		print(f'  wrote {workdir / new} (edit this one)')
	if kind == 'pull request':
		print('  set "pr": true on its manifest entry')


# ---------------------------------------------------------------- markdown

INLINE = re.compile(
	r'`([^`\n]+)`'
	r'|!?\[([^\]]+)\]\(([^)\s]+)\)'
	r'|\*\*(.+?)\*\*'
	r'|~~(.+?)~~'
	r'|(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])'
	r'|(?<![\w_])_(?![\s_])(.+?)(?<![\s_])_(?![\w_])'
	r'|(https?://[^\s<>()]+[^\s<>().,;:!?\'"])'
	r'|(?<![\w/&#-])((?:[\w-]+/[\w.-]+)?)#(\d+)\b'
)


def inline(text, repo):
	out, pos = [], 0
	for m in INLINE.finditer(text):
		out.append(esc(text[pos:m.start()]))
		code, label, url, strong, strike, em1, em2, bare, ref_repo, ref_num = m.groups()
		if code is not None:
			out.append(f'<code>{esc(code)}</code>')
		elif label is not None:
			out.append(f'<a href="{esc(url)}">{inline(label, repo)}</a>')
		elif strong is not None:
			out.append(f'<strong>{inline(strong, repo)}</strong>')
		elif strike is not None:
			out.append(f'<s>{inline(strike, repo)}</s>')
		elif em1 is not None or em2 is not None:
			out.append(f'<em>{inline(em1 or em2, repo)}</em>')
		elif bare is not None:
			out.append(f'<a href="{esc(bare)}">{esc(bare)}</a>')
		else:
			where = ref_repo or repo
			if where:
				out.append(f'<a href="https://github.com/{esc(where)}/issues/{ref_num}">{esc(m.group(0))}</a>')
			else:
				out.append(esc(m.group(0)))
		pos = m.end()
	out.append(esc(text[pos:]))
	return ''.join(out)


FENCE = re.compile(r'^\s*(```+|~~~+)\s*([\w+-]*)')
HEADING = re.compile(r'^(#{1,6})\s+(.*?)\s*#*\s*$')
RULE = re.compile(r'^\s*([-*_])(\s*\1){2,}\s*$')
LIST = re.compile(r'^(\s*)([-*+]|\d+[.)])\s+(.*)$')
TABLE_SEP = re.compile(r'^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$')


def starts_block(lines, i):
	line = lines[i]
	return bool(
		FENCE.match(line) or HEADING.match(line) or RULE.match(line) or LIST.match(line)
		or line.lstrip().startswith('>')
		or ('|' in line and i + 1 < len(lines) and TABLE_SEP.match(lines[i + 1]))
	)


def cells(line):
	line = line.strip()
	if line.startswith('|'):
		line = line[1:]
	if line.endswith('|'):
		line = line[:-1]
	return [c.strip() for c in line.split('|')]


def render_list(lines, repo):
	base = len(LIST.match(lines[0]).group(1))
	ordered = LIST.match(lines[0]).group(2)[0].isdigit()
	items = []
	for line in lines:
		m = LIST.match(line)
		if m and len(m.group(1)) <= base + 1:
			items.append([m.group(3), []])
		elif items:
			items[-1][1].append(line)
	out = []
	for text, rest in items:
		cls, box = '', ''
		t = re.match(r'^\[([ xX])\]\s+(.*)$', text)
		if t:
			cls = ' class="task"'
			box = '<input type="checkbox" disabled{}> '.format(' checked' if t.group(1) != ' ' else '')
			text = t.group(2)
		more, child = [], []
		for line in rest:
			if child or LIST.match(line):
				child.append(line)
			elif line.strip():
				more.append(line.strip())
		body = '<br>'.join(inline(x, repo) for x in [text] + more)
		if child:
			while child and not child[-1].strip():
				child.pop()
			indent = min(len(l) - len(l.lstrip()) for l in child if l.strip())
			body += render_list([l[indent:] for l in child if l.strip()], repo)
		out.append(f'<li{cls}>{box}{body}</li>')
	tag = 'ol' if ordered else 'ul'
	return f'<{tag}>{"".join(out)}</{tag}>'


def render_blocks(lines, repo):
	out, i, n = [], 0, len(lines)
	while i < n:
		line = lines[i]
		if not line.strip():
			i += 1
			continue
		m = FENCE.match(line)
		if m:
			fence, code = m.group(1), []
			i += 1
			while i < n and not lines[i].strip().startswith(fence):
				code.append(lines[i])
				i += 1
			i += 1
			out.append(f'<pre class="code"><code>{esc(chr(10).join(code))}</code></pre>')
			continue
		m = HEADING.match(line)
		if m:
			level = len(m.group(1))
			out.append(f'<h{level} class="md">{inline(m.group(2), repo)}</h{level}>')
			i += 1
			continue
		if RULE.match(line):
			out.append('<hr>')
			i += 1
			continue
		if line.lstrip().startswith('>'):
			quote = []
			while i < n and lines[i].lstrip().startswith('>'):
				quote.append(re.sub(r'^\s*>\s?', '', lines[i]))
				i += 1
			out.append(f'<blockquote>{render_blocks(quote, repo)}</blockquote>')
			continue
		if '|' in line and i + 1 < n and TABLE_SEP.match(lines[i + 1]):
			head = ''.join(f'<th>{inline(c, repo)}</th>' for c in cells(line))
			i += 2
			rows = []
			while i < n and '|' in lines[i] and lines[i].strip():
				rows.append('<tr>' + ''.join(f'<td>{inline(c, repo)}</td>' for c in cells(lines[i])) + '</tr>')
				i += 1
			out.append(f'<table class="md"><thead><tr>{head}</tr></thead><tbody>{"".join(rows)}</tbody></table>')
			continue
		if LIST.match(line):
			first = LIST.match(line)
			base, ordered = len(first.group(1)), first.group(2)[0].isdigit()
			block = []
			while i < n:
				cur = lines[i]
				item = LIST.match(cur)
				if item and len(item.group(1)) <= base + 1 and item.group(2)[0].isdigit() != ordered:
					break
				if item or (cur.startswith((' ', '\t')) and cur.strip()):
					block.append(cur.replace('\t', '    '))
					i += 1
				elif not cur.strip() and i + 1 < n and (LIST.match(lines[i + 1]) or lines[i + 1].startswith((' ', '\t'))):
					i += 1
				else:
					break
			out.append(render_list(block, repo))
			continue
		para = []
		while i < n and lines[i].strip() and (not para or not starts_block(lines, i)):
			para.append(lines[i].strip())
			i += 1
		# Issue bodies and comments keep single line breaks on GitHub.
		out.append('<p>' + '<br>'.join(inline(p, repo) for p in para) + '</p>')
	return ''.join(out)


def render_md(md, repo):
	hidden = []

	def grab(m):
		hidden.append(m.group(1).strip())
		return ''

	text = re.sub(r'<!--(.*?)-->', grab, md, flags=re.S)
	out = render_blocks(text.split('\n'), repo)
	if hidden:
		out += ('<details class="hidden-md"><summary>HTML comment in the body (not shown on GitHub)</summary>'
			f'<pre>{esc(chr(10).join(hidden))}</pre></details>')
	return out


# ---------------------------------------------------------------- diff

TOKEN = re.compile(r'\s+|\w+|[^\w\s]')


def word_diff(a, b):
	ta, tb = TOKEN.findall(a), TOKEN.findall(b)
	left, right = [], []
	for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ta, tb, autojunk=False).get_opcodes():
		sa, sb = esc(''.join(ta[i1:i2])), esc(''.join(tb[j1:j2]))
		if op == 'equal':
			left.append(sa)
			right.append(sb)
		else:
			left.append(f'<del>{sa}</del>' if sa else '')
			right.append(f'<ins>{sb}</ins>' if sb else '')
	return ''.join(left), ''.join(right)


fold_ids = iter(range(1, 1 << 30))


def diff_table(old, new, left_label, right_label, context=3):
	a, b = old.rstrip('\n').split('\n'), new.rstrip('\n').split('\n')
	ops = difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
	rows = []

	def eq(i, j, hidden=None):
		attr = f' data-fold="{hidden}" hidden' if hidden else ''
		rows.append(f'<tr class="eq"{attr}><td class="n">{i + 1}</td><td class="t">{esc(a[i])}</td>'
			f'<td class="n">{j + 1}</td><td class="t">{esc(b[j])}</td></tr>')

	for idx, (op, i1, i2, j1, j2) in enumerate(ops):
		if op == 'equal':
			count = i2 - i1
			head = 0 if idx == 0 else context
			tail = 0 if idx == len(ops) - 1 else context
			if count > head + tail + 2:
				for k in range(head):
					eq(i1 + k, j1 + k)
				fid = next(fold_ids)
				hidden = count - head - tail
				rows.append(f'<tr class="fold"><td colspan="4"><button data-fold="{fid}">'
					f'Show {hidden} unchanged lines</button></td></tr>')
				for k in range(head, count - tail):
					eq(i1 + k, j1 + k, fid)
				for k in range(count - tail, count):
					eq(i1 + k, j1 + k)
			else:
				for k in range(count):
					eq(i1 + k, j1 + k)
			continue
		la, lb = a[i1:i2], b[j1:j2]
		for k in range(max(len(la), len(lb))):
			l = la[k] if k < len(la) else None
			r = lb[k] if k < len(lb) else None
			if l is not None and r is not None:
				lt, rt = word_diff(l, r)
				rows.append(f'<tr class="chg"><td class="n">{i1 + k + 1}</td><td class="t l">{lt}</td>'
					f'<td class="n">{j1 + k + 1}</td><td class="t r">{rt}</td></tr>')
			elif l is not None:
				rows.append(f'<tr class="del"><td class="n">{i1 + k + 1}</td><td class="t l"><del>{esc(l)}</del></td>'
					'<td class="n"></td><td class="t"></td></tr>')
			else:
				rows.append(f'<tr class="add"><td class="n"></td><td class="t"></td>'
					f'<td class="n">{j1 + k + 1}</td><td class="t r"><ins>{esc(r)}</ins></td></tr>')
	return ('<table class="diff"><colgroup><col class="cn"><col><col class="cn"><col></colgroup>'
		f'<thead><tr><th></th><th>{esc(left_label)}</th><th></th><th>{esc(right_label)}</th></tr></thead>'
		f'<tbody>{"".join(rows)}</tbody></table>')


# ---------------------------------------------------------------- page parts

KIND_LABEL = {
	('create', False): 'New issue', ('create', True): 'New pull request',
	('edit', False): 'Body edit', ('edit', True): 'PR body edit',
	('comment', False): 'Comment', ('comment', True): 'PR comment',
	('fields', False): 'Field change', ('fields', True): 'PR field change',
}
KIND_CLASS = {'create': 'new', 'edit': 'edit', 'comment': 'comment', 'fields': 'fields'}
PLACEMENT_FLAGS = [
	('labels', 'Labels', '--label'), ('milestone', 'Milestone', '--milestone'),
	('assignee', 'Assignee', '--assignee'), ('parent', 'Parent', '--parent'),
	('blockedBy', 'Blocked by', '--blocked-by'), ('type', 'Type', '--type'),
	('base', 'Base', '--base'), ('head', 'Head', '--head'), ('draft', 'Draft', '--draft'),
]
DEFAULT_LABELS = {
	'why': 'Why', 'checked': 'What I checked', 'rejected': 'Rejected alternative',
	'decision': 'Your call', 'placement': 'Placement', 'review': 'Review: what changed after checking',
	'skipped': 'No change',
}


def as_list(value):
	if value is None:
		return []
	return value if isinstance(value, list) else [value]


def prose(value, repo):
	items = as_list(value)
	if len(items) == 1:
		return f'<p>{inline(str(items[0]), repo)}</p>'
	return '<ul>' + ''.join(f'<li>{inline(str(x), repo)}</li>' for x in items) + '</ul>'


def cmd_block(text):
	return f'<div class="cmd"><code>{esc(text)}</code><button class="copy" data-c="{esc(text)}">Copy</button></div>'


def q(value):
	return shlex.quote(str(value))


class Page:
	def __init__(self, workdir, manifest, offline):
		self.dir = workdir
		self.m = manifest
		self.offline = offline
		self.repo = manifest.get('repo')
		self.labels = {**DEFAULT_LABELS, **manifest.get('labels', {})}
		self.lint = manifest.get('lint')
		self.read_dates = set()

	def path(self, name):
		p = self.dir / name
		if not p.exists():
			sys.exit(f'missing file {p}')
		return p

	def read(self, name):
		return self.path(name).read_text()

	def run_lint(self, name=None, text=None):
		"""Returns a list of problem lines, or None when no linter is set."""
		if not self.lint:
			return None
		argv = [os.path.expanduser(x) for x in shlex.split(self.lint)]
		if name:
			r = subprocess.run(argv + [str(self.path(name))], capture_output=True, text=True)
		else:
			r = subprocess.run(argv + ['-'], input=text, capture_output=True, text=True)
		lines = [l for l in (r.stdout + r.stderr).splitlines() if l.strip()]
		if r.returncode and not lines:
			lines = [f'lint exited {r.returncode}']
		return lines if r.returncode else []

	# --- one entry

	def entry(self, e, idx):
		kind = e.get('kind')
		if kind not in KIND_CLASS:
			sys.exit(f'entry {idx + 1}: kind must be one of {", ".join(KIND_CLASS)}')
		pr = bool(e.get('pr'))
		e['_id'] = e.get('id') or f'{kind}-{idx + 1}'
		e['_label'] = KIND_LABEL[(kind, pr)]
		repo, num = (None, None)
		if kind == 'create':
			repo = e.get('placement', {}).get('repo') or self.repo
			if not repo:
				sys.exit(f'entry {e["_id"]}: no repo; set "repo" in the manifest or placement.repo')
		else:
			if not e.get('target'):
				sys.exit(f'entry {e["_id"]}: {kind} needs a "target" such as owner/repo#123')
			repo, num = parse_target(e['target'], self.repo)
		e['_repo'], e['_num'] = repo, num

		chips = [f'<span class="chip {KIND_CLASS[kind]}">{e["_label"]}</span>']
		if e.get('item'):
			chips.append(f'<span class="chip">{esc(e["item"])}</span>')
		problems = []
		left, right, commands = [], '', []

		if e.get('quote'):
			left.append(f'<blockquote>{inline(e["quote"], repo)}</blockquote>')
		for key in ('why', 'checked', 'rejected'):
			if e.get(key):
				left.append(f'<h3>{esc(self.labels[key])}</h3>{prose(e[key], repo)}')

		if kind == 'create':
			body = e.get('body') or sys.exit(f'entry {e["_id"]}: create needs a "body" file')
			left.append(f'<h3>{esc(self.labels["placement"])}</h3>{self.placement(e, repo)}')
			right = self.body_block(self.read(body), repo, 'Body')
			problems += self.lint_title_body(e, body)
			commands = self.create_command(e, repo, pr)
		elif kind == 'comment':
			body = e.get('body') or sys.exit(f'entry {e["_id"]}: comment needs a "body" file')
			right = self.body_block(self.read(body), repo, 'Comment')
			problems += [f'body: {p}' for p in (self.run_lint(body) or [])]
			sub = 'pr' if pr else 'issue'
			commands = [f'gh {sub} comment {num} -R {repo} --body-file {q(self.path(body))}']
		elif kind == 'edit':
			live_default, new_default = live_names(repo, num)
			old_name, new_name = e.get('old', live_default), e.get('new', new_default)
			old, new = self.read(old_name), self.read(new_name)
			if normalize(old) == normalize(new):
				warn(f'{e["_id"]}: {new_name} equals {old_name}, nothing to edit')
			if 'old' in e:
				label = e.get('oldLabel', old_name)
			else:
				when = datetime.datetime.fromtimestamp(self.path(old_name).stat().st_mtime)
				self.read_dates.add(when.strftime('%Y-%m-%d %H:%M'))
				label = e.get('oldLabel', f'Live, read {when:%Y-%m-%d %H:%M}')
				drift = self.check_live(repo, num, old)
				if drift:
					chips.append(f'<span class="chip bad">{esc(drift)}</span>')
					problems.append(drift)
			right = f'<h3>Diff of the body</h3>{diff_table(old, new, label, e.get("newLabel", "Proposed"))}'
			right += f'<details class="raw"><summary>Proposed body, rendered</summary><div class="body">{render_md(new, repo)}</div></details>'
			problems += [f'body: {p}' for p in (self.run_lint(new_name) or [])]
			sub = 'pr' if pr else 'issue'
			commands = [f'gh {sub} edit {num} -R {repo} --body-file {q(self.path(new_name))}']
		else:
			changes = e.get('changes') or sys.exit(f'entry {e["_id"]}: fields needs "changes"')
			rows = ''.join(f'<tr><th>{esc(c["field"])}</th><td>{inline(str(c.get("from", "")), repo)}</td>'
				f'<td>{inline(str(c.get("to", "")), repo)}</td></tr>' for c in changes)
			right = ('<h3>Changes</h3><table class="list fields"><thead><tr><th>Field</th><th>Now</th>'
				f'<th>Proposed</th></tr></thead><tbody>{rows}</tbody></table>')
			if 'command' not in e:
				warn(f'{e["_id"]}: a fields entry needs an explicit "command"')

		if 'command' in e:
			commands = as_list(e['command'])
		if e.get('decision'):
			left.append(f'<div class="ask"><h3>{esc(self.labels["decision"])}</h3>{prose(e["decision"], repo)}</div>')

		if self.lint is not None and kind != 'fields':
			if problems and any(not p.startswith('Live body') for p in problems):
				chips.append('<span class="chip bad">lint problems</span>')
			else:
				chips.append('<span class="chip ok">lint clean</span>')
		for p in problems:
			warn(f'{e["_id"]}: {p}')
		results = as_list(e.get('result'))
		if results:
			links = ' '.join(f'<a href="{esc(r)}">{esc(re.sub("^https://github.com/", "", r))}</a>' for r in results)
			chips.append(f'<span class="chip posted">Posted</span> {links}')

		if kind == 'create':
			heading = esc(e.get('title', ''))
		else:
			link = f'<a href="https://github.com/{esc(repo)}/{"pull" if pr else "issues"}/{num}">{esc(e["target"])}</a>'
			heading = f'{link} {esc(e.get("title", ""))}'
		problem_box = ''
		if problems:
			problem_box = '<div class="problems"><h3>Problems</h3><ul>' + ''.join(f'<li>{esc(p)}</li>' for p in problems) + '</ul></div>'
		cmd_html = ''
		if commands:
			cmd_html = '<h3>Command</h3>' + ''.join(cmd_block(c) for c in commands)
		e['_heading'] = heading
		return f'''
<section id="{esc(e["_id"])}" class="entry">
	<div class="head">{"".join(chips)}</div>
	<h2>{heading}</h2>
	{problem_box}
	<div class="grid"><div>{"".join(left)}</div><div>{right}</div></div>
	{cmd_html}
</section>'''

	def body_block(self, md, repo, label):
		return (f'<h3>{label} <label class="toggle"><input type="checkbox" class="rawtoggle"> show markdown</label></h3>'
			f'<div class="body rendered">{render_md(md, repo)}</div>'
			f'<pre class="body source" hidden>{esc(md)}</pre>')

	def placement(self, e, repo):
		p = e.get('placement', {})
		rows = [('Repo', repo)]
		for key, label, _ in PLACEMENT_FLAGS:
			if key == 'draft' and key in p:
				rows.append((label, 'yes' if p[key] else 'no'))
			elif key in p:
				rows.append((label, ', '.join(map(str, as_list(p[key])))))
		known = {k for k, _, _ in PLACEMENT_FLAGS} | {'repo'}
		rows += [(k, str(v)) for k, v in p.items() if k not in known]
		return '<table class="kv">' + ''.join(f'<tr><th>{esc(k)}</th><td>{inline(v, repo)}</td></tr>' for k, v in rows) + '</table>'

	def create_command(self, e, repo, pr):
		p = e.get('placement', {})
		parts = [f'gh {"pr" if pr else "issue"} create -R {repo} --title {q(e.get("title", ""))}',
			f'--body-file {q(self.path(e["body"]))}']
		for key, _, flag in PLACEMENT_FLAGS:
			if key not in p:
				continue
			if key == 'draft':
				if p[key]:
					parts.append(flag)
				continue
			for v in as_list(p[key]):
				parts.append(f'{flag} {q(v)}')
		return [' '.join(parts)]

	def lint_title_body(self, e, body):
		out = [f'body: {p}' for p in (self.run_lint(body) or [])]
		out += [f'title: {p}' for p in (self.run_lint(text=e.get('title', '') + '\n') or [])]
		if not e.get('title'):
			out.append('no title')
		return out

	def check_live(self, repo, num, old):
		if self.offline:
			return None
		try:
			live = normalize(gh_issue(repo, num).get('body') or '')
		except Exception as err:  # offline, or no access: say so on stderr, keep building
			warn(f'{repo}#{num}: could not re-read the live body ({err}); built without the check')
			return None
		if live != normalize(old):
			return 'Live body changed after the read: fetch again and redo the edit'
		return None

	# --- the whole page

	def build(self):
		m = self.m
		entries = m.get('changes', [])
		sections = [self.entry(e, i) for i, e in enumerate(entries)]
		skipped = m.get('skipped', [])

		tiles, seen = [], {}
		for e in entries:
			seen.setdefault(e['_label'], [0, e['_id'], KIND_CLASS[e['kind']]])[0] += 1
		for label, (count, anchor, cls) in seen.items():
			tiles.append(f'<a class="tile k-{cls}" href="#{esc(anchor)}"><b>{count}</b>{esc(label)}</a>')
		groups = {}
		for s in skipped:
			groups.setdefault(s.get('group', self.labels['skipped']), []).append(s)
		for i, (name, items) in enumerate(groups.items()):
			tiles.append(f'<a class="tile k-none" href="#skipped-{i}"><b>{len(items)}</b>{esc(name)}</a>')

		overview = ''
		if len(entries) + len(skipped) > 1:
			rows = []
			for e in entries:
				rows.append(f'<tr><td><span class="chip {KIND_CLASS[e["kind"]]}">{e["_label"]}</span></td>'
					f'<td>{esc(e.get("item", ""))}</td><td><a href="#{esc(e["_id"])}">{e["_heading"]}</a></td></tr>')
			for i, (name, items) in enumerate(groups.items()):
				for s in items:
					rows.append(f'<tr><td><span class="chip">{esc(name)}</span></td><td>{esc(s.get("item", ""))}</td>'
						f'<td><a href="#skipped-{i}">{inline(s.get("title", ""), self.repo)}</a></td></tr>')
			overview = ('<section><h2>Every item</h2><table class="list"><thead><tr><th>What</th><th>Item</th>'
				f'<th>Title</th></tr></thead><tbody>{"".join(rows)}</tbody></table></section>')

		review = ''
		if m.get('review'):
			rows = ''.join(f'<tr><td>{inline(r.get("item", ""), self.repo)}</td><td>{inline(r.get("found", ""), self.repo)}</td>'
				f'<td>{inline(r.get("change", ""), self.repo)}</td></tr>' for r in m['review'])
			review = (f'<section class="review"><h2>{esc(self.labels["review"])}</h2><table class="list"><thead><tr>'
				f'<th>Item</th><th>Found</th><th>Change</th></tr></thead><tbody>{rows}</tbody></table></section>')

		skipped_html = []
		for i, (name, items) in enumerate(groups.items()):
			revisit = any(s.get('revisit') for s in items)
			head = '<th>Item</th><th>Why no change</th>' + ('<th>When to revisit</th>' if revisit else '')
			rows = ''.join(f'<tr><td><b>{esc(s.get("item", ""))}</b> {inline(s.get("title", ""), self.repo)}</td>'
				f'<td>{inline(s.get("why", ""), self.repo)}</td>'
				+ (f'<td>{inline(s.get("revisit", ""), self.repo)}</td>' if revisit else '') + '</tr>' for s in items)
			skipped_html.append(f'<section id="skipped-{i}"><h2>{esc(name)}</h2><table class="list"><thead><tr>{head}</tr></thead>'
				f'<tbody>{rows}</tbody></table></section>')

		posted = sum(1 for e in entries if e.get('result'))
		status = (f'{posted} of {len(entries)} posted.' if posted else 'Nothing here is posted.')
		summary = ''.join(f'<p class="sub">{inline(p, self.repo)}</p>' for p in as_list(m.get('summary')))
		reads = f' Live bodies read {", ".join(sorted(self.read_dates))}.' if self.read_dates else ''
		built = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
		title = m.get('title', 'Proposed GitHub changes')
		page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>{CSS}</style>
</head><body>
<h1>{esc(title)}</h1>
<p class="sub">{inline(m.get("subtitle", ""), self.repo)} <b>{status}</b></p>
{summary}
<div class="tiles">{"".join(tiles)}</div>
{review}
{overview}
{"".join(sections)}
{"".join(skipped_html)}
<footer>Built {built} by gh-change-viewer from <code>{esc(str(self.dir))}</code>.{reads}</footer>
<script>{JS}</script>
</body></html>
'''
		(self.dir / 'index.html').write_text(page)
		return self.dir / 'index.html'


CSS = '''
:root { --bg:#fff; --fg:#1f2328; --mut:#59636e; --bd:#d1d9e0; --card:#f6f8fa; --add:#dafbe1; --addw:#aceebb; --del:#ffebe9; --delw:#ffcecb; --link:#0969da; --new:#1a7f37; --edit:#9a6700; --comment:#0969da; --fields:#8250df; --none:#59636e; --bad:#cf222e; }
@media (prefers-color-scheme: dark) { :root { --bg:#0d1117; --fg:#e6edf3; --mut:#9198a1; --bd:#3d444d; --card:#151b23; --add:#12261e; --addw:#1f6f3b; --del:#25171c; --delw:#8e1519; --link:#4493f8; --new:#3fb950; --edit:#d29922; --comment:#4493f8; --fields:#ab7df8; --none:#9198a1; --bad:#f85149; } }
* { box-sizing:border-box; }
body { background:var(--bg); color:var(--fg); font:14px/1.55 -apple-system, "Segoe UI", sans-serif; margin:0 auto; max-width:1400px; padding:24px; }
a { color:var(--link); }
h1 { font-size:24px; margin:0 0 6px; }
h2 { font-size:18px; margin:6px 0 12px; }
h3 { font-size:13px; text-transform:uppercase; letter-spacing:.04em; color:var(--mut); margin:16px 0 6px; }
.sub { color:var(--mut); max-width:900px; }
section { border:1px solid var(--bd); border-radius:8px; padding:18px; margin:22px 0; }
section.review { border-color:var(--edit); }
.tiles { display:flex; flex-wrap:wrap; gap:12px; margin:18px 0; }
.tile { border:1px solid var(--bd); border-left:4px solid var(--c); border-radius:6px; padding:10px 14px; min-width:170px; text-decoration:none; color:var(--fg); }
.tile b { font-size:24px; display:block; color:var(--c); }
.k-new { --c:var(--new); } .k-edit { --c:var(--edit); } .k-comment { --c:var(--comment); } .k-fields { --c:var(--fields); } .k-none { --c:var(--none); }
.chip { display:inline-block; font-size:12px; border:1px solid var(--bd); border-radius:12px; padding:1px 9px; margin-right:6px; color:var(--mut); }
.chip.new { color:var(--new); border-color:var(--new); } .chip.edit { color:var(--edit); border-color:var(--edit); }
.chip.comment { color:var(--comment); border-color:var(--comment); } .chip.fields { color:var(--fields); border-color:var(--fields); }
.chip.ok { color:var(--new); border-style:dashed; } .chip.bad { color:var(--bad); border-color:var(--bad); }
.chip.posted { color:var(--bg); background:var(--new); border-color:var(--new); }
.grid { display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr); gap:24px; }
@media (max-width:900px) { .grid { grid-template-columns:1fr; } }
blockquote { margin:0 0 8px; padding:6px 12px; border-left:3px solid var(--bd); color:var(--mut); }
.body { background:var(--card); border:1px solid var(--bd); border-radius:6px; padding:4px 16px 12px; }
.body h1.md, .body h2.md, .body h3.md, .body h4.md { font-size:15px; text-transform:none; letter-spacing:0; color:var(--fg); margin:14px 0 4px; }
.body h1.md, .body h2.md { font-size:17px; border-bottom:1px solid var(--bd); padding-bottom:4px; }
pre.body { white-space:pre-wrap; font:12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; padding:12px 16px; }
pre.code { white-space:pre-wrap; font:12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; background:var(--bg); border:1px solid var(--bd); border-radius:6px; padding:10px 14px; }
code { font:12.5px ui-monospace, SFMono-Regular, Menlo, monospace; background:var(--card); border:1px solid var(--bd); border-radius:4px; padding:0 4px; }
.body code { background:var(--bg); } pre.code code { border:0; padding:0; background:none; }
li.task { list-style:none; margin-left:-1.2em; }
details.hidden-md, details.raw { margin-top:12px; color:var(--mut); } details.hidden-md pre { white-space:pre-wrap; font:12px/1.5 ui-monospace, monospace; }
details.raw .body { color:var(--fg); margin-top:8px; }
.toggle { text-transform:none; letter-spacing:0; font-weight:400; margin-left:10px; }
.ask { border-left:4px solid var(--edit); background:var(--card); padding:2px 12px 8px; border-radius:4px; margin-top:14px; }
.problems { border:1px solid var(--bad); border-radius:6px; padding:2px 12px; margin-bottom:12px; } .problems h3 { color:var(--bad); }
table { border-collapse:collapse; width:100%; }
table.list th, table.list td, table.kv th, table.kv td, table.md th, table.md td { border-bottom:1px solid var(--bd); padding:6px 8px; text-align:left; vertical-align:top; }
table.md th, table.md td { border:1px solid var(--bd); }
table.kv th { width:120px; color:var(--mut); font-weight:500; }
table.list th { color:var(--mut); font-weight:600; font-size:12px; }
table.fields tbody th { color:var(--fg); font-weight:600; font-size:14px; }
table.diff { table-layout:fixed; font:12.5px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
col.cn { width:38px; }
table.diff th { text-align:left; font:600 12px sans-serif; color:var(--mut); padding:4px 8px; border-bottom:1px solid var(--bd); }
table.diff td { vertical-align:top; padding:1px 8px; }
td.t { white-space:pre-wrap; word-break:break-word; }
td.n { color:var(--mut); text-align:right; user-select:none; }
tr.chg td.l, tr.del td.l { background:var(--del); } tr.chg td.r, tr.add td.r { background:var(--add); }
tr.fold td { text-align:center; background:var(--card); } tr.fold button { font-size:12px; }
del { background:var(--delw); text-decoration:none; } ins { background:var(--addw); text-decoration:none; }
.cmd { display:flex; gap:8px; align-items:center; background:var(--card); border:1px solid var(--bd); border-radius:6px; padding:8px; margin-bottom:6px; }
.cmd code { flex:1; border:0; background:none; word-break:break-all; font-size:12px; }
button { background:var(--bg); color:var(--fg); border:1px solid var(--bd); border-radius:6px; padding:3px 10px; cursor:pointer; }
footer { color:var(--mut); font-size:12px; margin-top:30px; }
'''

JS = '''
document.querySelectorAll('input.rawtoggle').forEach(b => b.addEventListener('change', e => {
	const box = e.target.closest('div');
	box.querySelector('.rendered').hidden = e.target.checked;
	box.querySelector('.source').hidden = !e.target.checked;
}));
document.querySelectorAll('button.copy').forEach(b => b.addEventListener('click', () => {
	navigator.clipboard.writeText(b.dataset.c);
	b.textContent = 'Copied';
	setTimeout(() => b.textContent = 'Copy', 1200);
}));
document.querySelectorAll('tr.fold button').forEach(b => b.addEventListener('click', () => {
	document.querySelectorAll(`tr[data-fold="${b.dataset.fold}"]`).forEach(r => r.hidden = false);
	b.closest('tr').remove();
}));
'''


def main():
	ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
	sub = ap.add_subparsers(dest='cmd', required=True)
	f = sub.add_parser('fetch', help='save the live body of an issue or PR')
	f.add_argument('workdir')
	f.add_argument('target', help='owner/repo#123')
	b = sub.add_parser('build', help='render manifest.json to index.html')
	b.add_argument('workdir')
	b.add_argument('--offline', action='store_true', help='skip the re-read of live bodies')
	args = ap.parse_args()
	# abspath, not resolve: `.agent` is a symlink, and the commands on the page should name the
	# path the user knows.
	workdir = pathlib.Path(os.path.abspath(os.path.expanduser(args.workdir)))
	workdir.mkdir(parents=True, exist_ok=True)
	if args.cmd == 'fetch':
		cmd_fetch(workdir, args.target)
		return
	manifest_path = workdir / 'manifest.json'
	if not manifest_path.exists():
		sys.exit(f'no {manifest_path}; write it first (shape in SKILL.md)')
	page = Page(workdir, json.loads(manifest_path.read_text()), args.offline).build()
	print(f'wrote {page}')
	if warnings:
		print(f'{len(warnings)} warning(s), listed above', file=sys.stderr)


if __name__ == '__main__':
	main()
