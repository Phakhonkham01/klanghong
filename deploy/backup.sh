#!/bin/sh
# Daily database + uploaded-files backup, kept 14 days. Same disk as the data:
# copy /opt/klanghong/backups off the server for real disaster recovery.
set -eu
umask 077
cd /opt/klanghong/stack
out=/opt/klanghong/backups
day=$(date +%F)
mkdir -p "$out"
docker compose exec -T db pg_dumpall -U supabase_admin > "$out/db-$day.sql"
gzip -f "$out/db-$day.sql"
tar -czf "$out/files-$day.tar.gz" -C volumes storage
find "$out" -type f -mtime +14 -delete
