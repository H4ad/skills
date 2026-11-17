#!/usr/bin/env bash
# Create a Slidev deck from the template and install its dependencies.
set -euo pipefail

dir=${1:?usage: scaffold.sh <deck-dir>}
here=$(cd "$(dirname "$0")/.." && pwd)

if [ -e "$dir" ] && [ -n "$(ls -A "$dir" 2>/dev/null)" ]; then
  echo "scaffold: $dir is not empty" >&2
  exit 1
fi
mkdir -p "$dir"
cp -r "$here/template/." "$dir/"
cd "$dir"

# No version pins: pnpm's minimumReleaseAge rejects fresh releases, and an
# unpinned add picks the newest version it allows.
pnpm add -D @slidev/cli @slidev/theme-default playwright-chromium >/dev/null

# @comark/markdown-it (pulled in by Slidev 53) imports markdown-it 14 internals
# but pnpm can resolve markdown-it 15, which fails with ERR_PACKAGE_PATH_NOT_EXPORTED.
if ls node_modules/.pnpm | grep -q '^@comark+markdown-it@.*markdown-it@15'; then
  node -e 'const f="package.json",p=JSON.parse(require("fs").readFileSync(f));p.pnpm={overrides:{"markdown-it":"^14"}};require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\n")'
  rm -rf node_modules pnpm-lock.yaml
  pnpm install >/dev/null
fi

npx slidev build slides.md --out .scaffold-check >/dev/null
rm -rf .scaffold-check
echo "scaffold: $dir ready, run 'pnpm dev' there"
