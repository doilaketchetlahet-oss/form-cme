// Re-runnable HSCC Multi-Event Conference Portal migration.
// Applies additive columns on public.events plus event_speakers, event_session_groups,
// and event_sessions with FK/composite indexes, strict RLS, and zero anon exposure.
// Does not rewrite existing registrations or send mail.
// Uses SUPABASE_DB_URL; optionally HSCC_PORTAL_DB_POOLER_HOST / EVENT_LANDING_DB_POOLER_HOST /
// CHECKIN_DB_POOLER_HOST for an IPv4 Supabase session pooler host.
const { readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
require("@next/env").loadEnvConfig(path.resolve(__dirname, ".."), false, { info() {}, error() {} });

const mod = { exports: {} };
new Function(
  "require",
  "module",
  "exports",
  ts.transpileModule(
    readFileSync(path.join(__dirname, "../src/lib/server/db.ts"), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText,
)(require, mod, mod.exports);

(async () => {
  const sql = readFileSync(path.join(__dirname, "../supabase/hscc-portal.sql"), "utf8");
  if (process.argv.includes("--dry-run")) {
    console.log(`Dry-run OK: loaded supabase/hscc-portal.sql (${sql.length} bytes).`);
    return;
  }

  let db = mod.exports.createDbClient();
  const poolerHost = process.env.HSCC_PORTAL_DB_POOLER_HOST
    || process.env.EVENT_LANDING_DB_POOLER_HOST
    || process.env.CHECKIN_DB_POOLER_HOST
    || process.env.PRIZE_DB_POOLER_HOST;
  if (poolerHost && process.env.SUPABASE_DB_URL) {
    const url = new URL(process.env.SUPABASE_DB_URL);
    const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
    db = new (require("pg").Client)({
      host: poolerHost,
      port: 5432,
      database: "postgres",
      user: `postgres.${ref}`,
      password: decodeURIComponent(url.password),
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
  }
  if (!db) throw new Error("SUPABASE_DB_URL is not configured.");

  try {
    await db.connect();
    await db.query("begin");
    await db.query(sql);
    await db.query("commit");

    const { rows: colRows } = await db.query(`
      select count(*)::int as cols
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'events'
        and column_name in ('portal_mode', 'hscc_config', 'hscc_published_config')
    `);
    if (colRows[0]?.cols !== 3) {
      throw new Error("Missing expected HSCC portal columns on public.events after migration.");
    }

    const { rows: tableRows } = await db.query(`
      select
        c.relname as table_name,
        c.relrowsecurity as rls_enabled,
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', c.oid, 'select')
          else false
        end as anon_select,
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', c.oid, 'insert')
          else false
        end as anon_insert
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('event_speakers', 'event_session_groups', 'event_sessions')
      order by c.relname
    `);
    if (tableRows.length !== 3) {
      throw new Error("Missing expected HSCC portal tables after migration.");
    }
    for (const row of tableRows) {
      if (!row.rls_enabled || row.anon_select || row.anon_insert) {
        throw new Error(`Unexpected permissions on public.${row.table_name} after migration.`);
      }
    }

    console.log("HSCC portal migration applied; 3 event tables created with RLS enabled and anon access revoked.");
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
})().catch((error) => {
  console.error(
    "HSCC portal migration failed:",
    error.code || (error.message?.startsWith("SUPABASE_") ? error.message : error.message || "database_error"),
  );
  process.exitCode = 1;
});
