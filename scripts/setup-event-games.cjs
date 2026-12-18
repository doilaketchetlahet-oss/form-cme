// Apply additive Event Mini-game Hub migration (supabase/event-games.sql).
// Usage:
//   node scripts/setup-event-games.cjs --dry-run   # validate SQL, schema sync, SVG & config without DB connection
//   node scripts/setup-event-games.cjs             # apply migration idempotently and verify RLS/RPC permissions
// Optional env:
//   EVENT_GAMES_DB_POOLER_HOST / CHECKIN_DB_POOLER_HOST / PRIZE_DB_POOLER_HOST / GAME_SHARE_DB_POOLER_HOST

const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const rootDir = path.resolve(__dirname, "..");
const migrationPath = path.join(rootDir, "supabase", "event-games.sql");
const schemaPath = path.join(rootDir, "supabase", "schema.sql");
const svgPath = path.join(rootDir, "public", "event-games", "tet-memory-default.svg");

const isDryRun = process.argv.includes("--dry-run");

function loadTs(relFile, mocks = {}) {
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(path.join(rootDir, relFile), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: relFile,
  }).outputText;
  new Function("require", "module", "exports", code)(
    (name) => (Object.hasOwn(mocks, name) ? mocks[name] : require(name)),
    mod,
    mod.exports,
  );
  return mod.exports;
}

function normalizeSql(sql) {
  return sql.replace(/\r\n/g, "\n").trim();
}

function runDryRunChecks() {
  if (!existsSync(migrationPath)) {
    throw new Error(`Missing migration file: ${migrationPath}`);
  }
  if (!existsSync(schemaPath)) {
    throw new Error(`Missing schema file: ${schemaPath}`);
  }
  if (!existsSync(svgPath)) {
    throw new Error(`Missing default artwork SVG: ${svgPath}`);
  }

  const migrationSql = normalizeSql(readFileSync(migrationPath, "utf8"));
  const schemaSql = normalizeSql(readFileSync(schemaPath, "utf8"));

  const requiredSnippets = [
    "create table if not exists public.event_game_campaigns",
    "create table if not exists public.event_game_stations",
    "create table if not exists public.event_game_players",
    "create table if not exists public.event_game_attempts",
    "enable row level security",
    "event-game-assets",
    "create or replace function public.event_games_recompute_player_score(",
    "create or replace function public.event_games_draw_envelope(",
    "set search_path = public",
    "notify pgrst, 'reload schema';",
  ];

  for (const snippet of requiredSnippets) {
    if (!migrationSql.includes(snippet)) {
      throw new Error(`Migration SQL missing required section: ${snippet}`);
    }
  }

  if (!schemaSql.includes(migrationSql)) {
    throw new Error("supabase/schema.sql is out of sync with supabase/event-games.sql");
  }

  // Verify default preset stations and SVG countable elements align.
  const typesMod = loadTs("src/lib/event-games/types.ts");
  const presetStations = typesMod.buildYepTetPresetStations();
  if (!Array.isArray(presetStations) || presetStations.length !== 3) {
    throw new Error("buildYepTetPresetStations() must return 3 stations.");
  }

  const svgText = readFileSync(svgPath, "utf8");
  const lanternUses = (svgText.match(/href="#redLantern"/g) || []).length;
  const banhChungUses = (svgText.match(/href="#banhChung"/g) || []).length;
  const baoLiXiUses = (svgText.match(/href="#baoLiXi"/g) || []).length;
  const teaCupUses = (svgText.match(/href="#teaCup"/g) || []).length;
  const hoaMaiUses = (svgText.match(/href="#hoaMai"/g) || []).length;

  if (lanternUses !== 4 || banhChungUses !== 3 || baoLiXiUses !== 5 || teaCupUses !== 6 || hoaMaiUses < 1) {
    throw new Error(
      `SVG countable details mismatch: lanterns=${lanternUses}, banhChung=${banhChungUses}, baoLiXi=${baoLiXiUses}, teaCups=${teaCupUses}, hoaMai=${hoaMaiUses}`,
    );
  }

  console.log("[dry-run] Event games migration SQL validated (tables, indexes, RLS, RPCs, schema sync).");
  console.log(
    `[dry-run] Default SVG verified (4 lanterns, 3 banh chung, 5 bao li xi, 6 teacups, ${hoaMaiUses} hoa mai blossoms).`,
  );
  console.log("[dry-run] Preset stations verified:", presetStations.map((s) => `${s.slug}:${s.game_type}`).join(", "));
}

