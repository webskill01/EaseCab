#!/usr/bin/env bash
# Run from the LAPTOP. One-time: streaming standby of root's Postgres on botuser.
# root: replicator role + slot + ufw allow from botuser. botuser (via botuser-root): PG17, base backup, start.
set -euo pipefail
cd "$(dirname "$0")"
BOTUSER_IP=217.217.249.93

echo "== root: replicator role, slot, firewall"
ssh root "set -e
  [ -f /root/.easecab-repl-pass ] || { umask 077; openssl rand -base64 48 | tr -d '/+=\n' | head -c 32 > /root/.easecab-repl-pass; }
  sudo -u postgres psql -Atc \"select 1 from pg_roles where rolname='replicator'\" | grep -q 1 || \
    echo \"CREATE ROLE replicator REPLICATION LOGIN PASSWORD :'pw';\" | sudo -u postgres psql -q -v ON_ERROR_STOP=1 -v pw=\"\$(cat /root/.easecab-repl-pass)\"
  sudo -u postgres psql -Atc \"select 1 from pg_replication_slots where slot_name='botuser_standby'\" | grep -q 1 || \
    sudo -u postgres psql -Atc \"select pg_create_physical_replication_slot('botuser_standby')\" >/dev/null
  ufw status | grep -q '5432.*$BOTUSER_IP' || ufw allow from $BOTUSER_IP to any port 5432 proto tcp comment 'pg replication botuser'
  ufw status | grep 5432"

echo "== botuser: install PG17"
ssh botuser-root "set -e; . /etc/os-release; echo \"\$PRETTY_NAME\"
  if command -v pg_lsclusters >/dev/null; then
    pg_lsclusters
    pg_lsclusters -h | awk '\$1!=17 || \$2!=\"main\"' | grep -q . && { echo 'ABORT: other Postgres cluster on botuser — check manually'; exit 1; }
  fi
  export DEBIAN_FRONTEND=noninteractive
  dpkg -s postgresql-17 >/dev/null 2>&1 || { apt-get install -y -q postgresql-common >/dev/null && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null && apt-get install -y -q postgresql-17 >/dev/null; }
  pg_lsclusters"

echo "== botuser: config (localhost only)"
sed "s/^listen_addresses = .*/listen_addresses = 'localhost'/" postgresql.easecab.conf | \
  ssh botuser-root "cat > /etc/postgresql/17/main/conf.d/easecab.conf && sed -i 's/\r\$//' /etc/postgresql/17/main/conf.d/easecab.conf"

echo "== botuser: replication password -> postgres .pgpass (never printed)"
ssh root "cat /root/.easecab-repl-pass" | ssh botuser-root "umask 077; P=\$(cat); echo \"94.136.190.82:5432:replication:replicator:\$P\" > /var/lib/postgresql/.pgpass; chown postgres:postgres /var/lib/postgresql/.pgpass; chmod 600 /var/lib/postgresql/.pgpass"

echo "== botuser: wipe EMPTY cluster + base backup"
ssh botuser-root "set -e
  D=/var/lib/postgresql/17/main
  if [ -f \$D/standby.signal ]; then echo 'already a standby, skipping base backup'; else
    n=\$(sudo -u postgres psql -Atc \"select count(*) from pg_database where datname not in ('postgres','template0','template1')\")
    [ \"\$n\" = 0 ] || { echo \"ABORT: botuser PG17 has \$n user database(s) — not wiping\"; exit 1; }
    systemctl stop postgresql@17-main
    rm -rf \$D/*
    sudo -u postgres pg_basebackup -d 'host=94.136.190.82 user=replicator sslmode=require' -D \$D -S botuser_standby -R -X stream --checkpoint=fast
  fi
  systemctl start postgresql@17-main
  sleep 3
  echo \"in recovery: \$(sudo -u postgres psql -Atc 'select pg_is_in_recovery()')\"
  echo \"standby sees users: \$(sudo -u postgres psql -d easecab -Atc 'select count(*) from public.users')\""

echo "== root: replication status"
ssh root "sudo -u postgres psql -Atc \"select client_addr, state, sync_state, ssl from pg_stat_replication r join pg_stat_ssl s using (pid)\""
echo "== DONE"
