#!/usr/bin/env bash
# Собирает mission-control (корень сайта) и STRATO-MIND (/strato-mind/) и публикует в ветку gh-pages.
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

cd "$ROOT/strato-mind/app"
npm ci
npm test
npm run build
mkdir -p "$TMP/strato-mind"
cp -R dist/. "$TMP/strato-mind/"
cd "$TMP"
git init -q -b gh-pages
git config user.name "$(git -C "$ROOT" config user.name)"
git config user.email "$(git -C "$ROOT" config user.email)"
git add -A
git commit -q -m "Deploy mission-control + strato-mind @ $SHA"
git push -q --force "$REMOTE" gh-pages
echo "Опубликовано: ветка gh-pages, сборка из $SHA"
