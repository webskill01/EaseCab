#!/usr/bin/env bash
# EaseCab hourly DB backup: dump -> tiered local retention -> mirror off-box.
# Tiers: hourly (48), daily at 04:xx IST (14), weekly on Sunday (8).
# Mirror: botuser gets all tiers, oracle gets daily+weekly. Alerts to Telegram on failure.
set -euo pipefail
ROOT=/var/backups/easecab
DB=easecab
STAMP=$(TZ=Asia/Kolkata date +%Y%m%d-%H%M)
HOUR_IST=$(TZ=Asia/Kolkata date +%H)
DOW_IST=$(TZ=Asia/Kolkata date +%u)       # 7 = Sunday
ENV=/opt/easecab/packages/api/.env
alert() {
  local tok chat
  tok=$(grep -m1 '^TELEGRAM_ALERT_BOT_TOKEN=' "$ENV" | cut -d= -f2-)
  chat=$(grep -m1 '^TELEGRAM_ALERT_CHAT_ID=' "$ENV" | cut -d= -f2-)
  [ -n "$tok" ] && curl -fsS -m 15 "https://api.telegram.org/bot$tok/sendMessage" \
    --data-urlencode chat_id="$chat" --data-urlencode text="EaseCab DB backup: $1" >/dev/null || true
}
trap 'alert "FAILED at line $LINENO on $(hostname)"' ERR

umask 077
mkdir -p "$ROOT"/{hourly,daily,weekly}
OUT="$ROOT/hourly/easecab-$STAMP.dump"
sudo -u postgres pg_dump -Fc -d "$DB" > "$OUT.part"   # root writes the file; postgres can't write here
pg_restore --list "$OUT.part" >/dev/null               # unreadable dump = fail, keep old ones
mv "$OUT.part" "$OUT"
if [ "$HOUR_IST" = "04" ]; then
  cp "$OUT" "$ROOT/daily/"
  [ "$DOW_IST" = "7" ] && cp "$OUT" "$ROOT/weekly/"
fi

# Retention: keep newest N per tier (never by age, so a stalled job can't age out the last good copies).
prune() { { ls -1t "$ROOT/$1"/*.dump 2>/dev/null || true; } | tail -n +$(( $2 + 1 )) | xargs -r rm -f; }
prune hourly 48; prune daily 14; prune weekly 8

# Guard: never mirror (with --delete) a suspiciously empty local set.
[ "$(ls -1 "$ROOT"/hourly/*.dump | wc -l)" -ge 1 ] || { alert "no local dumps, mirror skipped"; exit 1; }
SSH="ssh -i /root/.ssh/easecab_backup -o BatchMode=yes"
rsync -a --delete -e "$SSH" "$ROOT/" backup-botuser:
rsync -a --delete -e "$SSH" --include='/daily/***' --include='/weekly/***' --exclude='*' "$ROOT/" backup-oracle:
