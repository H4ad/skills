#!/usr/bin/env node
// Validate every skill under skills/ before it is published.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const skillsDir = join(root, 'skills');
const errors = [];
const warnings = [];
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

function frontmatter(text) {
  if (!text.startsWith('---\n')) return null;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return null;

  const fields = {};
  let key = null;
  for (const line of text.slice(4, end).split('\n')) {
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (match) {
      key = match[1];
      const value = match[2].trim();
      fields[key] = value === '>' || value === '|' || value === '>-' || value === '|-' ? '' : value;
    } else if (key && /^\s+/.test(line)) {
      fields[key] = `${fields[key]} ${line.trim()}`.trim();
    }
  }

  for (const [field, value] of Object.entries(fields)) {
    fields[field] = value.replace(/^(['"])(.*)\1$/, '$2').trim();
  }
  return fields;
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

const names = new Set();
let entries = [];
try {
  entries = await readdir(skillsDir, { withFileTypes: true });
} catch {
  fail('skills/ is missing');
}

for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory()) {
    warn(`skills/${entry.name} is not a directory`);
    continue;
  }

  const dir = join(skillsDir, entry.name);
  const file = join(dir, 'SKILL.md');
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    fail(`skills/${entry.name}: missing SKILL.md`);
    continue;
  }

  const fields = frontmatter(text);
  if (!fields) {
    fail(`skills/${entry.name}: SKILL.md has no frontmatter`);
    continue;
  }

  const name = fields.name ?? '';
  const description = fields.description ?? '';

  if (!name) fail(`skills/${entry.name}: missing name`);
  if (!description) fail(`skills/${entry.name}: missing description`);
  if (name && name !== entry.name) {
    fail(`skills/${entry.name}: name "${name}" does not match the folder`);
  }
  if (name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    fail(`skills/${entry.name}: name must be lowercase letters, digits and single hyphens`);
  }
  if (description.length > 1024) {
    fail(`skills/${entry.name}: description is ${description.length} characters, the limit is 1024`);
  }
  if (names.has(name)) fail(`skills/${entry.name}: duplicate name "${name}"`);
  else names.add(name);

  for (const match of text.matchAll(/`((?:scripts|references|template)\/[^`\s]+)`/g)) {
    try {
      await stat(join(dir, match[1]));
    } catch {
      warn(`skills/${entry.name}: referenced path does not exist: ${match[1]}`);
    }
  }
}

try {
  await stat(join(root, 'SKILL.md'));
  fail('a root SKILL.md would shadow every skill under skills/');
} catch {
  // Expected: the repo root is not a skill.
}

const files = await walk(skillsDir);
for (const file of files) {
  if (!file.endsWith('/SKILL.md')) continue;
  const depth = relative(skillsDir, file).split('/').length;
  if (depth !== 2) {
    warn(`${relative(root, file)} is nested; prefer skills/<name>/SKILL.md`);
  }
}

const forbidden = [
  [/\/home\/h4ad\b/, '/home/h4ad'],
  [/\btail[0-9a-f]{6}\b/, 'a tailnet hostname'],
  [/192\.168\.\d+\.\d+/, 'a LAN address'],
  [/viniciusl\.com\.br/, 'a personal domain'],
  [/gh[pousr]_[A-Za-z0-9]{20,}/, 'a GitHub token'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'a GitHub fine-grained token'],
  [/BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/, 'a private key'],
];

for (const file of files) {
  let buffer;
  try {
    buffer = await readFile(file);
  } catch {
    continue;
  }
  if (buffer.includes(0)) continue;
  if (buffer.length > 2_000_000) {
    warn(`${relative(root, file)}: skipped, larger than 2 MB`);
    continue;
  }

  const text = buffer.toString('utf8');
  for (const [pattern, label] of forbidden) {
    if (pattern.test(text)) fail(`${relative(root, file)}: contains ${label}`);
  }
}

for (const message of warnings) console.warn(`warning: ${message}`);

if (errors.length > 0) {
  for (const message of errors) console.error(`error: ${message}`);
  process.exitCode = 1;
} else {
  console.log(`ok: ${names.size} skills (${[...names].sort().join(', ')})`);
}
