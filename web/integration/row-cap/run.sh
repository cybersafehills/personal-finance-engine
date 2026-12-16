#!/usr/bin/env bash
# Row-limit completeness tests. Needs Homebrew postgresql@17, Docker, Node 22,
# and `npm ci` in web/. ROWCAP_SIZES=999,1001 ./run.sh for a quicker pass.
set -euo pipefail
cd "$(dirname "$0")"
./up.sh start
trap './up.sh stop' EXIT
node --no-warnings --import ./register.mjs --test --test-concurrency=1 ./*.test.mjs
