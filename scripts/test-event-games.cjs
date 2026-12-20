// node --test scripts/test-event-games.cjs
// Offline regression suite for the "Mini-game sự kiện" Event Games Hub:
// 1. Pure lib: normalizeEmployeeCode, computeQuestionPoints (fixed/speed),
//    recomputeScoreFromAttempts (points / multiplier all_points / previous_games),
//    sanitizeStationForPublic, pickWeightedReward stock caps, YEP Tết preset shape.
// 2. Real SQL (optional, PGlite via CHECKIN_TEST_DEPS): supabase/event-games.sql is
//    idempotent, strict RLS, zero anon access, SECURITY DEFINER + search_path=public,
//    service_role-only RPCs, FK index coverage, atomic no-redraw envelope draw with
//    stock caps / NO_REWARD_AVAILABLE, and SQL ↔ TS score recompute parity.
// 3. API routes with an in-memory Supabase mock and a fake clock (zero real writes):
//    correctIndex never leaks, anti-F5 quiz/memory referee (observe_ends_at fixed),
//    stale/timeout answers, fixed vs speed scoring, lucky draw idempotency,
//    multiplier recalculation, whitelist/open/hybrid joins + Excel reconciliation,
//    admin reconcile / reset_attempt / auth, leaderboard ordering without PII leaks.
// 4. scripts/setup-event-games.cjs --dry-run succeeds.

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");
const { spawnSync } = require("node:child_process");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
// Tests only register when run directly; scripts/test-event-games-ui.cjs reuses the harness.
const maybeTest = require.main === module ? test : () => {};
const extraRequire = process.env.CHECKIN_TEST_DEPS
  ? createRequire(path.join(process.env.CHECKIN_TEST_DEPS, "package.json"))
  : null;

/* -------------------------------------------------------------------------- */
/* TS loader (same convention as test-dup-pay-vietqr.cjs)                     */
/* -------------------------------------------------------------------------- */

function createTsLoader(extraMocks = {}) {
  const cache = new Map();
  function resolveRel(fromFile, specifier) {
    let candidate;
    if (specifier.startsWith("@/")) candidate = path.join(ROOT, "src", specifier.slice(2));
    else if (specifier.startsWith("./") || specifier.startsWith("../")) candidate = path.resolve(path.dirname(fromFile), specifier);
    else return null;
    for (const filePath of [candidate, `${candidate}.ts`, `${candidate}.tsx`, path.join(candidate, "index.ts")]) {
      try {
        readFileSync(filePath, "utf8");
        return filePath;
      } catch {
        // continue
      }
    }
    return null;
  }
  function load(relOrAbsPath) {
    const absPath = path.isAbsolute(relOrAbsPath) ? relOrAbsPath : path.join(ROOT, relOrAbsPath);
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const mod = { exports: {} };
    cache.set(absPath, mod);
    const { outputText } = ts.transpileModule(readFileSync(absPath, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: absPath,
    });
    const localRequire = (specifier) => {
      if (Object.hasOwn(extraMocks, specifier)) return extraMocks[specifier];
      const resolved = resolveRel(absPath, specifier);
      if (resolved) {
        const relKey = path.relative(ROOT, resolved).replace(/\\/g, "/");
        if (Object.hasOwn(extraMocks, relKey)) return extraMocks[relKey];
        return load(resolved);
      }
      return require(specifier);
    };
    new Function("require", "module", "exports", "__filename", "__dirname", outputText)(localRequire, mod, mod.exports, absPath, path.dirname(absPath));
    return mod.exports;
  }
  return { load };
}

/* -------------------------------------------------------------------------- */
/* 1. Pure lib                                                                */
/* -------------------------------------------------------------------------- */

maybeTest("scoring.ts: employee code normalization, fixed vs speed points, recompute with points/multipliers", () => {
  const { load } = createTsLoader();
  const s = load("src/lib/event-games/scoring.ts");

  assert.equal(s.normalizeEmployeeCode("  mdt\u200b  001 \uFEFF"), "MDT 001");
  assert.equal(s.normalizeEmployeeCode("nv-0099"), "NV-0099");
  assert.equal(s.normalizeCampaignCode(" Yep tết 2027!! "), "YEP-TET-2027");
  assert.equal(s.normalizeStationSlug("Game 1 Đố vui"), "game-1-do-vui");

  const base = { pointsPerCorrect: 100, speedBonusMax: 50, timeLimitMs: 10_000 };
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "fixed", isCorrect: true, elapsedMs: 9_000 }), 100);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "fixed", isCorrect: false, elapsedMs: 0 }), 0);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "speed", isCorrect: true, elapsedMs: 0 }), 150);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "speed", isCorrect: true, elapsedMs: 5_000 }), 125);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "speed", isCorrect: true, elapsedMs: 2_400 }), 138);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "speed", isCorrect: true, elapsedMs: 99_000 }), 100);
  assert.equal(s.computeQuestionPoints({ ...base, scoringMode: "speed", isCorrect: false, elapsedMs: 0 }), 0);

  const stations = [
    { id: "g1", sort_order: 1 },
    { id: "g2", sort_order: 2 },
    { id: "g3", sort_order: 3 },
  ];
  const g1 = { station_id: "g1", status: "completed", raw_points: 1000, total_elapsed_ms: 30_000 };
  const g3 = { station_id: "g3", status: "completed", raw_points: 400, total_elapsed_ms: 20_000 };

  // +500 points reward
  let r = s.recomputeScoreFromAttempts([g1, { station_id: "g2", status: "completed", raw_points: 500 }, g3], stations);
  assert.deepEqual(r, { basePoints: 1900, multiplier: 1, totalScore: 1900, totalElapsedMs: 50_000, gamesCompleted: 3 });

  // x2 all_points multiplies every game, including games played AFTER the draw
  r = s.recomputeScoreFromAttempts(
    [g1, { station_id: "g2", status: "completed", raw_points: 0, multiplier_value: 2, reward_result: { multiplierScope: "all_points" } }, g3],
    stations,
  );
  assert.equal(r.totalScore, 2800);
  assert.equal(r.multiplier, 2);
  assert.equal(r.basePoints, 1400);

  // x2 previous_games only multiplies points from lower sort_order games
  r = s.recomputeScoreFromAttempts(
    [g1, { station_id: "g2", status: "completed", raw_points: 0, multiplier_value: 2, reward_result: { multiplierScope: "previous_games" } }, g3],
    stations,
  );
  assert.equal(r.totalScore, 2400);

  // x1.5 rounding + observing attempts ignored + unknown station ignored
  r = s.recomputeScoreFromAttempts(
    [
      { station_id: "g1", status: "completed", raw_points: 333 },
      { station_id: "g2", status: "completed", raw_points: 0, multiplier_value: 1.5, reward_result: { multiplierScope: "all_points" } },
      { station_id: "g3", status: "observing", raw_points: 999, total_elapsed_ms: 5000 },
      { station_id: "zz", status: "completed", raw_points: 10_000 },
    ],
    stations,
  );
  assert.deepEqual(r, { basePoints: 333, multiplier: 1.5, totalScore: 500, totalElapsedMs: 0, gamesCompleted: 2 });
});

maybeTest("scoring.ts: sanitizeStationForPublic strips every correctIndex; pickWeightedReward honours weights & stock", () => {
  const { load } = createTsLoader();
  const s = load("src/lib/event-games/scoring.ts");
  const types = load("src/lib/event-games/types.ts");
  const preset = types.buildYepTetPresetStations();
  for (const draft of preset) {
    const station = { ...draft, id: randomUUID(), campaign_id: randomUUID(), created_at: "", updated_at: "" };
    const before = JSON.stringify(station);
    const safe = s.sanitizeStationForPublic(station);
    assert.equal(JSON.stringify(safe).includes("correctIndex"), false, `${draft.slug} leaks correctIndex`);
    assert.equal(JSON.stringify(station), before, "sanitize must not mutate input");
  }

  const rewards = [
    { id: "a", label: "A", type: "points", value: 100, weight: 1, maxStock: null },
    { id: "b", label: "B", type: "points", value: 500, weight: 3, maxStock: 2 },
    { id: "c", label: "C", type: "multiplier", value: 2, weight: 0, maxStock: null },
  ];
  assert.equal(s.pickWeightedReward(rewards, {}, () => 0).id, "a");
  assert.equal(s.pickWeightedReward(rewards, {}, () => 0.5).id, "b");
  assert.equal(s.pickWeightedReward(rewards, { b: 2 }, () => 0.99).id, "a", "sold-out reward must be skipped");
  assert.equal(s.pickWeightedReward(rewards.slice(1), { b: 2 }, () => 0.1), null, "weight 0 never drawn; all sold out → null");
});

