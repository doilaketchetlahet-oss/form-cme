// Re-runnable Event Landing Page migration.
// Applies additive columns, constraints, indexes, strict zero-anon RLS on events,
// and the event-landing-assets bucket. Does not rewrite registrations or send mail.
// Uses SUPABASE_DB_URL; optionally EVENT_LANDING_DB_POOLER_HOST or CHECKIN_DB_POOLER_HOST
// for an IPv4 Supabase session pooler host.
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
  let db = mod.exports.createDbClient();
  const poolerHost = process.env.EVENT_LANDING_DB_POOLER_HOST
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

  const sql = readFileSync(path.join(__dirname, "../supabase/event-landing.sql"), "utf8");
  if (process.argv.includes("--dry-run")) {
    console.log(`Dry-run OK: loaded supabase/event-landing.sql (${sql.length} bytes).`);
    return;
  }

  try {
    await db.connect();
    await db.query("begin");
    await db.query(sql);
    await db.query("commit");

    const { rows } = await db.query(`
      select
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', 'public.events', 'select')
          else false
        end as anon_select,
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', 'public.events', 'insert')
          else false
        end as anon_insert,
        relrowsecurity as rls_enabled
      from pg_class
      where oid = 'public.events'::regclass
    `);
    const check = rows[0];
    if (!check?.rls_enabled || check?.anon_select || check?.anon_insert) {
      throw new Error("Unexpected events table permissions after migration.");
    }

    const colCheck = await db.query(`
      select count(*)::int as cols
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'events'
        and column_name in (
          'slug', 'custom_domain', 'landing_enabled', 'landing_status',
          'landing_config', 'landing_published_config', 'primary_survey_id'
        )
    `);
    if (colCheck.rows[0]?.cols !== 7) {
      throw new Error("Missing expected event landing columns after migration.");
    }

    console.log("Event landing migration applied; events RLS enabled and anon access revoked.");
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
})().catch((error) => {
  console.error(
    "Event landing migration failed:",
    error.code || (error.message?.startsWith("SUPABASE_") ? error.message : error.message || "database_error"),
  );
  process.exitCode = 1;
});
