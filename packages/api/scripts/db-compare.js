// Compare two Postgres DBs table-by-table: row count + md5 of all rows.
// Usage: node scripts/db-compare.js "<SOURCE_URL>" "<TARGET_URL>"   (exit 1 on any mismatch)
// ponytail: whole-table md5 in one query per table; fine at 38 MB, switch to sampling past ~1 GB.
const { PrismaClient } = require('@prisma/client');

const [src, dst] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: db-compare.js <SOURCE_URL> <TARGET_URL>'); process.exit(2); }

const TABLES_SQL = `select tablename from pg_tables where schemaname='public' order by 1`;
const digest = (t) => `select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text collate "C"), '')) h from "public"."${t}" x`;

async function snapshot(url) {
  // connection_limit=1: the SETs below must apply to every query
  const one = url + (url.includes('?') ? '&' : '?') + 'connection_limit=1';
  const db = new PrismaClient({ datasources: { db: { url: one } } });
  try {
    await db.$executeRawUnsafe(`set timezone = 'UTC'`);
    await db.$executeRawUnsafe('set extra_float_digits = 3'); // Supabase pooler defaults to 0 (rounded floats)
    const tables = (await db.$queryRawUnsafe(TABLES_SQL)).map((r) => r.tablename);
    const out = {};
    for (const t of tables) out[t] = (await db.$queryRawUnsafe(digest(t)))[0];
    return out;
  } finally {
    await db.$disconnect();
  }
}

(async () => {
  const [a, b] = await Promise.all([snapshot(src), snapshot(dst)]);
  let bad = 0;
  for (const t of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const ok = a[t] && b[t] && a[t].n === b[t].n && a[t].h === b[t].h;
    if (!ok) bad += 1;
    console.log(`${ok ? 'OK  ' : 'DIFF'} ${t.padEnd(28)} ${a[t]?.n ?? '-'} -> ${b[t]?.n ?? '-'}`);
  }
  console.log(bad ? `\n${bad} table(s) differ` : '\nALL TABLES MATCH');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(2); });