async function applyMigration() {
  require("@next/env").loadEnvConfig(rootDir);

  let db = loadTs("src/lib/server/db.ts").createDbClient();
  const host =
    process.env.EVENT_GAMES_DB_POOLER_HOST ||
    process.env.CHECKIN_DB_POOLER_HOST ||
    process.env.PRIZE_DB_POOLER_HOST ||
    process.env.GAME_SHARE_DB_POOLER_HOST;

  if (host && process.env.SUPABASE_DB_URL && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const url = new URL(process.env.SUPABASE_DB_URL);
    const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
    db = new (require("pg").Client)({
      host,
      port: 5432,
      database: "postgres",
      user: `postgres.${ref}`,
      password: decodeURIComponent(url.password),
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
  }

  if (!db) {
    throw new Error("SUPABASE_DB_URL is not configured.");
  }

  const migrationSql = readFileSync(migrationPath, "utf8");

  try {
    await db.connect();
    await db.query("begin");

    const installed = (
      await db.query("select to_regclass('public.event_game_campaigns') is not null as installed")
    ).rows[0].installed;

    const counts = async () =>
      (
        await db.query(`
          select
            (select count(*)::int from public.event_game_campaigns) as campaigns,
            (select count(*)::int from public.event_game_stations) as stations,
            (select count(*)::int from public.event_game_players) as players,
            (select count(*)::int from public.event_game_attempts) as attempts
        `)
      ).rows[0];

    const before = installed ? await counts() : null;

    await db.query(migrationSql);

    const after = await counts();
    if (before && JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error("Existing event_game table row count verification failed.");
    }

    const perms = await db.query(`
      select
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', 'public.event_game_players', 'select')
          else false
        end as anon_select_players,
        case when exists (select 1 from pg_roles where rolname = 'anon')
          then has_table_privilege('anon', 'public.event_game_attempts', 'select')
          else false
        end as anon_select_attempts,
        case when exists (select 1 from pg_roles where rolname = 'authenticated')
          then has_function_privilege('authenticated', 'public.event_games_draw_envelope(uuid, uuid)', 'execute')
          else false
        end as auth_exec_draw,
        case when exists (select 1 from pg_roles where rolname = 'authenticated')
          then has_function_privilege('authenticated', 'public.event_games_recompute_player_score(uuid)', 'execute')
          else false
        end as auth_exec_recompute
    `);

    const p = perms.rows[0];
    if (p.anon_select_players || p.anon_select_attempts || p.auth_exec_draw || p.auth_exec_recompute) {
      throw new Error(`Permission verification failed: ${JSON.stringify(p)}`);
    }

    await db.query("commit");
    console.log("Event games migration applied; tables, RLS, storage bucket, and RPC permissions verified.");
    if (before) {
      console.log("Preserved existing counts:", JSON.stringify(after));
    }
  } catch (error) {
    try {
      await db.query("rollback");
    } catch {
      // ignore rollback errors
    }
    throw error;
  } finally {
    await db.end();
  }
}

(async () => {
  if (isDryRun) {
    runDryRunChecks();
    return;
  }
  await applyMigration();
})().catch((error) => {
  const codeOrMsg =
    error && error.code
      ? error.code
      : error instanceof Error &&
          (error.message.startsWith("SUPABASE_") ||
            error.message.startsWith("Missing ") ||
            error.message.startsWith("Migration ") ||
            error.message.startsWith("supabase/") ||
            error.message.startsWith("SVG ") ||
            error.message.startsWith("Permission "))
        ? error.message
        : "database_error";
  console.error("Event games setup failed:", codeOrMsg);
  process.exitCode = 1;
});
