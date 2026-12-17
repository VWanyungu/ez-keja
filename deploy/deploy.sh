#!/usr/bin/env bash
# Server-side deploy of one commit: `deploy/deploy.sh <sha>`. Run as the app user (never root) by the GitHub
# Actions workflow over SSH (.github/workflows/deploy.yml), or by hand for a rollback to a known sha.
#
# Order: record the running sha, check out the new one, install the locked dependencies, take a database dump
# (the pre-migration backup), migrate, run the preflight checks, reload the API, wait for /health, then point the
# web root at the frontend build the workflow already copied to releases/<sha>. If anything after the checkout
# fails, the previous sha is checked out and the API reloaded again. Migrations are NEVER rolled back: write
# them expand-then-contract (add first, remove in a later release) so the previous code runs on the new schema.
#
# Environment (all optional): KHUNT_DIR (repo root, default: the parent of this script's folder),
# KHUNT_ENV_FILE (default: $KHUNT_DIR/backend/.env, only checked for existence; the app reads it itself),
# BACKUP_ENV_FILE (passed to backup.sh; default ~/backup.env when it exists, else the dump is skipped and the script says so), WEB_RELEASES_DIR
# (default /var/www/azkeja/releases) and WEB_CURRENT_LINK (default /var/www/azkeja/current, nginx serves this),
# PM2_APP_NAME (khunt-api), HEALTH_URL (http://127.0.0.1:$PORT/health), PORT (3000), HEALTH_WAIT_SECONDS (30).
set -euo pipefail
# A non-interactive SSH session has a short PATH; bun and pm2 live under the app user's home.
export PATH="$HOME/.bun/bin:$HOME/.local/bin:/usr/local/bin:$PATH"
[[ -z "${BACKUP_ENV_FILE:-}" && -f "$HOME/backup.env" ]] && export BACKUP_ENV_FILE="$HOME/backup.env"

sha="${1:-}"
if [[ ! "$sha" =~ ^[0-9a-f]{7,40}$ ]]; then
  echo "usage: deploy.sh <git sha>" >&2
  exit 2
fi

root="${KHUNT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
app="${PM2_APP_NAME:-khunt-api}"
health_url="${HEALTH_URL:-http://127.0.0.1:${PORT:-3000}/health}"
wait_s="${HEALTH_WAIT_SECONDS:-30}"
releases="${WEB_RELEASES_DIR:-/var/www/azkeja/releases}"
current_link="${WEB_CURRENT_LINK:-/var/www/azkeja/current}"
log() { printf '%s deploy %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

cd "$root"
[[ -f "${KHUNT_ENV_FILE:-$root/backend/.env}" ]] || { log "no backend/.env on this server"; exit 2; }
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  log "the checkout has local changes; refusing to deploy over them"
  exit 2
fi
[[ -d "$releases/$sha" ]] || log "warning: no frontend build at $releases/$sha"

previous="$(git rev-parse HEAD)"
export NODE_ENV=production

healthy() {
  local deadline=$((SECONDS + wait_s))
  while (( SECONDS < deadline )); do
    if curl -fsS -m 5 -o /dev/null "$health_url"; then return 0; fi
    sleep 2
  done
  return 1
}

rollback() {
  trap - ERR
  log "FAILED, going back to $previous (migrations are not rolled back)"
  git checkout --quiet "$previous"
  (cd "$root/backend" && bun install --frozen-lockfile) || true
  pm2 reload "$root/deploy/ecosystem.config.cjs" --only "$app" --env production --update-env || log "rollback reload failed: fix by hand"
  healthy && log "rolled back, API healthy again" || log "rolled back but /health still fails"
  exit 1
}

log "deploying $sha (running: $previous)"
git fetch --quiet origin
git checkout --quiet "$sha"
trap rollback ERR

(cd "$root/backend" && bun install --frozen-lockfile)

if [[ -n "${BACKUP_ENV_FILE:-}" ]]; then
  log "pre-migration backup"
  "$root/deploy/backup.sh"
else
  log "warning: BACKUP_ENV_FILE is not set, no pre-migration backup"
fi

(cd "$root/backend" && bun run migrate)
(cd "$root/backend" && bun scripts/preflight.ts)

pm2 reload "$root/deploy/ecosystem.config.cjs" --only "$app" --env production --update-env
pm2 save >/dev/null
healthy || { log "/health did not answer 2xx within ${wait_s}s"; false; }

# The API is up: publish the frontend that matches it (atomic symlink swap).
if [[ -d "$releases/$sha" ]]; then
  ln -sfn "$releases/$sha" "$current_link.new" && mv -Tf "$current_link.new" "$current_link"
fi
trap - ERR
# Keep the five newest frontend builds for a hand rollback.
if [[ -d "$releases" ]]; then (cd "$releases" && ls -1t | tail -n +6 | xargs -r rm -r --); fi
log "deployed $sha"
