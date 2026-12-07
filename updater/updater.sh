#!/bin/sh
# Growing Rose updater.
#
# Waits for a request from the app (a small file in /updates, written when someone presses
# "Check for updates" or "Update now" in Settings) and does exactly two things:
#   check   asks GitHub whether a newer version exists (git fetch). No data of yours is sent.
#   update  fast-forwards this folder to the newest version, rebuilds the app, restarts it.
# It never runs anything else, and it cannot read your health data (it has no access to the
# data, keys or backups volumes). It can reach Docker, which is why it is a separate container.

PROJECT="${PROJECT_DIR:-/project}"
FILE="${COMPOSE_FILE_NAME:-docker-compose.yml}"
SERVICE="${APP_SERVICE:-growing-rose}"
DIR="${UPDATES_DIR:-/updates}"
BRANCH="${UPDATE_BRANCH:-main}"

esc() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr '\n\r\t' '   '; }
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# write_status STATE DETAIL [EXTRA_JSON_FIELDS]
write_status() {
  tmp="$DIR/.status.$$"
  printf '{"state":"%s","detail":"%s","at":"%s"%s}\n' "$1" "$(esc "$2")" "$(now)" "${3:+,$3}" > "$tmp" \
    && chmod 644 "$tmp" && mv "$tmp" "$DIR/status.json"
}

g() { git -C "$PROJECT" "$@"; }
compose() { docker compose --project-directory "$PROJECT" -f "$PROJECT/$FILE" -p growing-rose "$@"; }

# Files git writes as root should belong to whoever owns the folder, so a later manual `git pull` works.
fix_owner() { chown -R "$(stat -c %u:%g "$PROJECT")" "$PROJECT" 2>/dev/null || true; }

need_git() {
  if [ ! -d "$PROJECT/.git" ]; then
    write_status error "This copy was not installed with git, so it cannot update itself. Download the new version and run: docker compose up -d --build"
    return 1
  fi
}

fetch_latest() {
  out=$(timeout 90 git -C "$PROJECT" fetch --quiet origin "$BRANCH" 2>&1) || {
    write_status error "Could not reach GitHub. Check the NAS's internet connection. ($out)"
    return 1
  }
  fix_owner
}

do_check() {
  write_status checking "Asking GitHub whether there is a newer version"
  need_git || return
  fetch_latest || return
  cur=$(g rev-parse --short HEAD)
  latest=$(g rev-parse --short "origin/$BRANCH")
  behind=$(g rev-list --count "HEAD..origin/$BRANCH")
  commits=$(g log --format='%s' "HEAD..origin/$BRANCH" | head -n 10 | while IFS= read -r line; do printf '"%s",' "$(esc "$line")"; done)
  write_status checked "" "\"current\":\"$cur\",\"latest\":\"$latest\",\"behind\":$behind,\"commits\":[${commits%,}]"
}

do_update() {
  write_status updating "Getting the new version"
  need_git || return
  fetch_latest || return
  if ! out=$(g merge --ff-only "origin/$BRANCH" 2>&1); then
    write_status error "Could not apply the update, because this folder has local changes or has diverged. Update by hand with git. ($out)"
    return
  fi
  fix_owner
  write_status updating "Building the new version. This can take 10 minutes or more on a NAS. Growing Rose keeps running meanwhile."
  if ! compose build "$SERVICE" > "$DIR/update.log" 2>&1; then
    write_status error "The build failed, so Growing Rose is still running the old version. $(tail -n 3 "$DIR/update.log")"
    return
  fi
  write_status updating "Restarting Growing Rose"
  if ! compose up -d --no-deps "$SERVICE" >> "$DIR/update.log" 2>&1; then
    write_status error "Could not restart Growing Rose. $(tail -n 3 "$DIR/update.log")"
    return
  fi
  cur=$(g rev-parse --short HEAD)
  write_status done "Updated" "\"current\":\"$cur\""
}

chown 1000:1000 "$DIR" 2>/dev/null; chmod 770 "$DIR" 2>/dev/null
git config --global --add safe.directory "$PROJECT"
rm -f "$DIR/.busy" "$DIR/request"
write_status idle ""

while true; do
  date +%s > "$DIR/heartbeat"
  if [ -f "$DIR/request" ] && [ ! -f "$DIR/.busy" ]; then
    req=$(cat "$DIR/request"); rm -f "$DIR/request"
    touch "$DIR/.busy"
    # Run in the background so the heartbeat keeps ticking during a long build.
    ( case "$req" in check) do_check ;; update) do_update ;; esac; rm -f "$DIR/.busy" ) &
  fi
  sleep 2
done
