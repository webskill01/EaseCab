#!/usr/bin/env bash
# Rehearsal on root: fresh 'easecab' DB <- dump of Supabase public schema, then compare + read-only checks.
# DESTRUCTIVE to the local 'easecab' DB, so it refuses to run after the cutover.
set -euo pipefail
[ -e /root/.easecab-cutover-done ] && { echo "ABORT: cutover done — easecab is production now"; exit 1; }
n=$(sudo -u postgres psql -Atc "select count(*) from pg_stat_activity where datname='easecab' and pid<>pg_backend_pid()")
[ "$n" = "0" ] || { echo "ABORT: $n connection(s) to local easecab"; exit 1; }
SRC="$(cat /root/.supa-src)"
DST="postgresql://easecab_app:$(cat /root/.easecab-db-pass)@127.0.0.1:5432/easecab"
D=/root/rehearsal; mkdir -p -m 700 $D
t0=$(date +%s)

echo "== 1. fresh DB"
sudo -u postgres psql -q -v ON_ERROR_STOP=1 <<'SQL'
DROP DATABASE IF EXISTS easecab;
CREATE DATABASE easecab OWNER easecab_app ENCODING 'UTF8' LC_COLLATE 'en_US.UTF-8' LC_CTYPE 'en_US.UTF-8' TEMPLATE template0;
\c easecab
CREATE SCHEMA extensions;
CREATE EXTENSION pg_trgm SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO easecab_app;
ALTER DATABASE easecab SET search_path = "$user", public, extensions;
ALTER DATABASE easecab SET timezone = 'UTC';
SQL

echo "== 2. dump Supabase"
pg_dump "$SRC" -Fc --schema=public --no-owner --no-privileges -f $D/supa.dump
t1=$(date +%s)
echo "tables in dump: $(pg_restore --list $D/supa.dump | grep -c 'TABLE DATA')  size: $(du -h $D/supa.dump | cut -f1)"

echo "== 3. restore (skip public schema itself + its comment; ours already exists)"
pg_restore --list $D/supa.dump | grep -vE ' SCHEMA - public | COMMENT - SCHEMA public ' > $D/supa.list
PGPASSWORD="$(cat /root/.easecab-db-pass)" pg_restore -h 127.0.0.1 -U easecab_app -d easecab \
  --no-owner --exit-on-error -L $D/supa.list $D/supa.dump
sudo -u postgres psql -q -d easecab -c "ANALYZE"
t2=$(date +%s)

echo "== 4. compare"
cd /opt/easecab/packages/api
NODE_PATH=/opt/easecab/node_modules node /root/db-compare.js "$SRC" "$DST" || echo "(DIFFs on busy tables are expected while Supabase is live)"

echo "== 5. read-only checks"
DATABASE_URL="$DST" DIRECT_URL="$DST" npx --no-install prisma migrate status 2>&1 | grep -E "migrations found|up to date|not yet applied|failed" || true
PGPASSWORD="$(cat /root/.easecab-db-pass)" psql -h 127.0.0.1 -U easecab_app -d easecab -At <<'SQL'
select 'owner of users: ' || tableowner from pg_tables where tablename='users';
select 'trgm indexes: ' || count(*) from pg_indexes where schemaname='public' and indexdef ilike '%trgm%';
select 'fuzzy city: ' || (select canonical_name from cities order by extensions.similarity(canonical_name,'patyala') desc limit 1);
select 'newest ride (UTC): ' || max(created_at) from rides;
select 'anon/authenticated roles exist: ' || count(*) from pg_roles where rolname in ('anon','authenticated');
SQL
echo "== TIMES: dump $((t1-t0))s, restore $((t2-t1))s, total incl. checks $(( $(date +%s)-t0 ))s"
