#!/usr/bin/env bash
# Create a video directory from the template and point it at a repo's Playwright and assets.
set -euo pipefail

dir=${1:?usage: scaffold.sh <video-dir> [repo]}
repo=${2:-$(git rev-parse --show-toplevel 2>/dev/null || true)}
here=$(cd "$(dirname "$0")/.." && pwd)
[ -n "$repo" ] || { echo "scaffold: pass the repo path, not inside a git repo" >&2; exit 1; }
repo=$(cd "$repo" && pwd)

if [ -e "$dir" ] && [ -n "$(ls -A "$dir" 2>/dev/null)" ]; then
	echo "scaffold: $dir is not empty" >&2
	exit 1
fi

playwright=""
for candidate in tests/e2e/node_modules/playwright frontend/node_modules/playwright node_modules/playwright \
	tests/e2e/node_modules/@playwright/test frontend/node_modules/@playwright/test node_modules/@playwright/test; do
	if [ -f "$repo/$candidate/package.json" ]; then
		playwright="$repo/$candidate/index.mjs"
		break
	fi
done
[ -n "$playwright" ] || { echo "scaffold: no playwright under $repo, install the e2e deps first" >&2; exit 1; }

mkdir -p "$dir"
cp -r "$here/template/." "$dir/"
chmod +x "$dir/build.sh"
sed -i "s#__REPO__#$repo#g" "$dir/cards.html"
printf '{\n\t"repo": "%s",\n\t"playwright": "%s"\n}\n' "$repo" "$playwright" > "$dir/video.config.json"
echo "scaffold: $dir ready (playwright: ${playwright#$repo/})"
