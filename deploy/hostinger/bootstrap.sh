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
#   LIVE_MAX_TABLES   above 0, the rules engine is fetched too: the room
#                     server then plays that many tables itself
set -eu

: "${LIVE_REVISION:?Set LIVE_REVISION to the commit to run}"
repository="${LIVE_REPOSITORY:-tuitamogamer-gpt/mtg-commander-simulator}"
source="https://raw.githubusercontent.com/$repository/$LIVE_REVISION"
app="$HOME/app/$LIVE_REVISION"

# What both servers import, the lockfile, the database schema, and the scripts
# run on the server (the outside checks and account housekeeping).
# The Dockerfile beside this script copies the same set.
files="package.json package-lock.json logic.js api/ws.js api/account.js server/live-server.js server/table-host.js server/account-server.js server/origins.js server/postgres.js server/postgres-room-store.js server/postgres-account-store.js server/account-records.js server/migrations/001-commander.sql scripts/migrate-postgres.mjs scripts/live-smoke.mjs scripts/account-smoke.mjs scripts/account-admin.mjs"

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

# The rules engine, only where tables are played: the module lists name every
# file it needs, so this never drifts from the page's own list.
entry="${COMMANDER_ENTRY:-server/live-server.js}"
if [ "${LIVE_MAX_TABLES:-0}" != 0 ] && [ "$entry" = server/live-server.js ] && [ ! -f "$app/.tables" ]; then
  echo "Commander: fetching the rules engine"
  cd "$app"
  for file in server/table-worker.js server/table-game.js server/table-engine.js scripts/source-audit.mjs \
    src/app-startup.js src/oracle-catalog-full.js src/data.js; do
    mkdir -p "$(dirname "$file")"
    wget -q -O "$file" "$source/$file"
  done
  mkdir -p src/modules
  sed -n "s#^import '\./\([^']*\)';.*#src/\1#p" src/app-startup.js src/oracle-catalog-full.js | sort -u |
    SOURCE="$source" xargs -P 8 -n 1 sh -c 'mkdir -p "$(dirname "$1")" && wget -q -O "$1" "$SOURCE/$1" || exit 255' fetch
  # A few modules import a helper by name; the lists do not repeat those.
  sed -n "s#^import {[^}]*} from '\./\([^']*\)';.*#src/modules/\1#p" src/modules/*.js | sort -u |
    while read -r file; do [ -f "$file" ] || wget -q -O "$file" "$source/$file"; done
  touch "$app/.tables"
fi

cd "$app"
exec node "${COMMANDER_ENTRY:-server/live-server.js}"
