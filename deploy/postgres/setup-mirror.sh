#!/usr/bin/env bash
# Run from the LAPTOP (repo root). One-time: install backup/health/drill scripts on root,
# give root a backup key, and let botuser + oracle accept it for rsync into one folder only (rrsync, no shell).
# Safe to re-run: every step checks before adding.
set -euo pipefail
cd "$(dirname "$0")"

echo "== root: install scripts"
for s in pg-backup pg-health pg-restore-drill; do
  ssh root "cat > /usr/local/bin/easecab-$s && sed -i 's/\r\$//' /usr/local/bin/easecab-$s && chmod 750 /usr/local/bin/easecab-$s" < "$s.sh"
done

echo "== root: backup key + ssh config"
PUB=$(ssh root 'set -e
  [ -f /root/.ssh/easecab_backup ] || ssh-keygen -q -t ed25519 -N "" -C easecab-backup -f /root/.ssh/easecab_backup
  grep -q "^Host backup-botuser" /root/.ssh/config 2>/dev/null || printf "Host backup-botuser\n  HostName 217.217.249.93\n  User botuser\n  IdentityFile /root/.ssh/easecab_backup\n  IdentitiesOnly yes\n" >> /root/.ssh/config
  grep -q "^Host backup-oracle" /root/.ssh/config 2>/dev/null || printf "Host backup-oracle\n  HostName 161.118.166.229\n  User ubuntu\n  IdentityFile /root/.ssh/easecab_backup\n  IdentitiesOnly yes\n" >> /root/.ssh/config
  chmod 600 /root/.ssh/config
  for h in 217.217.249.93 161.118.166.229; do ssh-keygen -F $h >/dev/null || ssh-keyscan -t ed25519 $h 2>/dev/null >> /root/.ssh/known_hosts; done
  cat /root/.ssh/easecab_backup.pub')

for box in botuser oracle; do
  echo "== $box: restricted key"
  ssh "$box" "set -e
    RR=\$(command -v rrsync || ls /usr/share/doc/rsync/scripts/rrsync 2>/dev/null || true)
    [ -n \"\$RR\" ] || { echo 'rrsync missing on $box'; exit 1; }
    mkdir -p ~/easecab-backups ~/.ssh && chmod 700 ~/easecab-backups
    grep -q easecab-backup ~/.ssh/authorized_keys 2>/dev/null || echo \"command=\\\"\$RR \$HOME/easecab-backups\\\",restrict $PUB\" >> ~/.ssh/authorized_keys
    echo \"ok: \$RR -> \$HOME/easecab-backups\""
done

echo "== root: first backup run (dumps the still-empty easecab DB) + mirror"
ssh root '/usr/local/bin/easecab-pg-backup && ls -l /var/backups/easecab/hourly'
ssh botuser 'ls -lR ~/easecab-backups | head'
ssh oracle  'ls -la ~/easecab-backups'
echo "== DONE"
