#!/usr/bin/env bash
# Run from the LAPTOP, once. Activates the R2 copy of encrypted daily/weekly backups.
# First create ~/.easecab/r2-backup.env with your bucket-scoped R2 token (values never printed):
#   R2_ACCOUNT_ID=...
#   R2_ACCESS_KEY_ID=...
#   R2_SECRET_ACCESS_KEY=...
set -euo pipefail
cd "$(dirname "$0")"
SRC="$HOME/.easecab/r2-backup.env"
[ -f "$SRC" ] || { echo "ABORT: create $SRC first (see header)"; exit 1; }
set -a; . <(tr -d '\r' < "$SRC"); set +a   # strip Windows CRLF from Notepad
for v in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do [ -n "${!v:-}" ] || { echo "ABORT: $v empty"; exit 1; }; done

printf '%s\n' \
  "R2_BACKUP_BUCKET=easecab-db-backups" \
  "RCLONE_CONFIG_R2_TYPE=s3" \
  "RCLONE_CONFIG_R2_PROVIDER=Cloudflare" \
  "RCLONE_CONFIG_R2_ACCESS_KEY_ID=$R2_ACCESS_KEY_ID" \
  "RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$R2_SECRET_ACCESS_KEY" \
  "RCLONE_CONFIG_R2_ENDPOINT=https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" \
  | ssh root 'umask 077; cat > /root/.easecab-r2.env.new && chmod 600 /root/.easecab-r2.env.new'

echo "== test: write + list + delete one probe file (activates only if this passes)"
ssh root 'set -e; set -a; . /root/.easecab-r2.env.new; set +a
  echo probe > /tmp/r2-probe.txt
  rclone copyto /tmp/r2-probe.txt r2:easecab-db-backups/probe.txt --s3-no-check-bucket -q
  rclone lsf r2:easecab-db-backups/ | grep -q probe.txt
  rclone deletefile r2:easecab-db-backups/probe.txt; rm -f /tmp/r2-probe.txt
  mv /root/.easecab-r2.env.new /root/.easecab-r2.env && echo "R2 OK — activated"'

echo "== first upload (daily/weekly only; none exist until 04:00 IST)"
ssh root '/usr/local/bin/easecab-pg-backup && set -a && . /root/.easecab-r2.env && set +a && rclone lsf -R r2:easecab-db-backups/'
echo "== DONE — you can delete $SRC now (root has its own copy)"
