#!/usr/bin/env bash
# Supabase -> local Postgres cutover on root. Stages (run in order):
#   copy      stop DB apps, final dump/restore/compare. Env files untouched.
#   switch    only after a clean copy: point .env files at local PG, start apps, verify.
#   abort     after copy, before switch: start apps unchanged (still on Supabase).
#   rollback  after switch: restore the Supabase .env backups, restart apps.
set -euo pipefail
APPS="easecab-api easecab-cron easecab-bot easecab-bordertax"
ENVS="/opt/easecab/packages/api/.env /opt/easecab/packages/bot/.env"
READY=/root/.easecab-cutover-ready
DONE=/root/.easecab-cutover-done
SRC="$(cat /root/.supa-src)"
DST="postgresql://easecab_app:$(cat /root/.easecab-db-pass)@127.0.0.1:5432/easecab"
compare() { (cd /opt/easecab/packages/api && NODE_PATH=/opt/easecab/node_modules node /root/db-compare.js "$1" "$2"); }

case "${1:-}" in
copy)
  [ -e "$DONE" ] && { echo "ABORT: cutover already done"; exit 1; }
  command -v pm2 >/dev/null
  stamp=$(date +%Y%m%d%H%M)
  for f in $ENVS; do cp -p "$f" "$f.bak-supabase-$stamp"; echo "backup: $f.bak-supabase-$stamp"; done
  echo "== border tax in flight (worker drains these before stopping):"
  psql "$SRC" -Atc "select status, count(*) from border_tax_requests where status in ('queued','filling','awaiting_captcha','awaiting_payment') group by 1" || true
  echo "== stopping easecab-bordertax (drain, up to 9 min) $(date +%T)"
  pm2 stop easecab-bordertax >/dev/null
  echo "== stopping api, cron, bot — DOWNTIME STARTS $(date +%T)"
  pm2 stop easecab-api easecab-cron easecab-bot >/dev/null
  sleep 2
  /root/rehearse.sh
  echo "== strict compare (apps stopped: everything must match)"
  if compare "$SRC" "$DST"; then touch "$READY"; echo "READY — run: cutover.sh switch"; else echo "MISMATCH — run: cutover.sh abort"; exit 1; fi
  ;;
switch)
  [ -e "$READY" ] || { echo "ABORT: no clean copy (run copy first)"; exit 1; }
  for f in $ENVS; do
    grep -q '^DATABASE_URL=' "$f" || { echo "ABORT: no DATABASE_URL in $f"; exit 1; }
    sed -i -e "s|^DATABASE_URL=.*|DATABASE_URL=\"$DST\"|" -e "s|^DIRECT_URL=.*|DIRECT_URL=\"$DST\"|" "$f"
    echo "switched: $f ($(grep -cE '^(DATABASE|DIRECT)_URL=.*127\.0\.0\.1' "$f") url line(s))"
  done
  mv "$READY" "$DONE"
  pm2 restart $APPS >/dev/null
  echo "== apps started — DOWNTIME ENDS $(date +%T)"
  sleep 10
  echo "ping: $(curl -s -m 5 http://127.0.0.1:4000/ping)"
  echo "== local DB connections by client:"
  sudo -u postgres psql -Atc "select usename, count(*) from pg_stat_activity where datname='easecab' group by 1"
  echo "== connections still open to Supabase ports (want 0): $(ss -tnH state established '( dport = :6543 or dport = :5432 )' | grep -vc '127.0.0.1' || true)"
  pm2 ls | grep -E 'easecab-(api|cron|bot|bordertax)'
  ;;
abort)
  rm -f "$READY"
  pm2 restart $APPS >/dev/null; echo "apps restarted on Supabase (env untouched)"; pm2 ls | grep -E 'easecab-(api|cron|bot|bordertax)'
  ;;
rollback)
  for f in $ENVS; do b=$(ls -1t "$f".bak-supabase-* | head -1); cp -p "$b" "$f"; echo "restored $b"; done
  rm -f "$DONE"
  pm2 restart $APPS >/dev/null; echo "apps restarted on Supabase"; pm2 ls | grep -E 'easecab-(api|cron|bot|bordertax)'
  ;;
*) echo "usage: cutover.sh copy|switch|abort|rollback"; exit 2 ;;
esac
