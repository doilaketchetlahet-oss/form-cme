// Re-runnable whole-site security hardening migration.
// Tightens storage delete RLS, revokes legacy SECURITY DEFINER check-in RPCs from anon/authenticated,
// removes public DELETE on survey_responses, and guards payment/check-in columns via trigger.
// Uses SUPABASE_DB_URL; optionally SECURITY_DB_POOLER_HOST / EVENT_LANDING_DB_POOLER_HOST /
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
  let db = mod.exports.createDbClient();
  const poolerHost = process.env.SECURITY_DB_POOLER_HOST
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

  const sql = readFileSync(path.join(__dirname, "../supabase/security-hardening.sql"), "utf8");
  if (process.argv.includes("--dry-run")) {
    console.log(`Dry-run OK: loaded supabase/security-hardening.sql (${sql.length} bytes).`);
    return;
  }

  try {
    await db.connect();
    await db.query("begin");
    await db.query(sql);
    await db.query("commit");

    const triggerCheck = await db.query(
      "select count(*)::int as cnt from pg_trigger where tgname = 'trg_guard_survey_response_sensitive_columns' and not tgisinternal",
    );
    if (!triggerCheck.rows[0]?.cnt) {
      throw new Error("Missing guard trigger after migration.");
    }

    const rpcCheck = await db.query(
      "select case when to_regprocedure('public.checkin_session(uuid,text)') is null then false else has_function_privilege('anon','public.checkin_session(uuid,text)','execute') or has_function_privilege('authenticated','public.checkin_session(uuid,text)','execute') end as legacy_exposed",
    );
    if (rpcCheck.rows[0]?.legacy_exposed) {
      throw new Error("Legacy checkin_session RPC is still callable by non-service roles.");
    }

    console.log("Security hardening migration applied and verified.");
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
})().catch((error) => {
  console.error(
    "Security hardening migration failed:",
    error.code || (error.message?.startsWith("SUPABASE_") ? error.message : error.message || "database_error"),
  );
  process.exitCode = 1;
});