maybeTest("types.ts: YEP Tết preset has 3 ready-to-play stations matching the brief", () => {
  const { load } = createTsLoader();
  const types = load("src/lib/event-games/types.ts");
  const [g1, g2, g3] = types.buildYepTetPresetStations();
  assert.deepEqual([g1.slug, g2.slug, g3.slug], ["game-1", "game-2", "game-3"]);
  assert.deepEqual([g1.game_type, g2.game_type, g3.game_type], ["quiz", "lucky_envelope", "memory_quiz"]);
  assert.ok(g1.sort_order < g2.sort_order && g2.sort_order < g3.sort_order);

  assert.equal(g1.config.questions.length, 15);
  assert.equal(g1.config.timePerQuestionSec, 10);
  assert.equal(g1.config.pointsPerCorrect, 100);
  assert.equal(g1.config.speedBonusMax, 50);
  assert.equal(g1.config.scoringMode, "fixed");

  assert.equal(g2.config.countdownSec, 10);
  assert.deepEqual(
    g2.config.rewards.map((r) => [r.label, r.type, r.value, r.weight, r.maxStock]),
    [
      ["+100 Point", "points", 100, 30, null],
      ["+200 Point", "points", 200, 25, null],
      ["+300 Point", "points", 300, 18, null],
      ["+500 Point", "points", 500, 12, 15],
      ["+1000 Point", "points", 1000, 5, 5],
      ["x1.5 Hệ số", "multiplier", 1.5, 7, 10],
      ["x2 Hệ số", "multiplier", 2, 3, 5],
    ],
  );

  assert.equal(g3.config.observeDurationSec, 60);
  assert.equal(g3.config.timePerQuestionSec, 15);
  assert.equal(g3.config.questions.length, 5);
  assert.equal(g3.config.imageUrl, "/event-games/tet-memory-default.webp");

  const ids = new Set();
  for (const q of [...g1.config.questions, ...g3.config.questions]) {
    assert.equal(q.options.length, 4, `${q.id} needs 4 options`);
    assert.ok(q.options.every((o) => typeof o === "string" && o.trim()), `${q.id} has blank option`);
    assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 3, `${q.id} correctIndex`);
    assert.equal(new Set(q.options).size, 4, `${q.id} duplicate options`);
    assert.ok(!ids.has(q.id), `duplicate question id ${q.id}`);
    ids.add(q.id);
  }
});

maybeTest("server validateStationConfig rejects bad questions/rewards and accepts the preset", () => {
  const { load } = createTsLoader({ "@supabase/supabase-js": { createClient: () => ({}) } });
  const server = load("src/lib/server/event-games.ts");
  const types = load("src/lib/event-games/types.ts");
  for (const draft of types.buildYepTetPresetStations()) {
    const res = server.validateStationConfig(draft.game_type, draft.config);
    assert.ok(!("error" in res), `${draft.slug}: ${res.error}`);
  }
  const q = { text: "Q", options: ["a", "b", "c", "d"], correctIndex: 1 };
  assert.ok("error" in server.validateStationConfig("quiz", { questions: [{ ...q, options: ["a", "b", "c"] }] }));
  assert.ok("error" in server.validateStationConfig("quiz", { questions: [{ ...q, options: ["a", "", "c", "d"] }] }));
  assert.ok("error" in server.validateStationConfig("quiz", { questions: [{ ...q, correctIndex: 4 }] }));
  assert.ok("error" in server.validateStationConfig("quiz", { timePerQuestionSec: 2, questions: [q] }));
  assert.ok("error" in server.validateStationConfig("memory_quiz", { observeDurationSec: 4, questions: [q] }));
  assert.ok("error" in server.validateStationConfig("memory_quiz", { imageUrl: "javascript:alert(1)", questions: [q] }));
  const reward = { label: "+1", type: "points", value: 1, weight: 1, maxStock: null };
  assert.ok("error" in server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, type: "bogus" }] }));
  assert.ok("error" in server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, value: 0 }] }));
  assert.ok("error" in server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, weight: -1 }] }));
  assert.ok("error" in server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, maxStock: -2 }] }));
  assert.ok("error" in server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, maxStock: 0 }] }), "all sold out");
  const ok = server.validateStationConfig("lucky_envelope", { rewards: [{ ...reward, type: "multiplier", value: 2 }] });
  assert.equal(ok.config.rewards[0].multiplierScope, "all_points");
});

