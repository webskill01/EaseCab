#!/usr/bin/env bash
# EaseCab hourly DB backup: dump -> tiered local retention -> mirror off-box.
# Tiers: hourly (48), daily at 04:xx IST (14), weekly on Sunday (8).
# Mirror (age-encrypted): botuser gets all tiers, oracle + R2 get daily+weekly. Alerts to Telegram on failure.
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
  if [ "$DOW_IST" = "7" ]; then cp "$OUT" "$ROOT/weekly/"; fi
fi

# Retention: keep newest N per tier (never by age, so a stalled job can't age out the last good copies).
prune() { { ls -1t "$ROOT/$1"/*.dump 2>/dev/null || true; } | tail -n +$(( $2 + 1 )) | xargs -r rm -f; }
prune hourly 48; prune daily 14; prune weekly 8

# Encrypt for off-box copies: root keeps plain dumps (it holds the live DB anyway); botuser,
# oracle and R2 only ever see .age files. Root has only the PUBLIC key; the private key lives
# off-server (laptop + password manager) — see docs/BACKUPS.md.
ENC=/var/backups/easecab-enc
REC=/root/.easecab-backup-age.pub
for t in hourly daily weekly; do
  mkdir -p "$ENC/$t"
  for f in "$ROOT/$t"/*.dump; do
    [ -e "$f" ] || continue
    e="$ENC/$t/$(basename "$f").age"
    if [ ! -e "$e" ]; then age -R "$REC" -o "$e.part" "$f"; mv "$e.part" "$e"; fi
  done
  for e in "$ENC/$t"/*.age; do
    [ -e "$e" ] || continue
    [ -e "$ROOT/$t/$(basename "$e" .age)" ] || rm -f "$e"
  done
done

# Guard: never mirror (with --delete) a suspiciously empty set.
[ "$(ls -1 "$ENC"/hourly/*.age 2>/dev/null | wc -l)" -ge 1 ] || { alert "no encrypted dumps, mirror skipped"; exit 1; }
SSH="ssh -i /root/.ssh/easecab_backup -o BatchMode=yes"
rsync -a --delete -e "$SSH" "$ENC/" backup-botuser:
rsync -a --delete -e "$SSH" --include='/daily/***' --include='/weekly/***' --exclude='*' "$ENC/" backup-oracle:

# Third provider: R2 (daily + weekly only, ~90 MB max). Inactive until /root/.easecab-r2.env exists.
if [ -f /root/.easecab-r2.env ]; then
  set -a; . /root/.easecab-r2.env; set +a
  rclone sync "$ENC" r2:"$R2_BACKUP_BUCKET" --include '/daily/**' --include '/weekly/**' --s3-no-check-bucket -q
fi
