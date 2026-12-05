#!/usr/bin/env bash
# Run from the LAPTOP, once. age keypair for off-box backups:
#   public key  -> root:/root/.easecab-backup-age.pub (encrypt only)
#   private key -> laptop ~/.easecab/easecab-backup-age.key + your password manager (decrypt)
# The private key is generated in root's RAM (/dev/shm), copied here, verified, then shredded on root.
set -euo pipefail
cd "$(dirname "$0")"
KEYDIR="$HOME/.easecab"; KEY="$KEYDIR/easecab-backup-age.key"
[ -e "$KEY" ] && { echo "ABORT: $KEY already exists"; exit 1; }
mkdir -p "$KEYDIR"; chmod 700 "$KEYDIR"

echo "== root: install age + rclone, make keypair in RAM"
ssh root 'set -e
  export DEBIAN_FRONTEND=noninteractive
  command -v age >/dev/null && command -v rclone >/dev/null || apt-get install -y -q age rclone >/dev/null
  [ -e /root/.easecab-backup-age.pub ] && { echo "ABORT: public key already on root"; exit 1; }
  umask 077; age-keygen -o /dev/shm/eb.key 2>/dev/null
  age-keygen -y /dev/shm/eb.key > /root/.easecab-backup-age.pub
  f=$(ls -1t /var/backups/easecab/hourly/*.dump | head -1)
  age -R /root/.easecab-backup-age.pub "$f" | age -d -i /dev/shm/eb.key | cmp - "$f" && echo "round-trip OK on $(basename "$f")"'

echo "== copy private key to laptop (not printed)"
ssh root 'cat /dev/shm/eb.key' > "$KEY"; chmod 600 "$KEY"
remote=$(ssh root 'sha256sum /dev/shm/eb.key | cut -c1-64')
local=$(sha256sum "$KEY" | cut -c1-64)
[ "$remote" = "$local" ] || { echo "ABORT: key copy mismatch — private key left in root /dev/shm/eb.key"; exit 1; }
echo "key saved: $KEY (checksum matches)"

echo "== shred private key on root"
ssh root 'shred -u /dev/shm/eb.key && echo "root has public key only: $(cat /root/.easecab-backup-age.pub)"'

echo "== install new backup script + run once"
ssh root "cat > /usr/local/bin/easecab-pg-backup && sed -i 's/\r\$//' /usr/local/bin/easecab-pg-backup && chmod 750 /usr/local/bin/easecab-pg-backup && /usr/local/bin/easecab-pg-backup && ls -l /var/backups/easecab-enc/hourly" < pg-backup.sh
echo "== botuser now holds:"; ssh botuser 'find ~/easecab-backups -type f | sort | tail -4'
echo "== oracle now holds:";  ssh oracle  'find ~/easecab-backups -type f | sort'
echo "== DONE — now put $KEY in your password manager"