maybeTest("scripts/setup-event-games.cjs --dry-run succeeds offline", () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, "scripts/setup-event-games.cjs"), "--dry-run"], {
    cwd: ROOT,
    env: { ...process.env, SUPABASE_DB_URL: "" },
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(res.status, 0, `dry-run failed: ${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /dry-run/i);
});

/* -------------------------------------------------------------------------- */
/* 2. Real SQL via PGlite (optional)                                          */
/* -------------------------------------------------------------------------- */

function loadPglite() {
  if (!extraRequire) return null;
  try {
    return extraRequire("@electric-sql/pglite");
  } catch {
    return null;
  }
}

maybeTest("event-games.sql: idempotent, strict RLS, no anon access, definer RPCs, FK indexes, atomic draw, recompute parity", { skip: !loadPglite() }, async () => {
  const { PGlite } = loadPglite();
  let pgcrypto = null;
  try {
    pgcrypto = extraRequire("@electric-sql/pglite/contrib/pgcrypto").pgcrypto;
  } catch {
    pgcrypto = null;
  }
  const db = new PGlite(pgcrypto ? { extensions: { pgcrypto } } : undefined);
  try {
    let sql = readFileSync(path.join(ROOT, "supabase/event-games.sql"), "utf8");
    if (!pgcrypto) sql = sql.replace(/create extension if not exists pgcrypto;/i, "");
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create function public.is_admin_member() returns boolean language sql stable as $$ select false $$;
      create function public.can_manage_forms() returns boolean language sql stable as $$ select false $$;`);
    await db.exec(sql);
    await db.exec(sql); // re-runnable

    const tables = ["event_game_campaigns", "event_game_stations", "event_game_players", "event_game_attempts"];
    for (const t of tables) {
      const { rows } = await db.query(
        `select c.relrowsecurity rls,
                has_table_privilege('anon', c.oid, 'select') anon_sel,
                has_table_privilege('anon', c.oid, 'insert') anon_ins,
                has_table_privilege('anon', c.oid, 'update') anon_upd,
                has_table_privilege('anon', c.oid, 'delete') anon_del
           from pg_class c where c.relname = $1`,
        [t],
      );
      assert.equal(rows[0].rls, true, `${t}: RLS must be enabled`);
      assert.deepEqual([rows[0].anon_sel, rows[0].anon_ins, rows[0].anon_upd, rows[0].anon_del], [false, false, false, false], `${t}: anon must have zero access`);
      const pol = await db.query(`select array_agg(distinct r::text) roles from pg_policies p, unnest(p.roles) r where tablename = $1`, [t]);
      assert.deepEqual(pol.rows[0].roles, ["authenticated"], `${t}: policies only for authenticated`);
    }

    for (const fn of ["event_games_recompute_player_score(uuid)", "event_games_draw_envelope(uuid,uuid)"]) {
      const { rows } = await db.query(
        `select p.prosecdef, p.proconfig,
                has_function_privilege('anon', $1::regprocedure, 'execute') anon_x,
                has_function_privilege('authenticated', $1::regprocedure, 'execute') auth_x,
                has_function_privilege('service_role', $1::regprocedure, 'execute') svc_x
           from pg_proc p where p.oid = $1::regprocedure`,
        [fn],
      );
      assert.equal(rows[0].prosecdef, true, `${fn} must be SECURITY DEFINER`);
      assert.ok((rows[0].proconfig || []).includes("search_path=public"), `${fn} must set search_path = public`);
      assert.deepEqual([rows[0].anon_x, rows[0].auth_x, rows[0].svc_x], [false, false, true], `${fn} execute must be service_role only`);
    }

    // Every FK column is the leading column of some index.
    const fk = await db.query(`
      select c.conrelid::regclass::text tbl, a.attname col,
             exists (
               select 1 from pg_index i
                where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
             ) indexed
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and c.conrelid::regclass::text like '%event_game_%'`);
    assert.ok(fk.rows.length >= 5);
    for (const row of fk.rows) assert.equal(row.indexed, true, `FK ${row.tbl}.${row.col} lacks a leading index`);

    // ── Atomic envelope draw with stock caps ──
    const campaignId = randomUUID();
    const luckyId = randomUUID();
    const quizId = randomUUID();
    const memoryId = randomUUID();
    await db.query(`insert into event_game_campaigns (id, code, title, status) values ($1, 'SQL-TEST', 'SQL test', 'open')`, [campaignId]);
    const rewards = [
      { id: "big", label: "+500 Point", type: "points", value: 500, weight: 1, maxStock: 1 },
      { id: "x2", label: "x2 Hệ số", type: "multiplier", value: 2, multiplierScope: "all_points", weight: 1, maxStock: 1 },
    ];
    await db.query(
      `insert into event_game_stations (id, campaign_id, slug, title, game_type, sort_order, config) values
        ($1, $4, 'game-1', 'Quiz', 'quiz', 1, '{}'),
        ($2, $4, 'game-2', 'Lì xì', 'lucky_envelope', 2, $5),
        ($3, $4, 'game-3', 'Ghi nhớ', 'memory_quiz', 3, '{}')`,
      [quizId, luckyId, memoryId, campaignId, { countdownSec: 10, rewards }],
    );
    const players = [randomUUID(), randomUUID(), randomUUID()];
    for (const [i, id] of players.entries()) {
      await db.query(`insert into event_game_players (id, campaign_id, employee_code, full_name) values ($1, $2, $3, $4)`, [id, campaignId, `NV00${i + 1}`, `Người ${i + 1}`]);
    }
    const draw = async (playerId) => (await db.query(`select event_games_draw_envelope($1, $2) r`, [luckyId, playerId])).rows[0].r;
    const first = await draw(players[0]);
    assert.equal(first.alreadyDrawn, false);
    const again = await draw(players[0]);
    assert.equal(again.alreadyDrawn, true, "second draw must NOT redraw");
    assert.equal(again.attempt.reward_result.rewardId, first.attempt.reward_result.rewardId);
    assert.equal(again.attempt.id, first.attempt.id);
    const second = await draw(players[1]);
    assert.notEqual(second.attempt.reward_result.rewardId, first.attempt.reward_result.rewardId, "stock cap 1 must hand out the other reward");
    await assert.rejects(draw(players[2]), /NO_REWARD_AVAILABLE/);
    const cnt = await db.query(`select count(*)::int n from event_game_attempts where station_id = $1`, [luckyId]);
    assert.equal(cnt.rows[0].n, 2);
    await assert.rejects(db.query(`select event_games_draw_envelope($1, $2)`, [quizId, players[2]]), /INVALID_STATION_TYPE/);

    // ── SQL ↔ TS recompute parity ──
    const { load } = createTsLoader();
    const scoring = load("src/lib/event-games/scoring.ts");
    const stationRows = [
      { id: quizId, sort_order: 1 },
      { id: luckyId, sort_order: 2 },
      { id: memoryId, sort_order: 3 },
    ];
    const scenarios = [
      { quiz: 1000, lucky: { raw: 500 }, memory: 400, memStatus: "completed" },
      { quiz: 1000, lucky: { mult: 2, scope: "all_points" }, memory: 400, memStatus: "completed" },
      { quiz: 1000, lucky: { mult: 2, scope: "previous_games" }, memory: 400, memStatus: "completed" },
      { quiz: 333, lucky: { mult: 1.5, scope: "all_points" }, memory: 0, memStatus: "observing" },
      { quiz: 777, lucky: null, memory: 250, memStatus: "in_progress" },
    ];
    for (const [i, sc] of scenarios.entries()) {
      const pid = randomUUID();
      await db.query(`insert into event_game_players (id, campaign_id, employee_code) values ($1, $2, $3)`, [pid, campaignId, `PAR${i}`]);
      const attempts = [{ station_id: quizId, status: "completed", raw_points: sc.quiz, total_elapsed_ms: 1000 * (i + 1) }];
      if (sc.lucky) {
        attempts.push({
          station_id: luckyId,
          status: "completed",
          raw_points: sc.lucky.raw ?? 0,
          multiplier_value: sc.lucky.mult ?? null,
          reward_result: sc.lucky.mult ? { rewardId: "m", label: "m", type: "multiplier", value: sc.lucky.mult, multiplierScope: sc.lucky.scope, drawnAt: "" } : { rewardId: "p", label: "p", type: "points", value: sc.lucky.raw, drawnAt: "" },
          total_elapsed_ms: 0,
        });
      }
      attempts.push({ station_id: memoryId, status: sc.memStatus, raw_points: sc.memory, total_elapsed_ms: 2000 });
      for (const a of attempts) {
        await db.query(
          `insert into event_game_attempts (campaign_id, station_id, player_id, status, raw_points, multiplier_value, reward_result, total_elapsed_ms)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [campaignId, a.station_id, pid, a.status, a.raw_points, a.multiplier_value ?? null, a.reward_result ?? null, a.total_elapsed_ms],
        );
      }
      const sqlRow = (await db.query(`select (event_games_recompute_player_score($1)).*`, [pid])).rows[0];
      const tsRes = scoring.recomputeScoreFromAttempts(attempts, stationRows);
      assert.deepEqual(
        {
          basePoints: sqlRow.base_points,
          multiplier: Number(sqlRow.multiplier),
          totalScore: sqlRow.total_score,
          totalElapsedMs: sqlRow.total_elapsed_ms,
          gamesCompleted: sqlRow.games_completed,
        },
        tsRes,
        `scenario ${i} SQL/TS mismatch`,
      );
    }
    const s2 = (await db.query(`select total_score from event_game_players where employee_code = 'PAR1'`)).rows[0];
    assert.equal(s2.total_score, 2800, "x2 all_points = (1000 + 400) * 2");
    const s3 = (await db.query(`select total_score from event_game_players where employee_code = 'PAR2'`)).rows[0];
    assert.equal(s3.total_score, 2400, "x2 previous_games = 1000 * 2 + 400");
  } finally {
    await db.close();
  }
});

/* -------------------------------------------------------------------------- */
/* 3. API routes with in-memory Supabase + fake clock                         */
/* -------------------------------------------------------------------------- */

const RealDate = Date;
const clock = { now: RealDate.parse("2027-01-20T09:00:00.000Z") };
class FakeDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(clock.now);
    else super(...args);
  }
  static now() {
    return clock.now;
  }
}
function advance(ms) {
  clock.now += ms;
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

const UNIQUES = {
  event_game_campaigns: [["code"]],
  event_game_stations: [["campaign_id", "slug"]],
  event_game_players: [["campaign_id", "employee_code"]],
  event_game_attempts: [["station_id", "player_id"]],
};

function tableDefaults(table) {
  const nowIso = new Date().toISOString();
  const common = { id: randomUUID(), created_at: nowIso, updated_at: nowIso };
  if (table === "event_game_players") {
    return {
      ...common,
      raw_employee_code: "",
      full_name: "",
      department: "",
      email: "",
      phone: "",
      roster_imported: false,
      roster_matched: false,
      reconcile_status: "pending",
      reconcile_note: "",
      session_token_hash: null,
      base_points: 0,
      multiplier: 1,
      total_score: 0,
      total_elapsed_ms: 0,
      games_completed: 0,
      last_active_at: null,
    };
  }
  if (table === "event_game_attempts") {
    return {
      ...common,
      status: "in_progress",
      current_index: 0,
      question_started_at: null,
      observe_started_at: null,
      observe_ends_at: null,
      answers: [],
      correct_count: 0,
      total_questions: 0,
      raw_points: 0,
      multiplier_value: null,
      reward_result: null,
      total_elapsed_ms: 0,
      started_at: nowIso,
      completed_at: null,
    };
  }
  if (table === "event_game_stations") {
    return { ...common, subtitle: "", sort_order: 0, status: "open", opens_at: null, closes_at: null, config: {} };
  }
  if (table === "event_game_campaigns") {
    return {
      ...common,
      subtitle: "",
      description: "",
      status: "draft",
      identity_mode: "hybrid",
      identity_label: "Mã nhân viên",
      identity_placeholder: "VD: MDT001",
      require_full_name: true,
      require_department: false,
      theme: {},
      settings: {},
      owner_email: null,
    };
  }
  return common;
}

function createMockSupabase(db, scoring, hooks) {
  const tableOf = (t) => (db[t] ||= []);

  function violatesUnique(table, row, ignoreId) {
    for (const cols of UNIQUES[table] || []) {
      if (tableOf(table).some((r) => r.id !== ignoreId && cols.every((c) => r[c] === row[c]))) return true;
    }
    return false;
  }

  function cascadeDelete(table, ids) {
    if (table === "event_game_campaigns") {
      for (const t of ["event_game_stations", "event_game_players", "event_game_attempts"]) db[t] = tableOf(t).filter((r) => !ids.includes(r.campaign_id));
    } else if (table === "event_game_players") {
      db.event_game_attempts = tableOf("event_game_attempts").filter((r) => !ids.includes(r.player_id));
    } else if (table === "event_game_stations") {
      db.event_game_attempts = tableOf("event_game_attempts").filter((r) => !ids.includes(r.station_id));
    }
  }

  function builder(table) {
    const st = { op: "select", filters: [], orders: [], range: null, limit: null, payload: null, head: false, count: null, upsert: null };
    const exec = async () => {
      hooks.queries.push({ table, op: st.op });
      let rows = tableOf(table);
      const match = (r) => st.filters.every((f) => f(r));
      if (st.op === "select") {
        let out = rows.filter(match);
        for (const o of [...st.orders].reverse()) {
          out = [...out].sort((a, b) => {
            const av = a[o.col] ?? "";
            const bv = b[o.col] ?? "";
            return av < bv ? (o.asc ? -1 : 1) : av > bv ? (o.asc ? 1 : -1) : 0;
          });
        }
        const total = out.length;
        if (st.range) out = out.slice(st.range[0], st.range[1] + 1);
        if (st.limit !== null) out = out.slice(0, st.limit);
        if (st.head) return { data: null, error: null, count: total };
        return { data: clone(out), error: null, count: total };
      }
      if (st.op === "insert" || st.op === "upsert") {
        const items = Array.isArray(st.payload) ? st.payload : [st.payload];
        const out = [];
        for (const item of items) {
          if (st.op === "upsert" && st.upsert?.onConflict === "id" && item.id) {
            const existing = rows.find((r) => r.id === item.id);
            if (existing) {
              Object.assign(existing, clone(item));
              out.push(existing);
              continue;
            }
          }
          const row = { ...tableDefaults(table), ...clone(item) };
          if (violatesUnique(table, row)) {
            if (st.op === "upsert" && st.upsert?.ignoreDuplicates) continue;
            return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          }
          rows.push(row);
          out.push(row);
        }
        return { data: clone(out), error: null };
      }
      if (st.op === "update") {
        const matched = rows.filter(match);
        for (const r of matched) {
          const next = { ...r, ...clone(st.payload) };
          if (violatesUnique(table, next, r.id)) return { data: null, error: { code: "23505", message: "duplicate" } };
        }
        for (const r of matched) Object.assign(r, clone(st.payload));
        return { data: clone(matched), error: null };
      }
      if (st.op === "delete") {
        const removed = rows.filter(match);
        db[table] = rows.filter((r) => !match(r));
        cascadeDelete(table, removed.map((r) => r.id));
        return { data: clone(removed), error: null };
      }
      return { data: null, error: { message: "unsupported" } };
    };
    const b = {
      select(_cols, opts) {
        if (st.op === "select") {
          st.head = Boolean(opts?.head);
          st.count = opts?.count ?? null;
        }
        return b;
      },
      insert(p) {
        st.op = "insert";
        st.payload = p;
        return b;
      },
      upsert(p, o) {
        st.op = "upsert";
        st.payload = p;
        st.upsert = o || {};
        return b;
      },
      update(p) {
        st.op = "update";
        st.payload = p;
        return b;
      },
      delete() {
        st.op = "delete";
        return b;
      },
      eq(c, v) {
        st.filters.push((r) => r[c] === v);
        return b;
      },
      neq(c, v) {
        st.filters.push((r) => r[c] !== v);
        return b;
      },
      in(c, vals) {
        st.filters.push((r) => vals.includes(r[c]));
        return b;
      },
      is(c, v) {
        st.filters.push((r) => (r[c] ?? null) === v);
        return b;
      },
      order(col, o = {}) {
        st.orders.push({ col, asc: o.ascending !== false });
        return b;
      },
      range(a, z) {
        st.range = [a, z];
        return b;
      },
      limit(n) {
        st.limit = n;
        return b;
      },
      async maybeSingle() {
        const r = await exec();
        if (r.error) return { data: null, error: r.error };
        return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null };
      },
      async single() {
        const r = await exec();
        if (r.error) return { data: null, error: r.error };
        const row = Array.isArray(r.data) ? r.data[0] : r.data;
        return row ? { data: row, error: null } : { data: null, error: { code: "PGRST116", message: "0 rows" } };
      },
      then(res, rej) {
        return exec().then(res, rej);
      },
    };
    return b;
  }

  function recompute(playerId) {
    const player = tableOf("event_game_players").find((p) => p.id === playerId);
    if (!player) throw new Error("PLAYER_NOT_FOUND");
    const stations = tableOf("event_game_stations").filter((s) => s.campaign_id === player.campaign_id);
    const attempts = tableOf("event_game_attempts").filter((a) => a.player_id === playerId);
    const r = scoring.recomputeScoreFromAttempts(attempts, stations);
    Object.assign(player, {
      base_points: r.basePoints,
      multiplier: r.multiplier,
      total_score: r.totalScore,
      total_elapsed_ms: r.totalElapsedMs,
      games_completed: r.gamesCompleted,
      last_active_at: new Date().toISOString(),
    });
    return clone(player);
  }

  async function rpc(name, args) {
    hooks.rpcCalls.push({ name, args });
    if (name === "event_games_recompute_player_score") {
      try {
        return { data: recompute(args.p_player_id), error: null };
      } catch (e) {
        return { data: null, error: { message: e.message } };
      }
    }
    if (name === "event_games_draw_envelope") {
      const station = tableOf("event_game_stations").find((s) => s.id === args.p_station_id);
      const player = tableOf("event_game_players").find((p) => p.id === args.p_player_id);
      if (!station) return { data: null, error: { message: "STATION_NOT_FOUND" } };
      if (!player) return { data: null, error: { message: "PLAYER_NOT_FOUND" } };
      const existing = tableOf("event_game_attempts").find((a) => a.station_id === station.id && a.player_id === player.id);
      if (existing && (existing.status === "completed" || existing.reward_result)) {
        return { data: { alreadyDrawn: true, attempt: clone(existing), player: clone(player) }, error: null };
      }
      const used = {};
      for (const a of tableOf("event_game_attempts")) {
        if (a.station_id === station.id && a.status === "completed" && a.reward_result) used[a.reward_result.rewardId] = (used[a.reward_result.rewardId] || 0) + 1;
      }
      const picked = scoring.pickWeightedReward(station.config.rewards || [], used, hooks.rng);
      if (!picked) return { data: null, error: { message: "NO_REWARD_AVAILABLE", code: "P0001" } };
      const nowIso = new Date().toISOString();
      const reward = {
        rewardId: picked.id,
        label: picked.label,
        type: picked.type,
        value: picked.value,
        multiplierScope: picked.type === "multiplier" ? picked.multiplierScope || "all_points" : null,
        color: picked.color ?? null,
        drawnAt: nowIso,
      };
      const row = {
        ...tableDefaults("event_game_attempts"),
        campaign_id: station.campaign_id,
        station_id: station.id,
        player_id: player.id,
        status: "completed",
        raw_points: picked.type === "points" ? Math.round(picked.value) : 0,
        multiplier_value: picked.type === "multiplier" ? picked.value : null,
        reward_result: reward,
        completed_at: nowIso,
      };
      tableOf("event_game_attempts").push(row);
      const p = recompute(player.id);
      return { data: { alreadyDrawn: false, attempt: clone(row), player: p }, error: null };
    }
    return { data: null, error: { code: "PGRST202", message: `unknown rpc ${name}` } };
  }

  return { from: builder, rpc };
}

function createNextMock() {
  class CookieJar {
    constructor() {
      this.map = new Map();
    }
    set(name, value, opts = {}) {
      this.map.set(name, { name, value, ...opts });
    }
    get(name) {
      return this.map.get(name);
    }
  }
  class MockNextResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.headers = new Headers(init.headers ?? {});
      this.cookies = new CookieJar();
    }
    async json() {
      return typeof this.body === "string" ? JSON.parse(this.body) : this.body;
    }
    static json(data, init = {}) {
      return new MockNextResponse(JSON.stringify(data), init);
    }
  }
  return { NextResponse: MockNextResponse };
}

function makeRequest(url, { method = "GET", headers = {}, body, cookies = {} } = {}) {
  const h = new Headers(headers);
  return {
    url,
    method,
    headers: h,
    nextUrl: new URL(url),
    cookies: { get: (name) => (cookies[name] !== undefined ? { name, value: cookies[name] } : undefined) },
    async json() {
      if (body === undefined) throw new Error("no body");
      return JSON.parse(JSON.stringify(body));
    },
  };
}

function setupHarness({ identityMode = "hybrid", status = "open" } = {}) {
  const db = {};
  const hooks = { rpcCalls: [], queries: [], broadcasts: [], rng: () => 0.01 };
  const { load: preload } = createTsLoader();
  const scoring = preload("src/lib/event-games/scoring.ts");
  const supabase = createMockSupabase(db, scoring, hooks);
  const { NextResponse } = createNextMock();
  const adminApi = {
    authorizeAdminApi: async (request) =>
      request.headers.get("authorization") === "Bearer admin-test"
        ? { userId: "u1", email: "admin@test", role: "admin", service: supabase }
        : { error: "Bạn cần đăng nhập.", status: 401 },
  };
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => supabase },
    "src/lib/server/admin-api.ts": adminApi,
  });
  const types = load("src/lib/event-games/types.ts");
  const routes = {
    hub: load("src/app/api/event-games/[code]/route.ts"),
    join: load("src/app/api/event-games/[code]/join/route.ts"),
    station: load("src/app/api/event-games/[code]/stations/[slug]/route.ts"),
    leaderboard: load("src/app/api/event-games/[code]/leaderboard/route.ts"),
    adminPlayers: load("src/app/api/admin/event-games/[id]/players/route.ts"),
    adminCampaign: load("src/app/api/admin/event-games/[id]/route.ts"),
    adminList: load("src/app/api/admin/event-games/route.ts"),
  };

  const campaignId = randomUUID();
  const code = `YEP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  db.event_game_campaigns = [{ ...tableDefaults("event_game_campaigns"), id: campaignId, code, title: "YEP Tết 2027", status, identity_mode: identityMode }];
  db.event_game_stations = types.buildYepTetPresetStations().map((d) => ({ ...tableDefaults("event_game_stations"), ...clone(d), id: randomUUID(), campaign_id: campaignId }));
  db.event_game_players = [];
  db.event_game_attempts = [];

  const BASE = "https://app.test";
  const station = (slug) => db.event_game_stations.find((s) => s.slug === slug);
  const tokens = {};

  async function call(route, method, url, ctxParams, { body, token, cookie, auth } = {}) {
    const headers = { "x-forwarded-for": `10.1.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}` };
    if (token) headers["x-event-game-token"] = token;
    if (auth) headers.authorization = auth;
    const req = makeRequest(`${BASE}${url}`, { method, headers, body, cookies: cookie || {} });
    const res = await route[method](req, { params: Promise.resolve(ctxParams) });
    const json = await res.json();
    return { status: res.status, json, res, raw: typeof res.body === "string" ? res.body : JSON.stringify(res.body) };
  }

  const api = {
    hub: (token) => call(routes.hub, "GET", `/api/event-games/${code}`, { code }, { token }),
    join: (body) => call(routes.join, "POST", `/api/event-games/${code}/join`, { code }, { body }),
    getStation: (slug, token) => call(routes.station, "GET", `/api/event-games/${code}/stations/${slug}`, { code, slug }, { token }),
    act: (slug, token, body) => call(routes.station, "POST", `/api/event-games/${code}/stations/${slug}`, { code, slug }, { token, body }),
    leaderboard: (qs = "") => call(routes.leaderboard, "GET", `/api/event-games/${code}/leaderboard${qs}`, { code }),
    adminPlayers: (method, body, auth = "Bearer admin-test", qs = "") =>
      call(routes.adminPlayers, method, `/api/admin/event-games/${campaignId}/players${qs}`, { id: campaignId }, { body, auth }),
    adminCampaign: (method, body, auth = "Bearer admin-test") => call(routes.adminCampaign, method, `/api/admin/event-games/${campaignId}`, { id: campaignId }, { body, auth }),
    async login(employeeCode, fullName = "Nguyễn Văn Test", extra = {}) {
      const r = await api.join({ employeeCode, fullName, ...extra });
      assert.equal(r.status, 200, `join ${employeeCode}: ${r.raw}`);
      assert.equal(r.json.ok, true, `join ${employeeCode}: ${r.raw}`);
      tokens[employeeCode] = r.json.token;
      return r;
    },
  };
  return { db, hooks, api, station, code, campaignId, types, scoring, tokens, routes, call, BASE };
}

async function withRouteEnv(fn) {
  const prevEnv = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    EVENT_GAMES_SESSION_SECRET: process.env.EVENT_GAMES_SESSION_SECRET,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  const prevFetch = globalThis.fetch;
  const prevDate = globalThis.Date;
  const broadcasts = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock-anon";
  process.env.EVENT_GAMES_SESSION_SECRET = "unit-test-session-secret";
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("/realtime/v1/api/broadcast")) {
      broadcasts.push(JSON.parse(init.body).messages[0]);
      return new Response("{}", { status: 202 });
    }
    throw new Error(`Unexpected network call in offline test: ${u}`);
  };
  globalThis.Date = FakeDate;
  try {
    await fn(broadcasts);
  } finally {
    globalThis.Date = prevDate;
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function assertNoCorrectIndexLeak(json, label) {
  const walk = (node, p) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${p}[${i}]`));
    for (const [k, v] of Object.entries(node)) {
      if (k === "correctIndex") {
        // Allowed only inside answer records/answerResult/review of already-answered questions.
        assert.ok(/answers\[\d+\]$|answerResult$|review\[\d+\]$/.test(p), `${label}: correctIndex leaked at ${p}.${k}`);
      }
      walk(v, `${p}.${k}`);
    }
  };
  walk(json, "$");
}

maybeTest("public hub/join/station GET never leak correctIndex or question bodies; hybrid needsProfile flow", async () => {
  await withRouteEnv(async () => {
    const h = setupHarness({ identityMode: "hybrid" });
    const hub = await h.api.hub();
    assert.equal(hub.status, 200);
    assert.equal(hub.raw.includes("correctIndex"), false, "hub must not contain correctIndex");
    const quiz = hub.json.stations.find((s) => s.slug === "game-1");
    assert.equal(quiz.question_count, 15);
    assert.deepEqual(quiz.config.questions, []);
    const lucky = hub.json.stations.find((s) => s.slug === "game-2");
    assert.ok(lucky.config.rewards.every((r) => r.weight === 0 && r.maxStock === null), "draw odds/stock hidden from players");
    assert.equal(hub.json.player, null);

    // Hybrid: unknown code without name → HTTP 200 needsProfile
    const needs = await h.api.join({ employeeCode: " nv777 " });
    assert.equal(needs.status, 200);
    assert.equal(needs.json.ok, false);
    assert.equal(needs.json.needsProfile, true);
    assert.equal(h.db.event_game_players.length, 0, "no player row before profile");

    const joined = await h.api.login("nv777", "Trần Thị Lan", { department: "Sales" });
    assert.equal(joined.json.player.employee_code, "NV777");
    assert.equal(joined.json.player.reconcile_status, "unmatched");
    assert.equal(joined.json.created, true);
    assert.equal(joined.raw.includes("correctIndex"), false);
    assert.equal(joined.raw.includes("session_token_hash"), false);
    const cookie = [...joined.res.cookies.map.values()][0];
    assert.ok(cookie.name.startsWith("eg_session_"));
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, "lax");
    assert.equal(cookie.path, "/");
    assert.equal(cookie.value, joined.json.token);

    // Cookie auth works without header (and refreshes session cookie); tampered token rejected
    const viaCookie = await h.call(h.routes.hub, "GET", `/api/event-games/${h.code}`, { code: h.code }, { cookie: { [cookie.name]: cookie.value } });
    assert.equal(viaCookie.json.player.employee_code, "NV777");
    assert.equal(viaCookie.res.cookies.map.get(cookie.name)?.path, "/");
    const tampered = await h.api.hub(`${joined.json.token.slice(0, -2)}xx`);
    assert.equal(tampered.json.player, null);

    const st = await h.api.getStation("game-1", joined.json.token);
    assert.equal(st.status, 200);
    assert.equal(st.raw.includes("correctIndex"), false);
    assert.equal(st.json.state.status, "not_started");
    assert.equal(st.json.state.currentQuestion, null);

    // Not logged in POST → 401
    const anon = await h.api.act("game-1", null, { action: "start" });
    assert.equal(anon.status, 401);
  });
});

maybeTest("Game 1 quiz referee: resume on reload, strict index, timeout grace, fixed scoring, completion broadcast", async () => {
  await withRouteEnv(async (broadcasts) => {
    const h = setupHarness();
    const { token } = (await h.api.login("NV001", "Lê Văn A")).json;
    const cfg = h.station("game-1").config;

    const start = await h.api.act("game-1", token, { action: "start" });
    assert.equal(start.status, 200, start.raw);
    assertNoCorrectIndexLeak(start.json, "start");
    assert.equal(start.json.resumed, false);
    assert.equal(start.json.state.status, "in_progress");
    assert.equal(start.json.state.currentQuestion.index, 0);
    assert.equal(start.json.state.currentQuestion.text, cfg.questions[0].text);
    assert.equal(start.json.station.config.questions.length, 1, "only the current question is exposed");
    const startedAt = start.json.attempt.question_started_at;

    advance(3000);
    const reload = await h.api.act("game-1", token, { action: "start" });
    assert.equal(reload.json.resumed, true);
    assert.equal(reload.json.attempt.id, start.json.attempt.id);
    assert.equal(reload.json.attempt.question_started_at, startedAt, "reload must not reset the question clock");
    assert.ok(reload.json.state.questionRemainingMs <= 7000 && reload.json.state.questionRemainingMs >= 6900);

    // Correct answer at 3s → fixed 100
    const a0 = await h.api.act("game-1", token, { action: "answer", questionIndex: 0, selectedIndex: cfg.questions[0].correctIndex });
    assert.equal(a0.status, 200, a0.raw);
    assertNoCorrectIndexLeak(a0.json, "answer0");
    assert.deepEqual(
      { correct: a0.json.answerResult.correct, points: a0.json.answerResult.points, timedOut: a0.json.answerResult.timedOut, correctIndex: a0.json.answerResult.correctIndex },
      { correct: true, points: 100, timedOut: false, correctIndex: cfg.questions[0].correctIndex },
    );
    assert.equal(a0.json.nextQuestion.index, 1);
    assert.equal("correctIndex" in a0.json.nextQuestion, false);
    assert.equal(a0.json.attempt.answers.length, 1);

    // Double submit of Q0 and skipping ahead → 409 STALE_QUESTION, no extra answer
    const dup = await h.api.act("game-1", token, { action: "answer", questionIndex: 0, selectedIndex: 0 });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.code, "STALE_QUESTION");
    const skip = await h.api.act("game-1", token, { action: "answer", questionIndex: 3, selectedIndex: 0 });
    assert.equal(skip.status, 409);
    assert.equal(h.db.event_game_attempts[0].answers.length, 1);

    // Wrong answer → 0
    advance(2000);
    const wrong = (cfg.questions[1].correctIndex + 1) % 4;
    const a1 = await h.api.act("game-1", token, { action: "answer", questionIndex: 1, selectedIndex: wrong });
    assert.equal(a1.json.answerResult.correct, false);
    assert.equal(a1.json.answerResult.points, 0);
    assert.equal(a1.json.answerResult.correctIndex, cfg.questions[1].correctIndex);

    // Late correct answer beyond 10s + 1.5s grace (+0.9s reveal delay) → timedOut, 0 points
    advance(900 + 10_000 + 1_600);
    const a2 = await h.api.act("game-1", token, { action: "answer", questionIndex: 2, selectedIndex: cfg.questions[2].correctIndex });
    assert.equal(a2.json.answerResult.timedOut, true);
    assert.equal(a2.json.answerResult.points, 0);

    // Within grace (10.9s after shown) still counts
    advance(900 + 10_900);
    const a3 = await h.api.act("game-1", token, { action: "answer", questionIndex: 3, selectedIndex: cfg.questions[3].correctIndex });
    assert.equal(a3.json.answerResult.timedOut, false);
    assert.equal(a3.json.answerResult.points, 100);

    // Null = client-side timeout
    advance(900 + 10_000);
    const a4 = await h.api.act("game-1", token, { action: "answer", questionIndex: 4, selectedIndex: null });
    assert.equal(a4.json.answerResult.timedOut, true);

    let last;
    for (let i = 5; i < 15; i += 1) {
      advance(900 + 1000);
      last = await h.api.act("game-1", token, { action: "answer", questionIndex: i, selectedIndex: cfg.questions[i].correctIndex });
      assert.equal(last.status, 200, last.raw);
    }
    assert.equal(last.json.completed, true);
    assert.equal(last.json.nextQuestion, null);
    assert.equal(last.json.state.status, "completed");
    assert.equal(last.json.state.review.length, 15, "review only after completion");
    assert.equal(last.json.attempt.raw_points, 1200, "12 correct × 100 (fixed)");
    assert.equal(last.json.player.total_score, 1200);
    assert.ok(broadcasts.some((m) => m.topic === `event-games:${h.code}` && m.payload.type === "leaderboard_updated"));

    const afterDone = await h.api.act("game-1", token, { action: "answer", questionIndex: 15, selectedIndex: 0 });
    assert.equal(afterDone.status, 409);
    assert.equal(afterDone.json.code, "ALREADY_COMPLETED");
    const restart = await h.api.act("game-1", token, { action: "start" });
    assert.equal(restart.json.state.status, "completed", "start after completion never creates a new attempt");
    assert.equal(h.db.event_game_attempts.length, 1);
  });
});

maybeTest("speed scoring awards base + remaining-time bonus from the server clock", async () => {
  await withRouteEnv(async () => {
    const h = setupHarness();
    Object.assign(h.station("game-1").config, { scoringMode: "speed", pointsPerCorrect: 100, speedBonusMax: 50, timePerQuestionSec: 10 });
    const { token } = (await h.api.login("SPD01", "Speedy")).json;
    const cfg = h.station("game-1").config;
    await h.api.act("game-1", token, { action: "start" });
    advance(5000);
    const a0 = await h.api.act("game-1", token, { action: "answer", questionIndex: 0, selectedIndex: cfg.questions[0].correctIndex });
    assert.equal(a0.json.answerResult.points, 125);
    // Next question clock starts after the 900ms reveal; answering 900+2400ms later → 138
    advance(900 + 2400);
    const a1 = await h.api.act("game-1", token, { action: "answer", questionIndex: 1, selectedIndex: cfg.questions[1].correctIndex });
    assert.equal(a1.json.answerResult.points, 138);
    assert.equal(a1.json.attempt.raw_points, 263);
  });
});

maybeTest("Game 3 memory: observe_ends_at fixed at start, reload cannot extend, advance gated, auto-transition, image never in quiz payload", async () => {
  await withRouteEnv(async () => {
    const h = setupHarness();
    const { token } = (await h.api.login("MEM01", "Phạm Ghi Nhớ")).json;
    const t0 = clock.now;
    const start = await h.api.act("game-3", token, { action: "start" });
    assert.equal(start.status, 200, start.raw);
    assert.equal(start.json.state.status, "observing");
    assert.equal(Date.parse(start.json.attempt.observe_ends_at), t0 + 60_000);
    assert.equal(start.json.state.currentQuestion, null);
    assert.deepEqual(start.json.station.config.questions, [], "no questions while observing");
    assertNoCorrectIndexLeak(start.json, "memory start");

    advance(30_000);
    const reload = await h.api.act("game-3", token, { action: "start" });
    assert.equal(reload.json.attempt.observe_ends_at, start.json.attempt.observe_ends_at, "reload must NOT reset the 60s");
    assert.equal(reload.json.state.observeRemainingMs, 30_000);
    const get = await h.api.getStation("game-3", token);
    assert.equal(get.json.state.observeRemainingMs, 30_000);

    const early = await h.api.act("game-3", token, { action: "advance_to_quiz" });
    assert.equal(early.status, 409);
    assert.equal(early.json.code, "OBSERVE_NOT_FINISHED");
    const earlyAnswer = await h.api.act("game-3", token, { action: "answer", questionIndex: 0, selectedIndex: 0 });
    assert.equal(earlyAnswer.status, 409);
    assert.equal(earlyAnswer.json.code, "OBSERVING");

    advance(28_600); // 58.6s: inside the 1.5s skew tolerance
    const adv = await h.api.act("game-3", token, { action: "advance_to_quiz" });
    assert.equal(adv.status, 200, adv.raw);
    assert.equal(adv.json.state.status, "in_progress");
    assert.equal(adv.json.nextQuestion.index, 0);
    assert.equal(adv.json.nextQuestion.timeLimitSec, 15);
    assertNoCorrectIndexLeak(adv.json, "memory advance");
    const cfg = h.station("game-3").config;
    for (let i = 0; i < cfg.questions.length; i += 1) {
      advance(i === 0 ? 1000 : 900 + 1000);
      const r = await h.api.act("game-3", token, { action: "answer", questionIndex: i, selectedIndex: cfg.questions[i].correctIndex });
      assert.equal(r.status, 200, r.raw);
    }
    const done = await h.api.getStation("game-3", token);
    assert.equal(done.json.state.status, "completed");
    assert.equal(done.json.attempt.raw_points, 500);

    // Second player: reload AFTER the deadline auto-transitions to quiz (no new 60s)
    const p2 = (await h.api.login("MEM02", "Người Hai")).json.token;
    await h.api.act("game-3", p2, { action: "start" });
    advance(61_000);
    const late = await h.api.act("game-3", p2, { action: "start" });
    assert.equal(late.json.state.status, "in_progress");
    assert.equal(late.json.state.currentQuestion.index, 0);
  });
});

maybeTest("Game 2 lucky envelope: draw via RPC once, reload/double-click never redraws, multiplier recalculates total", async () => {
  await withRouteEnv(async (broadcasts) => {
    const h = setupHarness();
    const { token } = (await h.api.login("LX001", "Hoàng Lì Xì")).json;

    // Earn 1500 in quiz first (15 × 100)
    const qcfg = h.station("game-1").config;
    await h.api.act("game-1", token, { action: "start" });
    for (let i = 0; i < 15; i += 1) {
      advance(i === 0 ? 1000 : 1900);
      await h.api.act("game-1", token, { action: "answer", questionIndex: i, selectedIndex: qcfg.questions[i].correctIndex });
    }

    const start = await h.api.act("game-2", token, { action: "start" });
    assert.equal(start.status, 200);
    assert.equal(start.json.alreadyDrawn, false);
    assert.equal(start.json.countdownSec, 10);

    // Force the x2 reward (last in the list) via rng ≈ 1
    h.hooks.rng = () => 0.999;
    const draw = await h.api.act("game-2", token, { action: "draw_envelope" });
    assert.equal(draw.status, 200, draw.raw);
    assert.equal(draw.json.alreadyDrawn, false);
    assert.equal(draw.json.reward.label, "x2 Hệ số");
    assert.equal(draw.json.player.total_score, 3000, "x2 all_points doubles 1500");
    assert.equal(draw.json.player.multiplier, 2);
    assert.equal(h.hooks.rpcCalls.filter((c) => c.name === "event_games_draw_envelope").length, 1);
    assert.ok(broadcasts.some((m) => m.payload.type === "player_scored" && m.payload.rewardLabel === "x2 Hệ số"));

    h.hooks.rng = () => 0.01;
    const again = await h.api.act("game-2", token, { action: "draw_envelope" });
    assert.equal(again.json.alreadyDrawn, true);
    assert.equal(again.json.reward.label, "x2 Hệ số");
    const reloadStart = await h.api.act("game-2", token, { action: "start" });
    assert.equal(reloadStart.json.alreadyDrawn, true);
    assert.equal(reloadStart.json.reward.label, "x2 Hệ số");
    assert.equal(h.hooks.rpcCalls.filter((c) => c.name === "event_games_draw_envelope").length, 1, "no second RPC after a draw exists");

    // Memory after the x2 draw: all_points multiplier applies to later games too
    const mcfg = h.station("game-3").config;
    await h.api.act("game-3", token, { action: "start" });
    advance(60_000);
    await h.api.act("game-3", token, { action: "advance_to_quiz" });
    for (let i = 0; i < 5; i += 1) {
      advance(i === 0 ? 1000 : 1900);
      await h.api.act("game-3", token, { action: "answer", questionIndex: i, selectedIndex: mcfg.questions[i].correctIndex });
    }
    const hub = await h.api.hub(token);
    assert.equal(hub.json.player.total_score, 4000, "(1500 + 500) × 2");

    // Double-click race: two concurrent draws for a fresh player → one attempt, same reward
    const p2 = (await h.api.login("LX002", "Hai Lần")).json.token;
    const [d1, d2] = await Promise.all([
      h.api.act("game-2", p2, { action: "draw_envelope" }),
      h.api.act("game-2", p2, { action: "draw_envelope" }),
    ]);
    assert.equal(d1.status, 200);
    assert.equal(d2.status, 200);
    assert.equal(d1.json.reward.rewardId, d2.json.reward.rewardId);
    assert.equal([d1.json.alreadyDrawn, d2.json.alreadyDrawn].filter(Boolean).length, 1);
    const p2Id = h.db.event_game_players.find((p) => p.employee_code === "LX002").id;
    assert.equal(h.db.event_game_attempts.filter((a) => a.player_id === p2Id && a.station_id === h.station("game-2").id).length, 1);

    // Sold out → friendly 409
    h.station("game-2").config.rewards = [{ id: "only", label: "+1", type: "points", value: 1, weight: 1, maxStock: 0 }];
    const p3 = (await h.api.login("LX003", "Hết Lộc")).json.token;
    const sold = await h.api.act("game-2", p3, { action: "draw_envelope" });
    assert.equal(sold.status, 409);
    assert.equal(sold.json.code, "NO_REWARD_AVAILABLE");
  });
});

maybeTest("identity modes: whitelist roster-only, open self-entry verified, hybrid Excel import reconciles self-entry", async () => {
  await withRouteEnv(async () => {
    // Whitelist
    const w = setupHarness({ identityMode: "whitelist" });
    const miss = await w.api.join({ employeeCode: "WL001", fullName: "Không Có" });
    assert.equal(miss.status, 404);
    assert.equal(miss.json.code, "NOT_IN_ROSTER");
    const imp = await w.api.adminPlayers("POST", {
      action: "import",
      rows: [
        { employeeCode: " wl001 ", fullName: "Nguyễn Danh Sách", department: "QA" },
        { employeeCode: "WL002", fullName: "Trần Hai" },
        { employeeCode: "", fullName: "Thiếu mã" },
        { employeeCode: "wl002", department: "Kho" },
      ],
    });
    assert.equal(imp.status, 200, imp.raw);
    assert.equal(imp.json.inserted, 2);
    assert.equal(imp.json.invalid.length, 1);
    const ok = await w.api.join({ employeeCode: "wl001" });
    assert.equal(ok.status, 200, ok.raw);
    assert.equal(ok.json.player.reconcile_status, "matched");
    assert.equal(w.db.event_game_players.find((p) => p.employee_code === "WL001").roster_matched, true);
    assert.equal(w.db.event_game_players.find((p) => p.employee_code === "WL002").department, "Kho", "duplicate rows merge");

    // Open
    const o = setupHarness({ identityMode: "open" });
    const needs = await o.api.join({ employeeCode: "OP1" });
    assert.equal(needs.json.needsProfile, true);
    const created = await o.api.join({ employeeCode: "op1", fullName: "Tự Do" });
    assert.equal(created.json.player.reconcile_status, "verified");
    const relog = await o.api.join({ employeeCode: "OP1" });
    assert.equal(relog.json.created, false, "existing code logs in without profile");

    // Hybrid reconciliation
    const hy = setupHarness({ identityMode: "hybrid" });
    const self = (await hy.api.login("NV900", "Tên Tự Điền")).json.token;
    const cfg = hy.station("game-1").config;
    await hy.api.act("game-1", self, { action: "start" });
    advance(1000);
    await hy.api.act("game-1", self, { action: "answer", questionIndex: 0, selectedIndex: cfg.questions[0].correctIndex });
    const before = hy.db.event_game_attempts.length;
    const rec = await hy.api.adminPlayers("POST", { action: "import", rows: [{ employeeCode: "nv900", fullName: "Tên Chuẩn Excel", department: "HR" }, { employeeCode: "NV901", fullName: "Mới" }] });
    assert.equal(rec.json.matched, 1);
    assert.equal(rec.json.inserted, 1);
    const p = hy.db.event_game_players.find((x) => x.employee_code === "NV900");
    assert.equal(p.reconcile_status, "matched");
    assert.equal(p.roster_imported, true);
    assert.equal(p.full_name, "Tên Chuẩn Excel");
    assert.match(p.reconcile_note, /Tên Tự Điền/);
    assert.equal(hy.db.event_game_attempts.length, before, "attempts preserved");
    assert.equal(hy.db.event_game_players.find((x) => x.employee_code === "NV901").reconcile_status, "pending");
    const pending = await hy.api.join({ employeeCode: "NV901" });
    assert.equal(pending.json.player.reconcile_status, "matched");

    // Admin GET roster + stats; never exposes session hash
    const roster = await hy.api.adminPlayers("GET");
    assert.equal(roster.status, 200);
    assert.equal(roster.raw.includes("session_token_hash"), false);
    assert.equal(roster.json.stats.matched, 2);
    const unauth = await hy.api.adminPlayers("GET", undefined, "Bearer nope");
    assert.equal(unauth.status, 401);
  });
});

maybeTest("admin reconcile / reset_attempt / delete recompute + broadcast; paused campaign blocks new joins", async () => {
  await withRouteEnv(async (broadcasts) => {
    const h = setupHarness();
    const token = (await h.api.login("RS001", "Reset Me")).json.token;
    h.hooks.rng = () => 0.01; // +100 Point
    const draw = await h.api.act("game-2", token, { action: "draw_envelope" });
    assert.equal(draw.json.player.total_score, 100);
    const player = h.db.event_game_players.find((p) => p.employee_code === "RS001");

    const verify = await h.api.adminPlayers("PUT", { action: "reconcile", playerId: player.id, reconcileStatus: "verified", fullName: "Đã Xác Nhận" });
    assert.equal(verify.status, 200, verify.raw);
    assert.equal(verify.json.player.reconcile_status, "verified");

    const bcBefore = broadcasts.length;
    const reset = await h.api.adminPlayers("PUT", { action: "reset_attempt", playerId: player.id, stationId: h.station("game-2").id });
    assert.equal(reset.status, 200, reset.raw);
    assert.equal(reset.json.player.total_score, 0);
    assert.ok(broadcasts.length > bcBefore, "reset broadcasts leaderboard update");
    h.hooks.rng = () => 0.5;
    const redraw = await h.api.act("game-2", token, { action: "draw_envelope" });
    assert.equal(redraw.json.alreadyDrawn, false, "admin reset allows exactly one new draw");

    const clash = await h.api.adminPlayers("POST", { action: "add", employeeCode: "rs001", fullName: "Trùng" });
    assert.equal(clash.status, 409);

    // Pause → new players refused, existing can still log in
    await h.api.adminCampaign("PUT", { status: "paused" });
    assert.equal(h.db.event_game_campaigns[0].status, "paused");
    const newbie = await h.api.join({ employeeCode: "NEW99", fullName: "Đến Muộn" });
    assert.equal(newbie.status, 409);
    const existing = await h.api.join({ employeeCode: "RS001" });
    assert.equal(existing.status, 200);
    const blockedStart = await h.api.act("game-1", existing.json.token, { action: "start" });
    assert.equal(blockedStart.status, 409, "no new attempts while paused");

    const del = await h.api.adminPlayers("DELETE", undefined, "Bearer admin-test", `?playerId=${player.id}`);
    assert.equal(del.status, 200);
    assert.equal(h.db.event_game_attempts.filter((a) => a.player_id === player.id).length, 0, "cascade delete");
  });
});

maybeTest("leaderboard: total_score desc → elapsed asc ordering, per-station ranking, no email/hash leak", async () => {
  await withRouteEnv(async () => {
    const h = setupHarness();
    const quiz = h.station("game-1");
    const mk = (codeStr, score, elapsed, extra = {}) => {
      const p = { ...tableDefaults("event_game_players"), campaign_id: h.campaignId, employee_code: codeStr, full_name: codeStr, email: `${codeStr}@secret.vn`, session_token_hash: "deadbeef", total_score: score, total_elapsed_ms: elapsed, games_completed: 1, ...extra };
      h.db.event_game_players.push(p);
      h.db.event_game_attempts.push({ ...tableDefaults("event_game_attempts"), campaign_id: h.campaignId, station_id: quiz.id, player_id: p.id, status: "completed", raw_points: score, total_elapsed_ms: elapsed });
      return p;
    };
    mk("C", 900, 5000);
    mk("A", 1200, 9000);
    mk("B", 1200, 4000);
    h.db.event_game_players.push({ ...tableDefaults("event_game_players"), campaign_id: h.campaignId, employee_code: "IDLE", total_score: 0 });
    const lb = await h.api.leaderboard();
    assert.equal(lb.status, 200);
    assert.deepEqual(lb.json.leaderboard.map((e) => e.employeeCode), ["B", "A", "C"]);
    assert.deepEqual(lb.json.leaderboard.map((e) => e.rank), [1, 2, 3]);
    assert.equal(lb.json.totalPlayers, 3, "idle roster players excluded");
    assert.equal(lb.json.rosterSize, 4);
    assert.equal(lb.raw.includes("@secret.vn"), false, "no email on public leaderboard");
    assert.equal(lb.raw.includes("deadbeef"), false, "no session hash on public leaderboard");
    assert.equal(lb.raw.includes("correctIndex"), false);
    const st = await h.api.leaderboard(`?stationId=${quiz.id}`);
    assert.deepEqual(st.json.stationLeaderboard.map((e) => e.employeeCode), ["B", "A", "C"]);
    const bad = await h.api.leaderboard("?stationId=not-a-uuid");
    assert.equal(bad.status, 400);
  });
});

maybeTest("urls.ts & settings: short-link domain builder, normalization, and customDomain sanitization", () => {
  const { load } = createTsLoader();
  const urls = load("src/lib/event-games/urls.ts");
  const server = load("src/lib/server/event-games.ts");

  assert.equal(urls.normalizeEventGamesOrigin("game.philao.com"), "https://game.philao.com");
  assert.equal(urls.normalizeEventGamesOrigin("https://GAME.PHILAO.COM/"), "https://game.philao.com");
  assert.equal(urls.normalizeEventGamesOrigin("http://game.philao.com"), "https://game.philao.com");
  assert.equal(urls.normalizeEventGamesOrigin("http://game.localhost:3114"), "http://game.localhost:3114");
  assert.equal(urls.normalizeEventGamesOrigin("javascript:alert(1)"), "");
  assert.equal(urls.normalizeEventGamesOrigin("game.philao.com/evil/path"), "");

  assert.equal(urls.isDedicatedEventGamesHost("game.philao.com"), true);
  assert.equal(urls.isDedicatedEventGamesHost("game.localhost:3114"), true);
  assert.equal(urls.isDedicatedEventGamesHost("dangky.hoithaotructuyen.net"), false);

  assert.equal(
    urls.buildEventGamePublicUrl("yep-2027", "", { customDomain: "game.philao.com" }),
    "https://game.philao.com/YEP-2027",
  );
  assert.equal(
    urls.buildEventGamePublicUrl("YEP-2027", "/game-1", { customDomain: "https://game.philao.com" }),
    "https://game.philao.com/YEP-2027/game-1",
  );
  assert.equal(
    urls.buildEventGamePublicUrl("YEP-2027", "/board", { customDomain: "game.philao.com" }),
    "https://game.philao.com/YEP-2027/board",
  );
  assert.equal(urls.buildEventGameInternalHref("YEP-2027", "/game-2", true), "/YEP-2027/game-2");
  assert.equal(urls.buildEventGameInternalHref("YEP-2027", "/game-2", false), "/event-games/YEP-2027/game-2");

  const prevEnv = process.env.NEXT_PUBLIC_EVENT_GAMES_URL;
  try {
    process.env.NEXT_PUBLIC_EVENT_GAMES_URL = "https://game.philao.com";
    assert.equal(urls.buildEventGamePublicUrl("YEP-2027"), "https://game.philao.com/YEP-2027");
    assert.equal(urls.buildEventGamePublicUrl("YEP-2027", "/board"), "https://game.philao.com/YEP-2027/board");
  } finally {
    if (prevEnv === undefined) delete process.env.NEXT_PUBLIC_EVENT_GAMES_URL;
    else process.env.NEXT_PUBLIC_EVENT_GAMES_URL = prevEnv;
  }

  const sanitized = server.sanitizeSettings({ customDomain: "game.philao.com" });
  assert.equal(sanitized.customDomain, "https://game.philao.com");
  const cleared = server.sanitizeSettings({ customDomain: "" }, sanitized);
  assert.equal(cleared.customDomain, null);
});
