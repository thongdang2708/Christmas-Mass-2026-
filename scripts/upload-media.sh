#!/usr/bin/env bash
# Upload the videos in public/media/ to the VPS, once (and again whenever a video changes).
# They go to <DEPLOY_PATH>/media/, outside the releases, so normal deploys never re-send them.
# nginx serves them at /media/… (see deploy/nginx.conf).
#
# Usage:  npm run media:upload      (server settings come from the private file .env.deploy, see .env.deploy.example)
set -euo pipefail

# Server settings: from the environment (GitHub Actions secrets), else from the private file .env.deploy.
if [[ -f .env.deploy ]]; then
  while IFS='=' read -r k v; do
    [[ "$k" =~ ^[A-Z_]+$ ]] || continue
    [[ -n "${!k:-}" ]] || export "$k=${v/#\~/$HOME}"
  done < .env.deploy
fi

: "${SSH_HOST:?set SSH_HOST}" "${SSH_USER:?set SSH_USER}" "${DEPLOY_PATH:?set DEPLOY_PATH}"
SSH_OPTS=(-p "${SSH_PORT:-22}" -o BatchMode=yes -o ConnectTimeout=15)
[[ -n "${SSH_KEY:-}" ]] && SSH_OPTS+=(-i "$SSH_KEY")
REMOTE="$SSH_USER@$SSH_HOST"

[[ -d public/media ]] || { echo "public/media/ not found: run this in the project folder." >&2; exit 1; }
count=$(find public/media -type f \( -iname '*.mp4' -o -iname '*.webm' -o -iname '*.mov' \) | wc -l | tr -d ' ')
[[ "$count" -gt 0 ]] || { echo "No videos in public/media/ yet." >&2; exit 1; }

echo "⬆︎  Uploading $count video(s) to $REMOTE:$DEPLOY_PATH/media/"
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '$DEPLOY_PATH/media'"
# --partial: a broken upload of a big file resumes where it stopped. No --delete: nothing on the VPS is removed.
rsync -av --partial --progress --chmod=D2775,F664 --exclude='.gitkeep' -e "ssh ${SSH_OPTS[*]}" public/media/ "$REMOTE:$DEPLOY_PATH/media/"
echo "✔  Done."
