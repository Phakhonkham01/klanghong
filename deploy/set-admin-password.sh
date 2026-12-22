#!/usr/bin/env bash
# Run on the server, by the owner: sets a committee account's password and lifts its sign-in lock.
# The password is typed at a hidden prompt; it is never an argument and never written to disk.
set -euo pipefail
cd /opt/klanghong/stack
set -a
. ./.env
set +a

psql_() { sudo docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d postgres -qtA "$@"; }

read -rp "Username: " code
code=$(printf '%s' "$code" | tr -d '[:space:]' | tr '[:lower:]' '[:upper:]')
[[ $code =~ ^[A-Z0-9]{3,20}$ ]] || { echo "username must be 3-20 letters or digits"; exit 1; }
id=$(psql_ -c "select id from public.profiles where role='committee' and student_code='$code'" </dev/null)
[ -n "$id" ] || { echo "no committee account named $code"; exit 1; }

read -rsp "New password: " pw; echo
read -rsp "Type it again: " pw2; echo
[ "$pw" = "$pw2" ] || { echo "the two passwords differ"; exit 1; }
[[ ${#pw} -ge 8 && ${#pw} -le 72 ]] || { echo "password must be 8-72 characters"; exit 1; }

printf '%s' "$pw" |
  node -e 'process.stdout.write(JSON.stringify({ password: require("fs").readFileSync(0, "utf8") }))' |
  curl -sf -o /dev/null -X PUT "http://127.0.0.1:9999/admin/users/$id" \
    -H "Authorization: Bearer $SERVICE_ROLE_KEY" -H "Content-Type: application/json" --data-binary @- ||
  { echo "the auth service refused the change"; exit 1; }

psql_ -c "delete from public.login_failures where account='code:$code';
          delete from public.login_locks where account='code:$code';" </dev/null
echo "password changed for $code"
