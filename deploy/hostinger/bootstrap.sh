#!/bin/sh
# Starts a Commander server (the Live room server or the account service)
# inside a stock Node image, for a Docker manager that only pulls images and
# never builds one. The server's own files are fetched from the public
# repository at one full commit SHA, so what runs is exactly that revision;
# they are kept in the home volume, and a restart with the same revision
# starts at once without the network.
#
#   LIVE_REVISION     full commit SHA to run
#   LIVE_REPOSITORY   owner/name on GitHub (this repository by default)
#   COMMANDER_ENTRY   the server to start (server/live-server.js by default)
set -eu

: "${LIVE_REVISION:?Set LIVE_REVISION to the commit to run}"
repository="${LIVE_REPOSITORY:-tuitamogamer-gpt/mtg-commander-simulator}"
source="https://raw.githubusercontent.com/$repository/$LIVE_REVISION"
app="$HOME/app/$LIVE_REVISION"

# What both servers import, the lockfile, the database schema, and the scripts
# run on the server (the outside checks and account housekeeping).
# The Dockerfile beside this script copies the same set.
files="package.json package-lock.json logic.js api/ws.js api/account.js server/live-server.js server/account-server.js server/origins.js server/postgres.js server/postgres-room-store.js server/postgres-account-store.js server/account-records.js server/migrations/001-commander.sql scripts/migrate-postgres.mjs scripts/live-smoke.mjs scripts/account-smoke.mjs scripts/account-admin.mjs"

if [ ! -f "$app/.ready" ]; then
  echo "Commander: fetching revision $LIVE_REVISION"
  staging="$app.fetching"
  rm -rf "$staging"
  for file in $files; do
    mkdir -p "$staging/$(dirname "$file")"
    wget -q -O "$staging/$file" "$source/$file"
  done
  (cd "$staging" && npm ci --omit=dev --no-audit --no-fund)
  touch "$staging/.ready"
  rm -rf "$app"
  mv "$staging" "$app"
  # Only the revision in use is kept.
  for other in "$HOME/app"/*; do
    [ "$other" = "$app" ] || rm -rf "$other"
  done
fi

cd "$app"
exec node "${COMMANDER_ENTRY:-server/live-server.js}"
