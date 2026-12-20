#!/usr/bin/env bash
# Deploy the built site (dist/) to a VPS over SSH, as an atomic release with instant rollback.
#
#   <DEPLOY_PATH>/releases/<id>/   one folder per deploy (the last $KEEP are kept)
#   <DEPLOY_PATH>/current          symlink to the live release; nginx serves this folder
#
# Required environment:  SSH_HOST, SSH_USER, DEPLOY_PATH
# Optional:              SSH_PORT (22), SSH_KEY (path to a private key), RELEASE_ID (git sha or a timestamp),
#                        SITE_URL (checked after the switch; rolls back automatically if it is not healthy),
#                        KEEP (5)
#
# Usage:  npm run build && scripts/deploy.sh   (on a Mac: settings from the private file .env.deploy)
#         scripts/deploy.sh --rollback      # switch back to the previous release
set -euo pipefail

# Server settings: from the environment (GitHub Actions secrets), else from the private file .env.deploy.
if [[ -f .env.deploy ]]; then
  while IFS='=' read -r k v; do
    [[ "$k" =~ ^[A-Z_]+$ ]] || continue
    [[ -n "${!k:-}" ]] || export "$k=${v/#\~/$HOME}"
  done < .env.deploy
fi

: "${SSH_HOST:?set SSH_HOST}" "${SSH_USER:?set SSH_USER}" "${DEPLOY_PATH:?set DEPLOY_PATH}"
PORT="${SSH_PORT:-22}"
KEEP="${KEEP:-5}"
SSH_OPTS=(-p "$PORT" -o BatchMode=yes -o ConnectTimeout=15)
[[ -n "${SSH_KEY:-}" ]] && SSH_OPTS+=(-i "$SSH_KEY")
REMOTE="$SSH_USER@$SSH_HOST"
remote() { ssh "${SSH_OPTS[@]}" "$REMOTE" "$@"; }

switch_to() { # atomic: create a new symlink, then rename it over "current"
  remote "set -e; cd '$DEPLOY_PATH'; ln -sfn 'releases/$1' current.tmp; mv -Tf current.tmp current"
}

if [[ "${1:-}" == "--rollback" ]]; then
  prev=$(remote "cd '$DEPLOY_PATH/releases' && cur=\$(basename \$(readlink -f ../current)) && ls -1t | grep -vx \"\$cur\" | head -1")
  [[ -n "$prev" ]] || { echo "No previous release to roll back to." >&2; exit 1; }
  switch_to "$prev"
  echo "↩︎  Rolled back to $prev"
  exit 0
fi

[[ -f dist/index.html ]] || { echo "dist/index.html not found: run 'npm run build' first." >&2; exit 1; }
ID="${RELEASE_ID:-$(date -u +%Y%m%d%H%M%S)}"

echo "⬆︎  Uploading release $ID to the VPS ($DEPLOY_PATH)"   # the server address is not printed
remote "mkdir -p '$DEPLOY_PATH/releases/$ID'"
# Copy onto the previous release first (hard links), so rsync only sends what changed, e.g. new audio.
remote "cd '$DEPLOY_PATH' && if [ -e current ]; then cp -al current/. 'releases/$ID/' 2>/dev/null || true; fi"
# Videos (media/) are not part of a release: they live in $DEPLOY_PATH/media, uploaded by scripts/upload-media.sh.
rsync -az --delete --exclude=/media/ -e "ssh ${SSH_OPTS[*]}" dist/ "$REMOTE:$DEPLOY_PATH/releases/$ID/"

previous=$(remote "readlink '$DEPLOY_PATH/current' 2>/dev/null || true")
switch_to "$ID"
echo "✔  Live: $ID"

if [[ -n "${SITE_URL:-}" ]]; then
  echo "🩺 Checking the site"
  ok=0
  for _ in 1 2 3 4 5; do
    if curl -fsS --max-time 10 "$SITE_URL" | grep -q 'id="app"'; then ok=1; break; fi
    sleep 3
  done
  if [[ $ok -ne 1 ]]; then
    echo "✘  Health check failed." >&2
    if [[ -n "$previous" ]]; then
      remote "cd '$DEPLOY_PATH' && ln -sfn '$previous' current.tmp && mv -Tf current.tmp current"
      echo "↩︎  Rolled back to $previous" >&2
    fi
    remote "rm -rf '$DEPLOY_PATH/releases/$ID'" # a broken release must never be a rollback target
    exit 1
  fi
  echo "✔  Healthy"
fi

# Keep the newest $KEEP releases (never the live one).
remote "cd '$DEPLOY_PATH/releases' && cur=\$(basename \$(readlink -f ../current)) && ls -1t | grep -vx \"\$cur\" | tail -n +$KEEP | xargs -r rm -rf"
