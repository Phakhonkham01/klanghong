#!/usr/bin/env bash
# Run every minute by klanghong-deploy.timer: deploy origin/main when it has a new commit.
# The server pulls from the public repository, so GitHub holds no key to this machine.
# A commit that fails to deploy is not retried; push a fix, or delete /opt/klanghong/failed.
set -euo pipefail
ROOT=/opt/klanghong
REPO=$ROOT/repo

exec 9>"$ROOT/deploy.lock"
flock -n 9 || exit 0

[ -d "$REPO/.git" ] || git clone -q https://github.com/Phakhonkham01/klanghong.git "$REPO"
git -C "$REPO" fetch -q origin main
new=$(git -C "$REPO" rev-parse origin/main)
[ "$new" != "$(cat "$ROOT/deployed" 2>/dev/null)" ] || exit 0
[ "$new" != "$(cat "$ROOT/failed" 2>/dev/null)" ] || exit 0

echo "deploying $new"
git -C "$REPO" reset -q --hard "$new"
rsync -a --delete --exclude .git --exclude node_modules --exclude '.next*' --exclude '.env*' \
  "$REPO/" "$ROOT/app/"

domain=$(sed -n 's/^DOMAIN=//p' "$ROOT/stack/.env")
if (cd "$ROOT/app/deploy" && DOMAIN=$domain AWS_COMMIT_ID=$new ./setup.sh); then
  echo "$new" >"$ROOT/deployed"
  rm -f "$ROOT/failed"
  echo "deployed $new"
else
  echo "$new" >"$ROOT/failed"
  echo "deploy of $new failed"
  exit 1
fi
