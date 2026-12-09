#!/usr/bin/env bash
# Собирает mission-control и публикует сборку в ветку gh-pages (GitHub Pages).
# Запуск из любой папки репозитория:  ./scripts/deploy-pages.sh
set -euo pipefail
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
REMOTE="$(git -C "$ROOT" remote get-url origin)"
SHA="$(git -C "$ROOT" rev-parse --short HEAD)"

cd "$ROOT/mission-control"
npm ci
npm test
npm run build
touch dist/.nojekyll

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -R dist/. "$TMP/"
cd "$TMP"
git init -q -b gh-pages
git config user.name "$(git -C "$ROOT" config user.name)"
git config user.email "$(git -C "$ROOT" config user.email)"
git add -A
git commit -q -m "Deploy mission-control @ $SHA"
git push -q --force "$REMOTE" gh-pages
echo "Опубликовано: ветка gh-pages, сборка из $SHA"
