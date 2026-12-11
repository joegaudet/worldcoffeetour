#!/usr/bin/env bash
# Copies the database from Neon to Railway Postgres: pg_dump in the custom format, pg_restore in
# one transaction, then the row count of each table on both sides. Run it in the write freeze.
#   SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... bash scripts/copy-neon-to-railway.sh
# The target must be empty (no migrations): the dump makes the tables. The script prints no URL.
set -euo pipefail
set +x

: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL (Neon).}"
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL (Railway Postgres, the public URL).}"
for tool in pg_dump pg_restore psql; do
  command -v "$tool" >/dev/null || { echo "Install $tool (PostgreSQL client)." >&2; exit 1; }
done

q() { psql "$1" -X -A -t -v ON_ERROR_STOP=1 -c "$2"; }

# pg_dump must be the same major version as the source server, or newer.
server=$(( $(q "$SOURCE_DATABASE_URL" 'show server_version_num') / 10000 ))
client=$(pg_dump --version | grep -oE '[0-9]+' | head -n 1)
if (( client < server )); then
  echo "pg_dump $client is older than the source server ($server). Install pg_dump $server or newer." >&2
  exit 1
fi

if [[ $(q "$TARGET_DATABASE_URL" "select count(*) from pg_tables where schemaname = 'public'") != 0 ]]; then
  echo "The target has tables in the public schema. Use an empty database." >&2
  exit 1
fi

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
pg_dump --format=custom --no-owner --no-privileges --dbname="$SOURCE_DATABASE_URL" --file="$dir/wct.dump"
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction \
  --dbname="$TARGET_DATABASE_URL" "$dir/wct.dump"
echo "Restored the dump."

failed=0
for table in $(q "$SOURCE_DATABASE_URL" "select tablename from pg_tables where schemaname = 'public' order by 1"); do
  source=$(q "$SOURCE_DATABASE_URL" "select count(*) from public.\"$table\"")
  target=$(q "$TARGET_DATABASE_URL" "select count(*) from public.\"$table\"")
  if [[ $source == "$target" ]]; then
    echo "ok        $table: $source rows"
  else
    echo "DIFFERENT $table: source $source, target $target"
    failed=1
  fi
done
if (( failed )); then
  echo "The row counts are different. Do not continue the cutover." >&2
  exit 1
fi
echo "All the row counts are the same."
