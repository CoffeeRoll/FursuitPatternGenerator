#!/usr/bin/env bash
# Builds the static web app into client/dist.
#
#   ./build.sh               install packages, lint, test and build
#   ./build.sh --skip-tests  install packages and build only
#   ./build.sh --serve       build, then serve the site locally and open it in the browser
#
# Requires Node 20+. Serve client/dist from any static host. Opening client/dist/index.html
# straight from disk does not work: browsers block the app's scripts on file:// pages.
set -euo pipefail

usage="Usage: ./build.sh [--skip-tests] [--serve]
  (no options)    install packages, lint, test and build into client/dist
  --skip-tests    install packages and build only
  --serve         after building, serve the site at http://localhost:4173 and open it"

cd "$(dirname "$0")/client"

skip_tests=false
serve=false
for arg in "$@"; do
  case "$arg" in
    --skip-tests) skip_tests=true ;;
    --serve) serve=true ;;
    -h|--help) echo "$usage"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; echo "$usage" >&2; exit 1 ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or newer is required: https://nodejs.org" >&2
  exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 20 ]; then
  echo "Node.js 20 or newer is required (found $(node --version))." >&2
  exit 1
fi

echo "==> Installing packages"
npm ci

if [ "$skip_tests" = false ]; then
  echo "==> Linting"
  npm run lint
  echo "==> Testing"
  npm test
fi

echo "==> Building"
npm run build

echo "==> Done: the site is in client/dist"

if [ "$serve" = true ]; then
  echo "==> Serving at http://localhost:4173 (Ctrl+C to stop)"
  exec node node_modules/vite/bin/vite.js preview --port 4173 --open
fi
