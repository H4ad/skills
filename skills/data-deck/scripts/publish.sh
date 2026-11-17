#!/usr/bin/env bash
# Build a deck as static HTML and publish it to a Cloudflare Pages project.
# Publishing makes the deck public. Run it only when the user asked for it.
set -euo pipefail

deck=${1:?usage: publish.sh <deck-dir> <folder-name>}
name=${2:?usage: publish.sh <deck-dir> <folder-name>}
site=${PR_DOCS_DIR:?set PR_DOCS_DIR to the Cloudflare Pages checkout}
host=${PR_DOCS_HOST:?set PR_DOCS_HOST, for example https://docs.example.com}

cd "$deck"
# .publish-name records which folder this deck owns, so a second deck cannot
# overwrite it and a republish of the same deck updates it in place.
if [ -e "$site/$name" ] && [ "$(cat .publish-name 2>/dev/null)" != "$name" ]; then
  echo "publish: $site/$name exists and belongs to another deck; pick another name" >&2
  exit 1
fi

rm -rf dist
npx slidev build slides.md --base "/$name/" --out dist >/dev/null
# Cloudflare Pages reads _redirects only at the site root, and routerMode: hash
# does not need it.
rm -f dist/_redirects
shopt -s nullglob
for pdf in *.pdf; do cp "$pdf" dist/; done

rm -rf "${site:?}/$name"
mkdir -p "$site/$name"
cp -r dist/. "$site/$name/"
echo "$name" > .publish-name

(cd "$site" && npx --yes wrangler pages deploy . --project-name="${PR_DOCS_PROJECT:?set PR_DOCS_PROJECT}") | grep -E "Success|complete|Error" || true

url="$host/$name/"
asset=$(grep -o 'src="[^"]*\.js"' "$site/$name/index.html" | head -1 | sed 's/src="//; s/"$//')
for i in $(seq 1 30); do
  a=$(curl -s -o /dev/null -w '%{http_code}' "$url")
  b=$(curl -s -o /dev/null -w '%{http_code}' "$host$asset")
  if [ "$a" = 200 ] && [ "$b" = 200 ]; then
    echo "publish: $url"
    exit 0
  fi
  sleep 2
done
echo "publish: $url answered $a, $asset answered $b after 60 s" >&2
exit 1
