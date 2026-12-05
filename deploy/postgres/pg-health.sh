#!/usr/bin/env bash
# EaseCab DB health: backup freshness, replica streaming + lag, disk. Telegram on state change only.
set -uo pipefail
ENV=/opt/easecab/packages/api/.env
FLAG=/var/lib/easecab-pg-health.bad
problems=()
newest=$(ls -1t /var/backups/easecab/hourly/*.dump 2>/dev/null | head -1)
if [ -z "$newest" ] || [ $(( $(date +%s) - $(stat -c %Y "$newest") )) -gt 7800 ]; then problems+=("no backup in 2h10m"); fi
rep=$(sudo -u postgres psql -Atc "select state || ' ' || coalesce(extract(epoch from replay_lag)::int,0) from pg_stat_replication limit 1")
case "$rep" in streaming\ *) [ "${rep#* }" -gt 120 ] && problems+=("replica lag ${rep#* }s") ;; *) problems+=("replica not streaming (${rep:-none})") ;; esac
disk=$(df --output=pcent / | tail -1 | tr -dc 0-9); [ "$disk" -ge 80 ] && problems+=("root disk ${disk}%")
send() {
  local tok chat; tok=$(grep -m1 '^TELEGRAM_ALERT_BOT_TOKEN=' "$ENV" | cut -d= -f2-); chat=$(grep -m1 '^TELEGRAM_ALERT_CHAT_ID=' "$ENV" | cut -d= -f2-)
  [ -n "$tok" ] && curl -fsS -m 15 "https://api.telegram.org/bot$tok/sendMessage" --data-urlencode chat_id="$chat" --data-urlencode text="$1" >/dev/null || true
}
if [ ${#problems[@]} -gt 0 ]; then
  [ -f "$FLAG" ] || send "EaseCab DB problem: ${problems[*]}"; touch "$FLAG"
else
  [ -f "$FLAG" ] && send "EaseCab DB healthy again"; rm -f "$FLAG"
fi
