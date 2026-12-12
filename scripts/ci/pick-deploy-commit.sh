#!/usr/bin/env bash
# Chooses what deploy-supabase.yml should deploy: the newest commit on main
# whose CI has passed. CI runs finish in any order, so deploying "the commit
# that triggered this run" can put an older build over a newer one.
#
# Usage: pick-deploy-commit.sh <main-ref> <triggering-sha> < passed-shas
# stdin: one commit SHA per line, from successful CI runs of pushes to main.
set -euo pipefail

main_ref=$1
trigger=$2

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Newest first. Position on main, not the time a run finished, decides.
git rev-list --first-parent "$main_ref" >"$work/history"

if ! grep -Fxq "$trigger" "$work/history"; then
  echo "pick-deploy-commit: $trigger is not on $main_ref" >&2
  exit 1
fi

# The triggering run passed, even if the run list has not caught up yet.
{ cat; echo "$trigger"; } | grep -E '^[0-9a-f]{40}$' >"$work/passed"

grep -m1 -Fxf "$work/passed" "$work/history"
