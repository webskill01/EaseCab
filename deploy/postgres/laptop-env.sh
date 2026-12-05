#!/usr/bin/env bash
# Run from the LAPTOP. Points local packages/{api,bot}/.env at prod Postgres via an SSH tunnel
# (laptop 127.0.0.1:5433 -> root 127.0.0.1:5432). Backs up each .env first. Password never printed.
# Before running any DB script locally:   ssh -N -L 5433:127.0.0.1:5432 root
set -euo pipefail
cd "$(dirname "$0")/../.."
ssh root cat /root/.easecab-db-pass | node -e '
const fs = require("fs");
const pw = fs.readFileSync(0, "utf8").trim();
if (!/^[A-Za-z0-9]{32}$/.test(pw)) { console.error("unexpected password format"); process.exit(1); }
const url = `"postgresql://easecab_app:${pw}@127.0.0.1:5433/easecab"`;
const stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, "");
for (const f of ["packages/api/.env", "packages/bot/.env"]) {
  const s = fs.readFileSync(f, "utf8");
  fs.copyFileSync(f, `${f}.bak-supabase-${stamp}`);
  let n = 0;
  const out = s.replace(/^(DATABASE_URL|DIRECT_URL)=.*$/gm, (_, k) => { n += 1; return `${k}=${url}`; });
  fs.writeFileSync(f, out);
  console.log(`${f}: ${n} url line(s) -> tunnel 127.0.0.1:5433 (backup .bak-supabase-${stamp})`);
}'
