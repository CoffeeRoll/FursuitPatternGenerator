#!/bin/bash
# The repository's own gates for one checkout: type check, lint (must stay at 15 warnings), build, full test suite.
#   check.sh <checkout-dir> [notests]
dir=$(cd "$1" && pwd); cd "$dir/client" || exit 1
echo "== tsc"; npx tsc -p tsconfig.app.json --noEmit 2>&1 | tail -15 && echo "tsc exit ${PIPESTATUS[0]}"
echo "== lint (expect 15 warnings, 0 errors)"; npm run lint > /tmp/lint_$$.txt 2>&1; echo "warnings: $(grep -ciE 'warning ' /tmp/lint_$$.txt)  errors: $(grep -ciE '^\s*x |error ' /tmp/lint_$$.txt)"; tail -3 /tmp/lint_$$.txt; rm -f /tmp/lint_$$.txt
echo "== build"; npm run build 2>&1 | tail -3
if [ "${2:-}" != notests ]; then echo "== tests (about 3 minutes)"; npx vitest run --exclude 'tests/_*' 2>&1 | tail -25; fi
