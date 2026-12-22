#!/usr/bin/env bash
# Run on the server, from /opt/klanghong/app/deploy. Safe to re-run.
#   DOMAIN=example.com ./setup.sh
# Expects /opt/klanghong/app.env (Wenova, timezone and admin settings).
set -euo pipefail
: "${DOMAIN:?set DOMAIN}"
ROOT=/opt/klanghong
STACK=$ROOT/stack
APP=$ROOT/app
mkdir -p "$STACK/volumes"
cp docker-compose.yml "$STACK/"

# Secrets are generated once, on the server, and never leave it.
if [ ! -f "$STACK/.env" ]; then
  umask 077
  node - > "$STACK/.env" <<'JS'
const c = require("node:crypto");
const secret = c.randomBytes(32).toString("hex");
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role) => {
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b({ alg: "HS256", typ: "JWT" })}.${b({ role, iss: "supabase", iat, exp: iat + 315360000 })}`;
  return `${body}.${c.createHmac("sha256", secret).update(body).digest("base64url")}`;
};
console.log(`POSTGRES_PASSWORD=${c.randomBytes(24).toString("hex")}`);
console.log(`JWT_SECRET=${secret}`);
console.log(`ANON_KEY=${jwt("anon")}`);
console.log(`SERVICE_ROLE_KEY=${jwt("service_role")}`);
JS
  umask 022
fi
sed -i '/^DOMAIN=/d' "$STACK/.env"
echo "DOMAIN=$DOMAIN" >> "$STACK/.env"

# Database init scripts (only read on the very first start).
cat > "$STACK/volumes/roles.sql" <<'SQL'
\set pgpass `echo "$POSTGRES_PASSWORD"`
ALTER USER authenticator WITH PASSWORD :'pgpass';
ALTER USER pgbouncer WITH PASSWORD :'pgpass';
ALTER USER supabase_auth_admin WITH PASSWORD :'pgpass';
ALTER USER supabase_storage_admin WITH PASSWORD :'pgpass';
SQL
cat > "$STACK/volumes/jwt.sql" <<'SQL'
\set jwt_exp `echo "$JWT_EXP"`
ALTER DATABASE postgres SET "app.settings.jwt_exp" TO :'jwt_exp';
SQL

cd "$STACK"
sudo docker compose up -d --wait

psql_() { sudo docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d postgres "$@"; }

echo "waiting for auth and storage to create their tables"
for _ in $(seq 60); do
  ok=$(psql_ -tAc "select to_regclass('storage.buckets') is not null
                     and exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='allowed_mime_types')
                     and to_regclass('auth.identities') is not null" </dev/null)
  [ "$ok" = t ] && curl -sf localhost:5000/status >/dev/null && curl -sf localhost:9999/health >/dev/null && break
  sleep 3
done

# Same bookkeeping as scripts/migrate.mts.
psql_ -c "create schema if not exists ops; revoke all on schema ops from public;
  create table if not exists ops.migrations (name text primary key, sha256 text not null, applied_at timestamptz not null default now());" </dev/null
for f in "$APP"/supabase/migrations/*.sql; do
  name=$(basename "$f"); hash=$(sha256sum "$f" | cut -d' ' -f1)
  prev=$(psql_ -tAc "select sha256 from ops.migrations where name='$name'" </dev/null)
  [ "$prev" = "$hash" ] && continue
  { cat "$f"; echo ";"; echo "insert into ops.migrations(name,sha256) values ('$name','$hash')
      on conflict (name) do update set sha256=excluded.sha256, applied_at=now();"; } | psql_ -1 >/dev/null
  echo "applied $name"
done
psql_ -c "notify pgrst, 'reload schema'" </dev/null

# App env: public URL + keys from this stack, the rest from app.env.
set -a; . "$STACK/.env"; set +a
umask 077
{
  echo "NEXT_PUBLIC_SUPABASE_URL=https://$DOMAIN"
  echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY"
  echo "SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY"
  echo "NEXT_PUBLIC_MOVED_NOTICE=1"
  cat "$ROOT/app.env"
} > "$APP/.env.production"
umask 022

cd "$APP"
[ "$(pnpm -v 2>/dev/null)" = 12.11.2 ] || sudo npm install -g --silent pnpm@12.11.2
CI=true pnpm install --frozen-lockfile
# Build beside the running copy, then swap: a failed build leaves the live site as it was.
rm -rf .next-build
mkdir -p .next-build
[ -d .next/cache ] && cp -a .next/cache .next-build/
NEXT_DIST_DIR=.next-build NODE_OPTIONS=--max-old-space-size=2048 pnpm build
rm -rf .next
mv .next-build .next

sudo cp deploy/klanghong.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable klanghong >/dev/null 2>&1
sudo systemctl restart klanghong

sed "s/{\$DOMAIN}/$DOMAIN/" deploy/Caddyfile | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl reload-or-restart caddy

sudo cp deploy/backup.sh /etc/cron.daily/klanghong-backup
sudo chmod 755 /etc/cron.daily/klanghong-backup
sudo cp deploy/klanghong-deploy.service deploy/klanghong-deploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now klanghong-deploy.timer >/dev/null 2>&1
echo "setup done"
