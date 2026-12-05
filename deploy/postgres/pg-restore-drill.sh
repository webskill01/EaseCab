#!/usr/bin/env bash
# Monthly proof that backups restore. Scratch DB only — never touches 'easecab'.
# The dump is a full-DB dump, so it already carries the 'extensions' schema + pg_trgm.
set -euo pipefail
newest=$(ls -1t /var/backups/easecab/hourly/*.dump | head -1)
sudo -u postgres dropdb --if-exists easecab_drill
sudo -u postgres createdb -T template0 -E UTF8 -l en_US.UTF-8 easecab_drill
sudo -u postgres pg_restore --no-owner --exit-on-error -d easecab_drill < "$newest"
sudo -u postgres psql -d easecab_drill -Atc "select 'users', count(*) from public.users union all select 'payments', count(*) from public.payments union all select 'migrations', count(*) from public._prisma_migrations"
sudo -u postgres dropdb easecab_drill
echo "DRILL OK: $newest"
