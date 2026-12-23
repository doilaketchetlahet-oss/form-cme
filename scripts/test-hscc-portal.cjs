// node --test scripts/test-hscc-portal.cjs
// Offline unit & route regression suite for HSCC Multi-Event Conference Portal:
// config defaults/presets/sanitization, program ranking/overview/search helpers,
// custom-domain sub-path proxy (/dang-ky, /speaker/:id), draft/published isolation,
// idempotent seeding, speaker in-use 409, cross-event chair/session guards,
// smart auto-create speaker/group, and formula-safe UTF-8 BOM CSV export.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function createTsLoader(extraMocks = {}) {
  const cache = new Map();

  function resolveRel(fromFile, specifier) {
    const baseDir = path.dirname(fromFile);
    let candidate;
    if (specifier.startsWith("@/")) {
      candidate = path.join(ROOT, "src", specifier.slice(2));
    } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
      candidate = path.resolve(baseDir, specifier);
    } else {
      return null;
    }

    const attempts = [
      candidate,
      `${candidate}.ts`,
      `${candidate}.tsx`,
      path.join(candidate, "index.ts"),
      path.join(candidate, "index.tsx"),
    ];
    for (const filePath of attempts) {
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
    const absPath = path.isAbsolute(relOrAbsPath)
      ? relOrAbsPath
      : path.join(ROOT, relOrAbsPath);
    if (cache.has(absPath)) return cache.get(absPath).exports;

    const mod = { exports: {} };
    cache.set(absPath, mod);

    const source = readFileSync(absPath, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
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

    new Function("require", "module", "exports", "__filename", "__dirname", outputText)(
      localRequire,
      mod,
      mod.exports,
      absPath,
      path.dirname(absPath),
    );
    return mod.exports;
  }

  return { load };
}

function createNextServerMock() {
  class MockNextResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.headers = new Headers(init.headers ?? {});
      this._kind = init._kind ?? "response";
      this._target = init._target ?? null;
      this._requestHeaders = init._requestHeaders ?? null;
    }
    async json() {
      return typeof this.body === "string" ? JSON.parse(this.body) : this.body;
    }
    async text() {
      return typeof this.body === "string" ? this.body : String(this.body ?? "");
    }
    static json(data, init = {}) {
      return new MockNextResponse(JSON.stringify(data), {
        status: init.status ?? 200,
        headers: { "content-type": "application/json", ...(init.headers ?? {}) },
        _kind: "json",
      });
    }
    static next(opts = {}) {
      return new MockNextResponse(null, {
        status: 200,
        _kind: "next",
        _requestHeaders: opts?.request?.headers ?? null,
      });
    }
    static rewrite(target, opts = {}) {
      return new MockNextResponse(null, {
        status: 200,
        _kind: "rewrite",
        _target: String(target),
        _requestHeaders: opts?.request?.headers ?? null,
      });
    }
    static redirect(target, status = 307) {
      return new MockNextResponse(null, {
        status: typeof status === "number" ? status : 307,
        headers: { location: String(target) },
        _kind: "redirect",
        _target: String(target),
      });
    }
  }

  function makeNextRequest(urlStr, opts = {}) {
    const url = new URL(urlStr);
    const headers = new Headers(opts.headers ?? {});
    const bodyText =
      opts.body !== undefined
        ? typeof opts.body === "string"
          ? opts.body
          : JSON.stringify(opts.body)
        : "";
    return {
      url: url.toString(),
      method: opts.method ?? "GET",
      headers,
      nextUrl: Object.assign(new URL(url.toString()), {
        clone() {
          return new URL(url.toString());
        },
      }),
      async json() {
        return JSON.parse(bodyText);
      },
      async text() {
        return bodyText;
      },
    };
  }

  return { NextResponse: MockNextResponse, makeNextRequest };
}

// In-memory Supabase query mock supporting events, event_speakers, event_session_groups,
// event_sessions, surveys, survey_questions, survey_responses.
function createPortalMockService(initial) {
  const tables = {
    events: [...(initial.events ?? [])],
    event_speakers: [...(initial.event_speakers ?? [])],
    event_session_groups: [...(initial.event_session_groups ?? [])],
    event_sessions: [...(initial.event_sessions ?? [])],
    surveys: [...(initial.surveys ?? [])],
    survey_questions: [...(initial.survey_questions ?? [])],
    survey_responses: [...(initial.survey_responses ?? [])],
    admin_members: [...(initial.admin_members ?? [])],
    event_members: [...(initial.event_members ?? [])],
  };
  let idSeq = 100;
  const nextUuid = () => {
    idSeq += 1;
    return `99999999-9999-4999-8999-${String(idSeq).padStart(12, "0")}`;
  };

  const applyFilters = (rows, ops) => {
    let result = [...rows];
    for (const op of ops) {
      if (op.type === "eq") result = result.filter((r) => r[op.col] === op.val);
      else if (op.type === "neq") result = result.filter((r) => r[op.col] !== op.val);
      else if (op.type === "in") result = result.filter((r) => op.vals.includes(r[op.col]));
      else if (op.type === "gt") result = result.filter((r) => String(r[op.col]) > String(op.val));
      else if (op.type === "like") {
        const prefix = String(op.val).replace(/%$/, "");
        result = result.filter((r) => typeof r[op.col] === "string" && r[op.col].startsWith(prefix));
      } else if (op.type === "ilike") {
        const target = String(op.val).toLowerCase();
        result = result.filter((r) => typeof r[op.col] === "string" && r[op.col].toLowerCase() === target);
      }
    }
    return result;
  };

  const service = {
    tables,
    from(tableName) {
      if (!Object.hasOwn(tables, tableName)) {
        throw new Error(`Unexpected table ${tableName}`);
      }
      return {
        select(_cols, opts) {
          const ops = [];
          const orders = [];
          let limitVal = null;
          const run = () => {
            let rows = applyFilters(tables[tableName], ops);
            if (orders.length > 0) {
              rows.sort((a, b) => {
                for (const { col, ascending } of orders) {
                  const av = a[col] ?? "";
                  const bv = b[col] ?? "";
                  const cmp = String(av).localeCompare(String(bv));
                  if (cmp !== 0) return ascending ? cmp : -cmp;
                }
                return 0;
              });
            }
            const count = rows.length;
            if (limitVal !== null) rows = rows.slice(0, limitVal);
            return opts?.head ? { data: null, count, error: null } : { data: rows, count, error: null };
          };
          const chain = {
            eq(col, val) { ops.push({ type: "eq", col, val }); return chain; },
            neq(col, val) { ops.push({ type: "neq", col, val }); return chain; },
            in(col, vals) { ops.push({ type: "in", col, vals }); return chain; },
            gt(col, val) { ops.push({ type: "gt", col, val }); return chain; },
            like(col, val) { ops.push({ type: "like", col, val }); return chain; },
            ilike(col, val) { ops.push({ type: "ilike", col, val }); return chain; },
            order(col, cfg) { orders.push({ col, ascending: cfg?.ascending !== false }); return chain; },
            limit(n) { limitVal = n; return chain; },
            maybeSingle: async () => {
              const res = run();
              return { data: res.data?.[0] ?? null, error: null };
            },
            single: async () => {
              const res = run();
              return res.data?.[0]
                ? { data: res.data[0], error: null }
                : { data: null, error: { message: "not found" } };
            },
            then(resolve, reject) {
              return Promise.resolve(run()).then(resolve, reject);
            },
          };
          return chain;
        },
        insert(payload) {
          const list = Array.isArray(payload) ? payload : [payload];
          const inserted = list.map((item) => {
            const row = {
              id: item.id || nextUuid(),
              created_at: new Date().toISOString(),
              ...item,
            };
            tables[tableName].push(row);
            return row;
          });
          return {
            select() {
              return {
                single: async () => ({ data: inserted[0], error: null }),
                then(resolve, reject) {
                  return Promise.resolve({ data: inserted, error: null }).then(resolve, reject);
                },
              };
            },
            then(resolve, reject) {
              return Promise.resolve({ data: inserted, error: null }).then(resolve, reject);
            },
          };
        },
        upsert(payload, opts) {
          const list = Array.isArray(payload) ? payload : [payload];
          const conflictCols = (opts?.onConflict || "id").split(",").map((c) => c.trim());
          const saved = list.map((item) => {
            const idx = tables[tableName].findIndex((row) =>
              conflictCols.every((c) => row[c] === item[c]),
            );
            if (idx >= 0) {
              tables[tableName][idx] = { ...tables[tableName][idx], ...item };
              return tables[tableName][idx];
            }
            const created = { id: item.id || nextUuid(), created_at: new Date().toISOString(), ...item };
            tables[tableName].push(created);
            return created;
          });
          return {
            select() {
              return Promise.resolve({ data: saved, error: null });
            },
          };
        },
        update(patch) {
          const ops = [];
          const applyUpdate = () => {
            const matched = applyFilters(tables[tableName], ops);
            const updated = matched.map((row) => {
              Object.assign(row, patch);
              return { ...row };
            });
            return updated;
          };
          const chain = {
            eq(col, val) { ops.push({ type: "eq", col, val }); return chain; },
            neq(col, val) { ops.push({ type: "neq", col, val }); return chain; },
            select() { return chain; },
            single: async () => {
              const rows = applyUpdate();
              return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: "not found" } };
            },
            maybeSingle: async () => {
              const rows = applyUpdate();
              return { data: rows[0] ?? null, error: null };
            },
            then(resolve, reject) {
              return Promise.resolve({ data: applyUpdate(), error: null }).then(resolve, reject);
            },
          };
          return chain;
        },
        delete() {
          const ops = [];
          const applyDelete = () => {
            const matched = applyFilters(tables[tableName], ops);
            const ids = new Set(matched.map((r) => r.id));
            tables[tableName] = tables[tableName].filter((r) => !ids.has(r.id));
            return matched;
          };
          const chain = {
            eq(col, val) { ops.push({ type: "eq", col, val }); return chain; },
            select() { return chain; },
            maybeSingle: async () => {
              const removed = applyDelete();
              return { data: removed[0] ?? null, error: null };
            },
            then(resolve, reject) {
              return Promise.resolve({ data: applyDelete(), error: null }).then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
  };
  return service;
}

// ─── 1. Defaults, Theme Presets & Config Sanitization ────────────────────────

test("buildDefaultHsccConfig, all 5 HSCC_THEME_PRESETS, and buildHsccSampleSeed produce clean generic defaults", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  assert.equal(hscc.HSCC_THEME_PRESET_LIST.length, 5);
  const expectedIds = ["botanical-green", "coastal-blue", "royal-navy", "crimson-gala", "ocean-teal"];
  assert.deepEqual(hscc.HSCC_THEME_PRESET_LIST.map((p) => p.id), expectedIds);

  // Botanical green matches HSCC's canonical palette
  const botanical = hscc.HSCC_THEME_PRESETS["botanical-green"].colors;
  assert.equal(botanical.pageBg, "#eef8df");
  assert.equal(botanical.navbarBg, "#8eca7d");
  assert.equal(botanical.primary, "#0b6b35");
  assert.equal(botanical.accentCrimson, "#ef2029");

  for (const presetId of expectedIds) {
    const cfg = hscc.buildDefaultHsccConfig({
      name: "Hội nghị Tim mạch Toàn quốc 2026",
      eventDate: "2026-10-10",
      eventEndDate: "2026-10-11",
      venueName: "Trung tâm Hội nghị Quốc gia",
      themePreset: presetId,
    });
    assert.equal(cfg.version, 1);
    assert.equal(cfg.themePreset, presetId);
    assert.equal(cfg.colors.primary, hscc.HSCC_THEME_PRESETS[presetId].colors.primary);
    assert.equal(cfg.navbar.leftLogoUrl, "");
    assert.equal(cfg.navbar.rightLogoUrl, "");
    assert.equal(cfg.hero.dateLabel, "10 - 11/10/2026");
  }

  const sample = hscc.buildHsccSampleSeed({
    name: "Hội nghị Nội khoa 2026",
    eventDate: "2026-11-20",
    eventEndDate: "2026-11-21",
  });
  assert.equal(sample.speakers.length, 6);
  assert.equal(sample.sessionGroups.length, 4);
  assert.ok(sample.sessions.length >= 12);
  // Ensure zero Cho Ray / HECCS hardcoded branding in sample seed
  const serialized = JSON.stringify(sample).toLowerCase();
  assert.equal(serialized.includes("chợ rẫy"), false);
  assert.equal(serialized.includes("heccs"), false);
});

test("sanitizeHsccConfig strips XSS URLs, guards hex colors, enforces sponsor/byte caps, and clamps dates", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  assert.equal(hscc.sanitizeHsccUrl("javascript:alert(1)"), "");
  assert.equal(hscc.sanitizeHsccUrl("data:text/html,<script>1</script>"), "");
  assert.equal(hscc.sanitizeHsccUrl("vbscript:msgbox(1)"), "");
  assert.equal(hscc.sanitizeHsccUrl("//evil.example/phish"), "");
  assert.equal(hscc.sanitizeHsccUrl("/dang-ky"), "/dang-ky");
  assert.equal(hscc.sanitizeHsccUrl("#schedule"), "#schedule");
  assert.equal(hscc.sanitizeHsccUrl("https://hoithao.example.vn/ky-yeu.pdf"), "https://hoithao.example.vn/ky-yeu.pdf");

  assert.equal(hscc.sanitizeHsccImageUrl("data:image/svg+xml,<svg onload=1>"), "");
  assert.equal(hscc.sanitizeHsccImageUrl("//cdn.evil.com/x.png"), "");
  assert.equal(hscc.sanitizeHsccImageUrl("/hscc/images/invite-bg.jpg"), "/hscc/images/invite-bg.jpg");

  const dirty = {
    themePreset: "royal-navy",
    colors: {
      primary: "red; background:url(javascript:alert(1))",
      accentCrimson: "#AA11BB",
    },
    navbar: {
      proceedingsUrl: "javascript:alert(1)",
      leftLogoUrl: "data:text/html,evil",
    },
    hero: {
      startDate: "2026-09-20",
      endDate: "2026-09-10", // earlier than startDate -> must clamp
      imageUrl: "javascript:void(0)",
    },
    registration: {
      mode: "external_url",
      externalUrl: "javascript:alert(2)",
    },
    sponsors: {
      items: Array.from({ length: 55 }, (_, i) => ({
        id: "dup",
        name: `Sponsor ${i + 1}`,
        logoUrl: i === 0 ? "javascript:alert(3)" : "https://cdn.example.vn/logo.png",
        websiteUrl: i === 0 ? "vbscript:evil" : "https://example.vn",
      })),
    },
  };

  const clean = hscc.sanitizeHsccConfig(dirty, { name: "Hội thảo Test" });
  assert.equal(clean.themePreset, "royal-navy");
  assert.equal(clean.colors.primary, hscc.HSCC_THEME_PRESETS["royal-navy"].colors.primary);
  assert.equal(clean.colors.accentCrimson, "#aa11bb");
  assert.equal(clean.navbar.proceedingsUrl, "");
  assert.equal(clean.navbar.leftLogoUrl, "");
  assert.equal(clean.hero.displayMode, "overlay");

  const kvCfg = hscc.sanitizeHsccConfig(
    {
      themePreset: "coastal-blue",
      hero: { displayMode: "kv_banner" },
      watchOnline: {
        enabled: true,
        label: "Xem online",
        url: "javascript:alert(1)",
        unavailableMessage: "Chương trình chưa diễn ra.",
      },
    },
    { name: "Hội nghị TMH 2027" },
  );
  assert.equal(kvCfg.themePreset, "coastal-blue");
  assert.equal(kvCfg.hero.displayMode, "kv_banner");
  assert.equal(kvCfg.watchOnline?.enabled, true);
  assert.equal(kvCfg.watchOnline?.url, "");
  assert.equal(kvCfg.watchOnline?.unavailableMessage, "Chương trình chưa diễn ra.");
  assert.equal(clean.hero.endDate, "2026-09-20");
  assert.equal(clean.registration.externalUrl, "");
  assert.equal(clean.sponsors.items.length, hscc.MAX_HSCC_SPONSORS);
  assert.equal(clean.sponsors.items[0].logoUrl, "");
  assert.equal(clean.sponsors.items[0].websiteUrl, undefined);
  assert.equal(new Set(clean.sponsors.items.map((s) => s.id)).size, hscc.MAX_HSCC_SPONSORS);

  assert.equal(hscc.validateHsccConfigSize(clean).ok, true);
  assert.equal(hscc.slugifySpeakerName("PGS.TS.BS. Đặng Minh Đức"), "pgs-ts-bs-dang-minh-duc");
});

test("registration.headerCard defaults cleanly for legacy configs and sanitizes custom layout, colors, banner, and badges", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  // Legacy config without headerCard inherits exact classic defaults
  const legacy = hscc.sanitizeHsccConfig(
    {
      registration: {
        sectionTitle: "Đăng ký Hội nghị TMH 2027",
      },
    },
    { name: "Hội nghị TMH 2027" },
  );
  assert.equal(legacy.registration.headerCard.visible, true);
  assert.equal(legacy.registration.headerCard.layout, "classic");
  assert.equal(legacy.registration.headerCard.align, "left");
  assert.equal(legacy.registration.headerCard.showDate, true);
  assert.equal(legacy.registration.headerCard.showVenue, true);
  assert.equal(legacy.registration.headerCard.showBackButton, true);
  assert.equal(legacy.registration.headerCard.backButtonLabel, "Về trang hội nghị");
  assert.deepEqual(legacy.registration.headerCard.customBadges, []);

  // Dirty headerCard input is strictly sanitized
  const dirty = hscc.sanitizeHsccConfig(
    {
      registration: {
        headerCard: {
          visible: true,
          layout: "hacked_layout",
          bannerImageUrl: "javascript:alert(1)",
          bannerHeight: "giant",
          align: "justify",
          showAccentBar: true,
          bgColor: "#F0FDF4",
          bgGradientTo: "not-a-color",
          titleColor: "#14532D",
          overlayOpacity: 999,
          showEyebrow: false,
          eyebrow: "  Hội nghị 2027  ",
          title: "  Tiêu đề riêng /dang-ky  ",
          noticeText: "  Lưu ý quan trọng\r\nDòng 2  ",
          showDate: false,
          customDateLabel: "06/03/2027",
          showBackButton: true,
          backButtonLabel: "  ",
          customBadges: Array.from({ length: 12 }, (_, i) => ({
            id: "same-id",
            icon: i === 0 ? "award" : "invalid_icon",
            text: i === 1 ? "   " : `Thẻ ${i + 1}`,
            href: i === 0 ? "javascript:alert(9)" : "https://example.vn/cme",
          })),
        },
      },
    },
    { name: "Hội nghị TMH 2027" },
  );

  const hc = dirty.registration.headerCard;
  assert.equal(hc.layout, "classic");
  assert.equal(hc.bannerImageUrl, "");
  assert.equal(hc.bannerHeight, "medium");
  assert.equal(hc.align, "left");
  assert.equal(hc.showAccentBar, true);
  assert.equal(hc.bgColor, "#f0fdf4");
  assert.equal(hc.bgGradientTo, "");
  assert.equal(hc.titleColor, "#14532d");
  assert.equal(hc.overlayOpacity, 85);
  assert.equal(hc.showEyebrow, false);
  assert.equal(hc.eyebrow, "Hội nghị 2027");
  assert.equal(hc.title, "Tiêu đề riêng /dang-ky");
  assert.equal(hc.noticeText, "Lưu ý quan trọng\nDòng 2");
  assert.equal(hc.showDate, false);
  assert.equal(hc.backButtonLabel, "Về trang hội nghị");
  assert.equal(hc.customBadges.length, hscc.MAX_HSCC_REGISTER_CARD_BADGES);
  assert.equal(hc.customBadges[0].icon, "award");
  assert.equal(hc.customBadges[0].href, undefined);
  assert.equal(hc.customBadges[1].icon, "info");
  assert.equal(hc.customBadges[1].href, "https://example.vn/cme");
  assert.equal(new Set(hc.customBadges.map((b) => b.id)).size, hscc.MAX_HSCC_REGISTER_CARD_BADGES);

  // Valid banner_top / cover_overlay / banner_only + multiline title + custom pill ordering round-trip
  const valid = hscc.sanitizeHsccConfig(
    {
      registration: {
        headerCard: {
          layout: "cover_overlay",
          bannerImageUrl: "https://cdn.example.vn/banner.webp",
          bannerHeight: "auto",
          align: "center",
          overlayOpacity: 10,
          title: "ĐĂNG KÝ HỘI NGHỊ THƯỜNG NIÊN\r\nHỘI TMH TP.HCM 2027",
          pillsPosition: "above_subtitle",
          pillsLayout: "compact_row",
          customBadges: [{ id: "cme1", icon: "award", text: "Cấp 4 tiết CME" }],
          pillOrder: ["venue", "badge:cme1", "date", "invalid_key", "venue"],
        },
      },
    },
    { name: "Hội nghị TMH 2027" },
  );
  assert.equal(valid.registration.headerCard.layout, "cover_overlay");
  assert.equal(valid.registration.headerCard.bannerImageUrl, "https://cdn.example.vn/banner.webp");
  assert.equal(valid.registration.headerCard.bannerHeight, "auto");
  assert.equal(valid.registration.headerCard.align, "center");
  assert.equal(valid.registration.headerCard.overlayOpacity, 20);
  assert.equal(
    valid.registration.headerCard.title,
    "ĐĂNG KÝ HỘI NGHỊ THƯỜNG NIÊN\nHỘI TMH TP.HCM 2027",
  );
  assert.equal(valid.registration.headerCard.pillsPosition, "above_subtitle");
  assert.equal(valid.registration.headerCard.pillsLayout, "compact_row");
  assert.deepEqual(valid.registration.headerCard.pillOrder, [
    "venue",
    "badge:cme1",
    "date",
    "hotline",
    "email",
  ]);
});

// ─── 2. Program Ranking, Overview Multi-Track Grouping & Search Helpers ──────

test("program.ts ranks sessions faithfully, groups parallel overview tracks, and normalizes Vietnamese search", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  assert.equal(hscc.normalizeSearchText("Đặng Thị Ánh Tuyết — Hồi sức"), "dang thi anh tuyet — hoi suc");

  const ranked = [
    { label: "Phiên E-Poster", hall: "Phiên E-Poster" },
    { label: "Hội trường 2", hall: "Hội trường 2" },
    { label: "Phiên 2A: Hô hấp", hall: "Hội trường 1" },
    { label: "Phiên 1B: Cấp cứu", hall: "Hội trường 2" },
    { label: "Phiên 1A: ICU", hall: "Hội trường 1" },
    { label: "Phiên toàn thể", hall: "Phiên toàn thể" },
    { label: "Lễ Khai mạc", hall: "Hội trường lớn" },
    { label: "Tiền hội nghị", hall: "Tiền hội nghị" },
  ].sort((a, b) => hscc.programRank(a) - hscc.programRank(b));

  assert.deepEqual(
    ranked.map((r) => r.label),
    [
      "Tiền hội nghị",
      "Lễ Khai mạc",
      "Phiên toàn thể",
      "Phiên 1A: ICU",
      "Phiên 1B: Cấp cứu",
      "Phiên 2A: Hô hấp",
      "Hội trường 2",
      "Phiên E-Poster",
    ],
  );

  const overview = hscc.groupOverviewByDateAndSlot([
    { id: "o1", eventId: "e1", title: "Khai mạc", time: "08:00 - 08:30", sessionDate: "2026-08-22", hallName: hscc.OVERVIEW_HALL_NAME, speakerId: null, groupId: null, posterSession: null, sortOrder: 1 },
    { id: "o2", eventId: "e1", title: "Phiên 1A (Hội trường 1)", time: "10:30 - 12:00", sessionDate: "2026-08-22", hallName: hscc.OVERVIEW_HALL_NAME, speakerId: null, groupId: null, posterSession: null, sortOrder: 2 },
    { id: "o3", eventId: "e1", title: "Phiên 1B (Hội trường 2)", time: "10:30 - 12:00", sessionDate: "2026-08-22", hallName: hscc.OVERVIEW_HALL_NAME, speakerId: null, groupId: null, posterSession: null, sortOrder: 3 },
    { id: "d1", eventId: "e1", title: "Ignored detail talk", time: "10:30 - 11:00", sessionDate: "2026-08-22", hallName: "Hội trường 1", speakerId: null, groupId: null, posterSession: null, sortOrder: 1 },
  ]);
  assert.equal(overview.length, 1);
  assert.equal(overview[0].groups.length, 2);
  assert.equal(overview[0].groups[1].time, "10:30 - 12:00");
  assert.equal(overview[0].groups[1].sessions.length, 2);

  const sp1 = { id: "sp-1", eventId: "e1", slug: "bs-a", name: "BS. A", title: "Trưởng khoa", hospital: "BV Trung ương", avatarUrl: "", bio: "", showOnLanding: true, sortOrder: 1 };
  const grp1 = { id: "g-1", eventId: "e1", name: "Phiên 1A", sessionDate: "2026-08-22", hallName: "Hội trường 1", time: "10:30 - 12:00", chairIds: ["sp-1"], sortOrder: 1 };
  const s1 = { id: "s-1", eventId: "e1", title: "Bài báo cáo 1", time: "10:30 - 11:00", sessionDate: "2026-08-22", hallName: "Hội trường 1", speakerId: "sp-1", groupId: "g-1", posterSession: null, sortOrder: 1 };
  const tabs = hscc.buildProgramTabs([s1], [grp1], new Map([[sp1.id, sp1]]));
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].chairs[0].name, "BS. A");
  assert.equal(tabs[0].sessions[0].speaker.name, "BS. A");

  const rolesMap = hscc.buildSpeakerRolesMap([sp1], [s1], [grp1]);
  assert.equal(rolesMap.get("sp-1").isReporter, true);
  assert.equal(rolesMap.get("sp-1").chairedGroups.length, 1);
  assert.ok(hscc.formatVietnamDateHeading("2026-08-22").includes("22/08/2026"));
});

// ─── 3. Custom-Domain Sub-Path Rewrites in src/proxy.ts ──────────────────────

test("src/proxy.ts rewrites /dang-ky and /speaker/:id on custom domains while blocking unknown sub-paths", async () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@/lib/server/event-domain-cache": {
      async resolvePublishedEventDomain(host) {
        return host === "hoithao.hscc.vn" ? { eventId: "evt-hscc", slug: "hscc-2026" } : null;
      },
    },
  });

  try {
    const { proxy, config } = load("src/proxy.ts");

    // Verify Next.js proxy matcher skips /hscc/* static assets and .otf fonts on custom domains
    const matcherPattern = config.matcher[0];
    assert.ok(matcherPattern.includes("hscc/"), "proxy matcher must exclude hscc/ assets");
    assert.ok(matcherPattern.includes("otf"), "proxy matcher must exclude .otf fonts");
    const matcherRe = new RegExp(`^${matcherPattern}$`);
    assert.equal(matcherRe.test("/hscc/fonts/SamsungInterFace-ExtraBold.otf"), false);
    assert.equal(matcherRe.test("/hscc/images/invite-bg.jpg"), false);
    assert.equal(matcherRe.test("/custom.otf"), false);
    assert.equal(matcherRe.test("/dang-ky"), true);
    assert.equal(matcherRe.test("/speaker/pgs-ts-bs-nguyen-minh-tuan"), true);

    const dangKyRes = await proxy(
      makeNextRequest("https://hoithao.hscc.vn/dang-ky?ref=zalo", { headers: { host: "hoithao.hscc.vn" } }),
    );
    assert.equal(dangKyRes._kind, "rewrite");
    assert.equal(dangKyRes._target, "https://hoithao.hscc.vn/e/hscc-2026/dang-ky?ref=zalo");
    assert.equal(dangKyRes._requestHeaders.get("x-event-custom-domain"), "hoithao.hscc.vn");
    assert.equal(dangKyRes._requestHeaders.get("x-event-slug"), "hscc-2026");

    const speakerRes = await proxy(
      makeNextRequest("https://hoithao.hscc.vn/speaker/pgs-ts-bs-nguyen-minh-tuan", {
        headers: { host: "hoithao.hscc.vn" },
      }),
    );
    assert.equal(speakerRes._kind, "rewrite");
    assert.equal(
      speakerRes._target,
      "https://hoithao.hscc.vn/e/hscc-2026/speaker/pgs-ts-bs-nguyen-minh-tuan",
    );
    assert.equal(speakerRes._requestHeaders.get("x-event-slug"), "hscc-2026");

    // Nested, malformed, or unknown sub-paths still rewrite cleanly to domain-not-found
    for (const badPath of ["/unknown", "/speaker/a/b", "/speaker/bad%20chars", "/dang-ky/extra"]) {
      const badRes = await proxy(
        makeNextRequest(`https://hoithao.hscc.vn${badPath}`, { headers: { host: "hoithao.hscc.vn" } }),
      );
      assert.equal(badRes._kind, "rewrite", `Expected rewrite for ${badPath}`);
      assert.ok(badRes._target.endsWith("/e/domain-not-found"), `Expected 404 rewrite for ${badPath}`);
    }

    // Path traversal /speaker/../admin normalizes to /admin and redirects safely to primary host
    const traversalRes = await proxy(
      makeNextRequest("https://hoithao.hscc.vn/speaker/../admin", { headers: { host: "hoithao.hscc.vn" } }),
    );
    assert.equal(traversalRes._kind, "redirect");
    assert.equal(traversalRes._target, "https://app.isolution.vn/admin");

    // Existing /register and /admin isolation preserved
    const regShortcut = await proxy(
      makeNextRequest("https://hoithao.hscc.vn/register", { headers: { host: "hoithao.hscc.vn" } }),
    );
    assert.equal(regShortcut._kind, "redirect");
    assert.equal(regShortcut._target, "https://hoithao.hscc.vn/#dang-ky");

    const adminRedirect = await proxy(
      makeNextRequest("https://hoithao.hscc.vn/admin/events", { headers: { host: "hoithao.hscc.vn" } }),
    );
    assert.equal(adminRedirect._kind, "redirect");
    assert.equal(adminRedirect._target, "https://app.isolution.vn/admin/events");
  } finally {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }
});

// ─── 4. Portal APIs: Draft/Publish, Seed, Speakers, Groups, Sessions, CSV ────

test("Portal APIs enforce draft/published isolation, 409 STALE_REVISION, idempotent seed, 409 SPEAKER_IN_USE, cross-event guards, smart auto-create, and formula-safe CSV", async () => {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-service-secret";

  const EVENT_A = "11111111-1111-4111-8111-111111111111";
  const EVENT_B = "22222222-2222-4222-8222-222222222222";
  const SURVEY_A = "33333333-3333-4333-8333-333333333333";
  const Q_NAME = "44444444-4444-4444-8444-444444444401";
  const Q_UNIT = "44444444-4444-4444-8444-444444444402";
  const SP_OTHER = "55555555-5555-4555-8555-555555555555";

  const mockService = createPortalMockService({
    events: [
      {
        id: EVENT_A,
        name: "Hội nghị HSCC Demo 2026",
        description: "Mô tả mẫu",
        event_date: "2026-08-21",
        event_end_date: "2026-08-22",
        venue_name: "Indochine Palace",
        slug: "hscc-demo-2026",
        custom_domain: null,
        portal_mode: "hscc",
        landing_enabled: true,
        landing_status: "draft",
        hscc_config: {},
        hscc_published_config: null,
        primary_survey_id: SURVEY_A,
        form_ids: [SURVEY_A],
        landing_published_at: null,
        landing_updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: EVENT_B,
        name: "Sự kiện Khác",
        slug: "su-kien-khac",
        portal_mode: "hscc",
        landing_enabled: true,
        landing_status: "draft",
        hscc_config: {},
        hscc_published_config: null,
        form_ids: [],
      },
    ],
    event_speakers: [
      {
        id: SP_OTHER,
        event_id: EVENT_B,
        slug: "dien-gia-khac",
        name: "Diễn giả sự kiện B",
        title: "BS",
        hospital: "BV B",
        avatar_url: "",
        bio: "",
        show_on_landing: true,
        sort_order: 1,
      },
    ],
    surveys: [
      {
        id: SURVEY_A,
        title: "Form đăng ký HSCC Demo",
        form_type: "registration",
        is_closed: false,
        payment_config: { enabled: true, amount: 500000 },
        checkin_theme: null,
      },
    ],
    survey_questions: [
      { id: Q_NAME, survey_id: SURVEY_A, position: 0, type: "text", text: "Họ và tên", options: null, required: true, is_hall_selector: false },
      { id: Q_UNIT, survey_id: SURVEY_A, position: 1, type: "text", text: "Đơn vị công tác", options: null, required: false, is_hall_selector: false },
    ],
    survey_responses: [
      {
        id: "77777777-7777-4777-8777-777777777701",
        survey_id: SURVEY_A,
        answers: { [Q_NAME]: "=CMD|' /C calc'!A0", [Q_UNIT]: "+BV Trung ương" },
        email: "formula@test.vn",
        submitted_at: "2026-05-01T09:00:00Z",
        checked_in: true,
        checked_in_at: "2026-05-01T10:00:00Z",
        payment_status: "paid",
        payment_amount: 500000,
      },
    ],
  });

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const revalidated = [];
  let currentAuth = { userId: "u-admin", email: "admin@isolution.vn", role: "admin" };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "next/cache": { revalidatePath: (p) => revalidated.push(p) },
    "@/lib/server/admin-api": {
      async authorizeAdminApi(_req, writable) {
        if (writable && currentAuth.role === "viewer") {
          return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
        }
        return { ...currentAuth, service: mockService };
      },
      async authorizeEventPortalApi(_req, _eventId, capability = "read") {
        const canWrite = currentAuth.role === "owner" || currentAuth.role === "admin";
        if (capability !== "read" && !canWrite) {
          return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
        }
        return {
          userId: currentAuth.userId,
          email: currentAuth.email,
          globalRole: currentAuth.role,
          eventRole: currentAuth.role,
          isGlobalAdmin: true,
          canWriteContent: canWrite,
          canManageFormsPayos: canWrite,
          canReconcilePayments: canWrite,
          canManageMembers: currentAuth.role === "owner",
          service: mockService,
        };
      },
    },
  });

  try {
    const portalRoute = load("src/app/api/admin/events/[id]/portal/route.ts");
    const seedRoute = load("src/app/api/admin/events/[id]/portal/seed/route.ts");
    const speakersRoute = load("src/app/api/admin/events/[id]/portal/speakers/route.ts");
    const groupsRoute = load("src/app/api/admin/events/[id]/portal/session-groups/route.ts");
    const sessionsRoute = load("src/app/api/admin/events/[id]/portal/sessions/route.ts");
    const regsRoute = load("src/app/api/admin/events/[id]/portal/registrations/route.ts");

    const ctxA = { params: Promise.resolve({ id: EVENT_A }) };

    // 1. Viewer GET succeeds; Viewer PATCH blocked 403
    currentAuth = { userId: "u-view", email: "viewer@isolution.vn", role: "viewer" };
    const vGet = await portalRoute.GET(makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`), ctxA);
    assert.equal(vGet.status, 200);
    const vPatch = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: { action: "publish" },
      }),
      ctxA,
    );
    assert.equal(vPatch.status, 403);

    // 2. Admin publishes HSCC portal -> sets hscc_published_config & revalidates /e/hscc-demo-2026 + /dang-ky
    currentAuth = { userId: "u-admin", email: "admin@isolution.vn", role: "admin" };
    const initialGet = await (await portalRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`),
      ctxA,
    )).json();
    assert.equal(initialGet.ok, true);
    assert.equal(initialGet.stats.totalRegistrations, 1);
    assert.equal(initialGet.stats.revenue, 500000);

    const pubRes = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: { action: "publish", config: initialGet.draftConfig },
      }),
      ctxA,
    );
    const pubJson = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.equal(pubJson.event.landing_status, "published");
    assert.equal(pubJson.hasUnpublishedChanges, false);
    assert.ok(revalidated.includes("/e/hscc-demo-2026"));
    assert.ok(revalidated.includes("/e/hscc-demo-2026/dang-ky"));

    const liveEyebrow = pubJson.publishedConfig.hero.eyebrow;

    // 3. Draft edit keeps publishedConfig isolated
    const editedCfg = {
      ...pubJson.draftConfig,
      hero: { ...pubJson.draftConfig.hero, eyebrow: "Bản nháp đang sửa" },
    };
    const draftRes = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: {
          action: "save_draft",
          config: editedCfg,
          expected_updated_at: pubJson.event.landing_updated_at,
        },
      }),
      ctxA,
    );
    const draftJson = await draftRes.json();
    assert.equal(draftRes.status, 200);
    assert.equal(draftJson.hasUnpublishedChanges, true);
    assert.equal(draftJson.draftConfig.hero.eyebrow, "Bản nháp đang sửa");
    assert.equal(draftJson.publishedConfig.hero.eyebrow, liveEyebrow);

    // 4. Stale expected_updated_at returns 409 STALE_REVISION
    const staleRes = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: { action: "save_draft", config: editedCfg, expected_updated_at: "2020-01-01T00:00:00.000Z" },
      }),
      ctxA,
    );
    assert.equal(staleRes.status, 409);
    assert.equal((await staleRes.json()).code, "STALE_REVISION");

    // 5. Idempotent sample seed
    const seed1 = await (await seedRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/seed`, { method: "POST", body: {} }),
      ctxA,
    )).json();
    assert.equal(seed1.ok, true);
    assert.equal(seed1.seeded, true);
    assert.equal(seed1.speakersCount, 6);
    assert.equal(seed1.groupsCount, 4);

    const seed2 = await (await seedRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/seed`, { method: "POST", body: {} }),
      ctxA,
    )).json();
    assert.equal(seed2.ok, true);
    assert.equal(seed2.seeded, false);

    // 6. Cross-event chair_ids rejected 400 on session-groups
    const crossChairRes = await groupsRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/session-groups`, {
        method: "POST",
        body: { name: "Phiên Test", hallName: "Hội trường 1", sessionDate: "2026-08-22", chairIds: [SP_OTHER] },
      }),
      ctxA,
    );
    assert.equal(crossChairRes.status, 400);

    // 7. Smart auto-create speaker & group in POST /sessions
    const smartRes = await sessionsRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/sessions`, {
        method: "POST",
        body: {
          title: "Bài báo cáo tự tạo diễn giả & phiên",
          time: "14:00 - 14:30",
          sessionDate: "2026-08-22",
          hallName: "Hội trường 3",
          newSpeakerName: "BS. Tự Tạo Mới",
          newGroupName: "Phiên 3A: Tự Tạo",
        },
      }),
      ctxA,
    );
    const smartJson = await smartRes.json();
    assert.equal(smartRes.status, 200);
    assert.ok(smartJson.createdSpeaker?.id);
    assert.ok(smartJson.createdGroup?.id);
    assert.equal(smartJson.session.speakerId, smartJson.createdSpeaker.id);
    assert.equal(smartJson.session.groupId, smartJson.createdGroup.id);

    // 8. Deleting a speaker still assigned to a talk returns 409 SPEAKER_IN_USE
    const delInUse = await speakersRoute.DELETE(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/speakers?id=${smartJson.createdSpeaker.id}`, {
        method: "DELETE",
      }),
      ctxA,
    );
    assert.equal(delInUse.status, 409);
    assert.equal((await delInUse.json()).code, "SPEAKER_IN_USE");

    // Unlink talk then delete speaker cleanly
    await sessionsRoute.DELETE(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/sessions?id=${smartJson.session.id}`, {
        method: "DELETE",
      }),
      ctxA,
    );
    const delOk = await speakersRoute.DELETE(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/speakers?id=${smartJson.createdSpeaker.id}`, {
        method: "DELETE",
      }),
      ctxA,
    );
    assert.equal(delOk.status, 200);

    // 9. Registrations CSV export includes UTF-8 BOM, accounting headers & neutralizes formula injection
    const csvRes = await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/registrations?format=csv`),
      ctxA,
    );
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get("content-type").includes("text/csv"));
    const csvText = await csvRes.text();
    assert.equal(csvText.charCodeAt(0), 0xfeff, "CSV must begin with UTF-8 BOM");
    const headerLine = csvText.slice(1).split("\r\n")[0];
    for (const h of [
      "Trạng thái thanh toán",
      "Số tiền (VNĐ)",
      "Mã đơn PayOS",
      "Mã tham chiếu ngân hàng (FT)",
      "Tên tài khoản chuyển",
      "Ngân hàng chuyển",
      "Số TK chuyển",
      "Thời gian GD ngân hàng",
      "Thời điểm ghi nhận",
    ]) {
      assert.ok(headerLine.includes(`"${h}"`), `CSV header missing accounting column: ${h}`);
    }
    assert.ok(csvText.includes(`"'=CMD|' /C calc'!A0"`), "Leading '=' formula must be neutralized with quote");
    assert.ok(csvText.includes(`"'+BV Trung ương"`), "Leading '+' formula must be neutralized with quote");
  } finally {
    if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSite;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ─── 5. Portal Registrations Reconciliation & Full Accounting API/CSV ────────

test("Portal registrations exposes payer fields/fallback/search/filter and POST /reconcile enforces auth, pending->paid, and paid backfill", async () => {
  const prevEnv = {
    site: process.env.NEXT_PUBLIC_SITE_URL,
    cid: process.env.PAYOS_CLIENT_ID,
    akey: process.env.PAYOS_API_KEY,
    ckey: process.env.PAYOS_CHECKSUM_KEY,
  };
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.PAYOS_CLIENT_ID = "cid";
  process.env.PAYOS_API_KEY = "akey";
  process.env.PAYOS_CHECKSUM_KEY = "ckey";

  const EVENT_ID = "11111111-1111-4111-8111-111111111199";
  const SURVEY_ID = "33333333-3333-4333-8333-333333333399";
  const Q_NAME = "44444444-4444-4444-8444-444444444499";
  const RESP_PAID_RAW = "77777777-7777-4777-8777-777777777711";
  const RESP_PAID_MISSING = "77777777-7777-4777-8777-777777777712";
  const RESP_PENDING_OK = "77777777-7777-4777-8777-777777777713";
  const RESP_PENDING_CANCEL = "77777777-7777-4777-8777-777777777714";
  const RESP_PENDING_UNDERPAID = "77777777-7777-4777-8777-777777777715";
  const ORIGINAL_PAID_AT = "2026-08-20T07:00:00.000Z";

  const mockService = createPortalMockService({
    events: [
      {
        id: EVENT_ID,
        name: "Hội nghị Đối soát PayOS 2026",
        slug: "doi-soat-payos-2026",
        primary_survey_id: SURVEY_ID,
        form_ids: [SURVEY_ID],
      },
    ],
    surveys: [
      {
        id: SURVEY_ID,
        title: "Form đăng ký có thu phí",
        form_type: "registration",
        is_closed: false,
        payment_config: { enabled: true, amount: 500_000 },
        checkin_theme: null,
      },
    ],
    survey_questions: [
      { id: Q_NAME, survey_id: SURVEY_ID, position: 0, type: "text", text: "Họ và tên", options: null, required: true, is_hall_selector: false },
    ],
    survey_responses: [
      {
        // Paid row whose DB payer columns are null, but payment_raw has webhook details (fallback test!)
        id: RESP_PAID_RAW,
        survey_id: SURVEY_ID,
        answers: { [Q_NAME]: "BS. Trần Hữu Nghị" },
        email: "nghi@bv.vn",
        submitted_at: "2026-08-20T06:00:00Z",
        checked_in: false,
        payment_status: "paid",
        payment_amount: 500_000,
        payment_order_code: 900101,
        payment_reference: null,
        payment_payer_name: null,
        payment_payer_bank: null,
        payment_payer_account: null,
        payment_transaction_datetime: null,
        payment_raw: {
          success: true,
          data: {
            reference: "FT-RAW-101",
            counterAccountName: "TRAN HUU NGHI",
            counterAccountBankName: "Vietcombank",
            counterAccountNumber: "001100999",
            transactionDateTime: "2026-08-20 13:05:00",
          },
        },
        paid_at: "2026-08-20T06:05:00Z",
      },
      {
        // Paid row missing payer info AND empty payment_raw -> needs PayOS backfill
        id: RESP_PAID_MISSING,
        survey_id: SURVEY_ID,
        answers: { [Q_NAME]: "BS. Lê Minh Châu" },
        email: "chau@bv.vn",
        submitted_at: "2026-08-20T06:50:00Z",
        checked_in: false,
        payment_status: "paid",
        payment_amount: 500_000,
        payment_order_code: 900102,
        payment_reference: null,
        payment_payer_name: null,
        payment_payer_bank: null,
        payment_payer_account: null,
        payment_transaction_datetime: null,
        payment_raw: null,
        paid_at: ORIGINAL_PAID_AT,
      },
      {
        // Pending row that actually settled on PayOS -> should transition to paid + email
        id: RESP_PENDING_OK,
        survey_id: SURVEY_ID,
        answers: { [Q_NAME]: "BS. Nguyễn Quốc Bảo" },
        email: "bao@bv.vn",
        submitted_at: "2026-08-21T08:00:00Z",
        checked_in: false,
        payment_status: "pending",
        payment_amount: 500_000,
        payment_order_code: 900103,
        paid_at: null,
      },
      {
        // Pending row cancelled on PayOS -> should update status to cancelled
        id: RESP_PENDING_CANCEL,
        survey_id: SURVEY_ID,
        answers: { [Q_NAME]: "BS. Phạm Văn Hủy" },
        email: "huy@bv.vn",
        submitted_at: "2026-08-21T08:05:00Z",
        checked_in: false,
        payment_status: "pending",
        payment_amount: 500_000,
        payment_order_code: 900104,
        paid_at: null,
      },
      {
        // Pending row underpaid on PayOS -> must stay pending (unchanged)
        id: RESP_PENDING_UNDERPAID,
        survey_id: SURVEY_ID,
        answers: { [Q_NAME]: "BS. Đặng Thiếu Tiền" },
        email: "thieu@bv.vn",
        submitted_at: "2026-08-21T08:10:00Z",
        checked_in: false,
        payment_status: "pending",
        payment_amount: 500_000,
        payment_order_code: 900105,
        paid_at: null,
      },
    ],
  });

  const payosOrders = {
    900101: {
      orderCode: 900101,
      amount: 500_000,
      amountPaid: 500_000,
      status: "PAID",
      transactions: [{
        reference: "FT-RAW-101",
        amount: 500_000,
        description: "CME-900101",
        transactionDateTime: "2026-08-20 13:05:00",
        counterAccountBankName: "Vietcombank",
        counterAccountName: "TRAN HUU NGHI",
        counterAccountNumber: "001100999",
      }],
    },
    900102: {
      orderCode: 900102,
      amount: 500_000,
      amountPaid: 500_000,
      status: "PAID",
      transactions: [{
        reference: "FT-BACKFILL-102",
        amount: 500_000,
        description: "CME-900102",
        transactionDateTime: "2026-08-20 14:00:00",
        counterAccountBankName: "ACB",
        counterAccountName: "LE MINH CHAU",
        counterAccountNumber: "66778899",
      }],
    },
    900103: {
      orderCode: 900103,
      amount: 500_000,
      amountPaid: 500_000,
      status: "PAID",
      transactions: [{
        reference: "FT-NEW-103",
        amount: 500_000,
        description: "CME-900103",
        transactionDateTime: "2026-08-21 15:01:00",
        counterAccountBankName: "Techcombank",
        counterAccountName: "NGUYEN QUOC BAO",
        counterAccountNumber: "1903112233",
      }],
    },
    900104: {
      orderCode: 900104,
      amount: 500_000,
      amountPaid: 0,
      status: "CANCELLED",
      transactions: [],
    },
    900105: {
      orderCode: 900105,
      amount: 500_000,
      amountPaid: 100_000,
      status: "PAID",
      transactions: [{ reference: "FT-SHORT", amount: 100_000 }],
    },
  };

  const sentEmails = [];
  const { NextResponse, makeNextRequest } = createNextServerMock();
  let currentAuth = { userId: "u-admin", email: "admin@isolution.vn", role: "admin" };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.paymentRequests = {
            get: async (orderCode) => payosOrders[orderCode],
          };
        }
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
    "@/lib/server/admin-api": {
      async authorizeAdminApi(_req, writable) {
        if (writable && currentAuth.role === "viewer") {
          return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
        }
        return { ...currentAuth, service: mockService };
      },
      async authorizeEventPortalApi(_req, _eventId, capability = "read") {
        const canWrite = currentAuth.role === "owner" || currentAuth.role === "admin";
        if (capability !== "read" && !canWrite) {
          return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
        }
        return {
          userId: currentAuth.userId,
          email: currentAuth.email,
          globalRole: currentAuth.role,
          eventRole: currentAuth.role,
          isGlobalAdmin: true,
          canWriteContent: canWrite,
          canManageFormsPayos: canWrite,
          canReconcilePayments: canWrite,
          canManageMembers: currentAuth.role === "owner",
          service: mockService,
        };
      },
    },
  });

  try {
    const regsRoute = load("src/app/api/admin/events/[id]/portal/registrations/route.ts");
    const reconcileRoute = load("src/app/api/admin/events/[id]/portal/registrations/reconcile/route.ts");
    const ctx = { params: Promise.resolve({ id: EVENT_ID }) };

    // 1. GET registrations extracts payment_raw fallback, computes summary.paidWithPayerInfo, supports missing_payer_info & FT search
    const listBefore = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations`),
      ctx,
    )).json();
    assert.equal(listBefore.summary.paid, 2);
    assert.equal(listBefore.summary.paidWithPayerInfo, 1);
    const rawFallbackItem = listBefore.registrations.find((r) => r.id === RESP_PAID_RAW);
    assert.equal(rawFallbackItem.paymentReference, "FT-RAW-101");
    assert.equal(rawFallbackItem.paymentPayerName, "TRAN HUU NGHI");
    assert.equal(rawFallbackItem.paymentPayerBank, "Vietcombank");
    assert.equal(rawFallbackItem.paymentPayerAccount, "001100999");

    const missingFilter = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations?payment=missing_payer_info`),
      ctx,
    )).json();
    assert.deepEqual(missingFilter.registrations.map((r) => r.id), [RESP_PAID_MISSING]);

    const searchByFt = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations?q=FT-RAW-101`),
      ctx,
    )).json();
    assert.deepEqual(searchByFt.registrations.map((r) => r.id), [RESP_PAID_RAW]);

    // 2. Viewer is blocked 403 on POST /reconcile
    currentAuth = { userId: "u-view", email: "viewer@isolution.vn", role: "viewer" };
    const viewerRec = await reconcileRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations/reconcile`, {
        method: "POST",
        body: {},
      }),
      ctx,
    );
    assert.equal(viewerRec.status, 403);

    // 3. Admin bulk POST /reconcile transitions pending->paid (with email), updates cancelled, backfills paid rows (without re-email or touching paid_at)
    currentAuth = { userId: "u-admin", email: "admin@isolution.vn", role: "admin" };
    const bulkRes = await reconcileRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations/reconcile`, {
        method: "POST",
        body: {},
      }),
      ctx,
    );
    const bulkJson = await bulkRes.json();
    assert.equal(bulkRes.status, 200);
    assert.equal(bulkJson.ok, true);
    assert.equal(bulkJson.scanned, 5);
    assert.equal(bulkJson.transitionedToPaid, 1);
    assert.equal(bulkJson.backfilledPayerInfo, 2); // RESP_PAID_RAW (DB cols) + RESP_PAID_MISSING
    assert.equal(bulkJson.updatedStatus, 1); // RESP_PENDING_CANCEL -> cancelled
    assert.equal(bulkJson.unchanged, 1); // RESP_PENDING_UNDERPAID stayed pending
    assert.equal(bulkJson.failedCount, 0);

    // Only the newly transitioned pending->paid order received a check-in email!
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].responseId, RESP_PENDING_OK);

    const paidNewRow = mockService.tables.survey_responses.find((r) => r.id === RESP_PENDING_OK);
    assert.equal(paidNewRow.payment_status, "paid");
    assert.equal(paidNewRow.payment_reference, "FT-NEW-103");
    assert.equal(paidNewRow.payment_payer_name, "NGUYEN QUOC BAO");
    assert.equal(paidNewRow.payment_payer_bank, "Techcombank");
    assert.equal(paidNewRow.payment_payer_account, "1903112233");
    assert.equal(paidNewRow.payment_transaction_datetime, "2026-08-21 15:01:00");

    const backfilledRow = mockService.tables.survey_responses.find((r) => r.id === RESP_PAID_MISSING);
    assert.equal(backfilledRow.paid_at, ORIGINAL_PAID_AT, "Backfill must never alter original paid_at");
    assert.equal(backfilledRow.payment_reference, "FT-BACKFILL-102");
    assert.equal(backfilledRow.payment_payer_name, "LE MINH CHAU");
    assert.equal(backfilledRow.payment_payer_bank, "ACB");
    assert.equal(backfilledRow.payment_payer_account, "66778899");

    const cancelledRow = mockService.tables.survey_responses.find((r) => r.id === RESP_PENDING_CANCEL);
    assert.equal(cancelledRow.payment_status, "cancelled");

    const underpaidRow = mockService.tables.survey_responses.find((r) => r.id === RESP_PENDING_UNDERPAID);
    assert.equal(underpaidRow.payment_status, "pending");

    // 4. Single-row reconcile returns 400 on invalid responseId, 200 unchanged on already-complete row
    const badSingle = await reconcileRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations/reconcile`, {
        method: "POST",
        body: { responseId: "not-a-uuid" },
      }),
      ctx,
    );
    assert.equal(badSingle.status, 400);

    const singleDone = await reconcileRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations/reconcile`, {
        method: "POST",
        body: { responseId: RESP_PAID_MISSING },
      }),
      ctx,
    );
    const singleDoneJson = await singleDone.json();
    assert.equal(singleDone.status, 200);
    assert.equal(singleDoneJson.scanned, 1);
    assert.equal(singleDoneJson.unchanged, 1);
    assert.equal(sentEmails.length, 1);

    // 5. After reconcile, CSV includes backfilled & newly paid payer data and summary.paidWithPayerInfo === 3
    const listAfter = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations`),
      ctx,
    )).json();
    assert.equal(listAfter.summary.paid, 3);
    assert.equal(listAfter.summary.paidWithPayerInfo, 3);

    const searchByOrderCode = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations?q=CME-900103`),
      ctx,
    )).json();
    assert.deepEqual(searchByOrderCode.registrations.map((r) => r.id), [RESP_PENDING_OK]);

    const csvAfter = await (await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/registrations?format=csv`),
      ctx,
    )).text();
    assert.ok(csvAfter.includes(`"FT-NEW-103"`));
    assert.ok(csvAfter.includes(`"NGUYEN QUOC BAO"`));
    assert.ok(csvAfter.includes(`"FT-BACKFILL-102"`));
    assert.ok(csvAfter.includes(`"LE MINH CHAU"`));
  } finally {
    if (prevEnv.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevEnv.site;
    if (prevEnv.cid === undefined) delete process.env.PAYOS_CLIENT_ID; else process.env.PAYOS_CLIENT_ID = prevEnv.cid;
    if (prevEnv.akey === undefined) delete process.env.PAYOS_API_KEY; else process.env.PAYOS_API_KEY = prevEnv.akey;
    if (prevEnv.ckey === undefined) delete process.env.PAYOS_CHECKSUM_KEY; else process.env.PAYOS_CHECKSUM_KEY = prevEnv.ckey;
  }
});

// ─── 6. Per-Event Scoped Permissions (event_members) ─────────────────────────

test("Per-event manager can edit assigned event content and export CSV, but is blocked from Forms/PayOS, payment reconcile, other events, and member management", async () => {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-service-secret";

  const EVENT_A = "aaaa1111-1111-4111-8111-111111111111";
  const EVENT_B = "bbbb2222-2222-4222-8222-222222222222";
  const SURVEY_A = "cccc3333-3333-4333-8333-333333333333";
  const SURVEY_OTHER = "dddd4444-4444-4444-8444-444444444444";

  const mockService = createPortalMockService({
    events: [
      {
        id: EVENT_A,
        name: "Hội nghị TMH 2027",
        slug: "tmh2027",
        portal_mode: "hscc",
        landing_enabled: true,
        landing_status: "published",
        hscc_config: {},
        hscc_published_config: null,
        primary_survey_id: SURVEY_A,
        form_ids: [SURVEY_A],
        landing_updated_at: "2026-12-10T01:00:00.000Z",
      },
      {
        id: EVENT_B,
        name: "Sự kiện khách hàng khác",
        slug: "other-event",
        portal_mode: "hscc",
        landing_enabled: true,
        landing_status: "draft",
        hscc_config: {},
        hscc_published_config: null,
        primary_survey_id: SURVEY_OTHER,
        form_ids: [SURVEY_OTHER],
        landing_updated_at: "2026-12-10T01:00:00.000Z",
      },
    ],
    surveys: [
      { id: SURVEY_A, title: "Form TMH 2027", form_type: "registration" },
      { id: SURVEY_OTHER, title: "Form Khách Khác (Bí mật)", form_type: "registration" },
    ],
    admin_members: [
      { id: "am-1", email: "owner@isolution.vn", role: "owner", active: true },
      { id: "am-2", email: "staff@isolution.vn", role: "admin", active: true },
    ],
    event_members: [
      {
        id: "1111aaaa-1111-4111-8111-111111111111",
        event_id: EVENT_A,
        email: "khach.tmh@benhvien.vn",
        role: "manager",
        active: true,
        granted_by: "owner@isolution.vn",
        created_at: "2026-12-10T02:00:00.000Z",
        updated_at: "2026-12-10T02:00:00.000Z",
      },
    ],
  });

  const { NextResponse, makeNextRequest } = createNextServerMock();
  let activePersona = {
    email: "khach.tmh@benhvien.vn",
    globalRole: null,
    assignedEvents: new Map([[EVENT_A, "manager"]]),
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/server/admin-api": {
      async authorizeAdminApi(_req, writable) {
        if (!activePersona.globalRole) {
          return { error: "Tài khoản chưa được cấp quyền quản trị.", status: 403 };
        }
        if (writable && activePersona.globalRole === "viewer") {
          return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
        }
        return {
          userId: "u-global",
          email: activePersona.email,
          role: activePersona.globalRole,
          service: mockService,
        };
      },
      async authorizeEventPortalApi(_req, eventId, capability = "read") {
        if (activePersona.globalRole) {
          const canWrite = activePersona.globalRole !== "viewer";
          return {
            userId: "u-global",
            email: activePersona.email,
            globalRole: activePersona.globalRole,
            eventRole: activePersona.globalRole,
            isGlobalAdmin: true,
            canWriteContent: canWrite,
            canManageFormsPayos: canWrite,
            canReconcilePayments: canWrite,
            canManageMembers: activePersona.globalRole === "owner",
            service: mockService,
          };
        }
        const assignedRole = activePersona.assignedEvents.get(eventId);
        if (!assignedRole) {
          return { error: "Tài khoản không có quyền truy cập sự kiện này.", status: 403 };
        }
        if (capability === "manage_forms_payos" || capability === "reconcile_payments" || capability === "manage_members") {
          return { error: "Không có quyền thực hiện thao tác này.", status: 403 };
        }
        if (capability === "write_content" && assignedRole !== "manager") {
          return { error: "Chỉ có quyền xem sự kiện này.", status: 403 };
        }
        return {
          userId: "u-event",
          email: activePersona.email,
          globalRole: null,
          eventRole: assignedRole,
          isGlobalAdmin: false,
          canWriteContent: assignedRole === "manager",
          canManageFormsPayos: false,
          canReconcilePayments: false,
          canManageMembers: false,
          service: mockService,
        };
      },
    },
  });

  try {
    const portalRoute = load("src/app/api/admin/events/[id]/portal/route.ts");
    const regsRoute = load("src/app/api/admin/events/[id]/portal/registrations/route.ts");
    const reconcileRoute = load("src/app/api/admin/events/[id]/portal/registrations/reconcile/route.ts");
    const membersRoute = load("src/app/api/admin/events/[id]/portal/members/route.ts");

    const ctxA = { params: Promise.resolve({ id: EVENT_A }) };
    const ctxB = { params: Promise.resolve({ id: EVENT_B }) };

    // 1. Scoped event manager can read EVENT_A portal, sees ONLY SURVEY_A (no cross-client survey leak!), and gets exact capability flags
    const getARes = await portalRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`),
      ctxA,
    );
    assert.equal(getARes.status, 200);
    const getA = await getARes.json();
    assert.equal(getA.permissions.eventRole, "manager");
    assert.equal(getA.permissions.isGlobalAdmin, false);
    assert.equal(getA.permissions.canWriteContent, true);
    assert.equal(getA.permissions.canManageFormsPayos, false);
    assert.equal(getA.permissions.canReconcilePayments, false);
    assert.equal(getA.permissions.canManageMembers, false);
    assert.deepEqual(getA.surveys.map((s) => s.id), [SURVEY_A]);

    // 2. Scoped manager can edit design/content of EVENT_A
    const editDesignRes = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: { action: "save_draft", config: getA.draftConfig },
      }),
      ctxA,
    );
    assert.equal(editDesignRes.status, 200);

    // 3. Scoped manager CANNOT change primary_survey_id (Forms & PayOS locked -> 403)
    const hijackSurveyRes = await portalRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal`, {
        method: "PATCH",
        body: { action: "update_meta", primary_survey_id: SURVEY_OTHER },
      }),
      ctxA,
    );
    assert.equal(hijackSurveyRes.status, 403);

    // 4. Scoped manager can read registrations & export CSV, but CANNOT reconcile payments (403)
    const regsGetRes = await regsRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/registrations`),
      ctxA,
    );
    assert.equal(regsGetRes.status, 200);

    const reconcileBlocked = await reconcileRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/registrations/reconcile`, {
        method: "POST",
        body: {},
      }),
      ctxA,
    );
    assert.equal(reconcileBlocked.status, 403);

    // 5. Scoped manager CANNOT read EVENT_B or manage event members (403)
    const crossEventRes = await portalRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_B}/portal`),
      ctxB,
    );
    assert.equal(crossEventRes.status, 403);

    const membersBlocked = await membersRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/members`, {
        method: "POST",
        body: { email: "friend@benhvien.vn", role: "manager" },
      }),
      ctxA,
    );
    assert.equal(membersBlocked.status, 403);

    // 6. Global admin cannot grant members (403), only global owner can grant/update/delete event_members
    activePersona = { email: "staff@isolution.vn", globalRole: "admin", assignedEvents: new Map() };
    const adminGrantBlocked = await membersRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/members`, {
        method: "POST",
        body: { email: "new.guest@benhvien.vn", role: "manager" },
      }),
      ctxA,
    );
    assert.equal(adminGrantBlocked.status, 403);

    activePersona = { email: "owner@isolution.vn", globalRole: "owner", assignedEvents: new Map() };
    const ownerGrantRes = await membersRoute.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/members`, {
        method: "POST",
        body: { email: "new.guest@benhvien.vn", role: "manager" },
      }),
      ctxA,
    );
    assert.equal(ownerGrantRes.status, 200);
    const granted = await ownerGrantRes.json();
    assert.equal(granted.member.email, "new.guest@benhvien.vn");
    assert.equal(granted.member.role, "manager");

    // Global owner can update role -> viewer and revoke
    const ownerPatchRes = await membersRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/members`, {
        method: "PATCH",
        body: { id: granted.member.id, role: "viewer" },
      }),
      ctxA,
    );
    assert.equal(ownerPatchRes.status, 200);
    assert.equal((await ownerPatchRes.json()).member.role, "viewer");

    const ownerDeleteRes = await membersRoute.DELETE(
      makeNextRequest(
        `https://app.isolution.vn/api/admin/events/${EVENT_A}/portal/members?memberId=${granted.member.id}`,
        { method: "DELETE" },
      ),
      ctxA,
    );
    assert.equal(ownerDeleteRes.status, 200);
  } finally {
    if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSite;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ─── 7. Media Helpers (YouTube & Google Drive / Direct PDF) ──────────────────

test("extractYouTubeVideoId and parseYouTubeUrl parse all valid YouTube formats and reject invalid/XSS URLs", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  const VID = "dQw4w9WgXcQ";
  const validUrls = [
    `https://www.youtube.com/watch?v=${VID}`,
    `https://youtube.com/watch?v=${VID}&list=PL123&t=42s`,
    `https://m.youtube.com/watch?v=${VID}`,
    `https://youtu.be/${VID}`,
    `https://youtu.be/${VID}?si=abc123`,
    `https://www.youtube.com/embed/${VID}?rel=0`,
    `https://www.youtube-nocookie.com/embed/${VID}`,
    `https://www.youtube.com/shorts/${VID}`,
    `https://www.youtube.com/live/${VID}?feature=share`,
  ];

  for (const url of validUrls) {
    assert.equal(hscc.extractYouTubeVideoId(url), VID, `Expected ${VID} from ${url}`);
    const parsed = hscc.parseYouTubeUrl(url);
    assert.deepEqual(parsed, {
      videoId: VID,
      embedUrl: `https://www.youtube-nocookie.com/embed/${VID}?rel=0`,
      thumbnailUrl: `https://i.ytimg.com/vi/${VID}/hqdefault.jpg`,
      watchUrl: `https://www.youtube.com/watch?v=${VID}`,
    });
  }

  assert.deepEqual(hscc.getYouTubeThumbnailCandidates(VID), [
    `https://i.ytimg.com/vi/${VID}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${VID}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${VID}/hqdefault.jpg`,
  ]);
  assert.deepEqual(hscc.getYouTubeThumbnailCandidates("invalid"), []);

  const invalidUrls = [
    null,
    undefined,
    "",
    "   ",
    VID, // bare ID is not a URL
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch?v=tooLongVideoId123",
    "https://www.youtube.com/watch?v=bad$char!12",
    `https://youtube.com.evil.com/watch?v=${VID}`,
    `https://notyoutube.com/watch?v=${VID}`,
    `javascript:alert('https://youtu.be/${VID}')`,
    `data:text/html,<script>alert(1)</script>`,
    "https://vimeo.com/123456789",
  ];

  for (const bad of invalidUrls) {
    assert.equal(hscc.extractYouTubeVideoId(bad), null, `Expected null for ${String(bad)}`);
    assert.equal(hscc.parseYouTubeUrl(bad), null, `Expected null parse for ${String(bad)}`);
  }
});

test("extractGoogleDriveFileId and parsePdfReportUrl classify gdrive, direct_pdf, external, and reject XSS", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  const FILE_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
  const driveUrls = [
    `https://drive.google.com/file/d/${FILE_ID}/view?usp=sharing`,
    `https://drive.google.com/file/d/${FILE_ID}/preview`,
    `https://drive.google.com/u/0/file/d/${FILE_ID}/view`,
    `https://drive.google.com/open?id=${FILE_ID}`,
    `https://drive.google.com/uc?export=download&id=${FILE_ID}`,
    `https://docs.google.com/file/d/${FILE_ID}/edit`,
  ];

  for (const url of driveUrls) {
    assert.equal(hscc.extractGoogleDriveFileId(url), FILE_ID, `Expected ${FILE_ID} from ${url}`);
    const parsed = hscc.parsePdfReportUrl(url);
    assert.deepEqual(parsed, {
      kind: "gdrive",
      rawUrl: new URL(url).toString(),
      previewUrl: `https://drive.google.com/file/d/${FILE_ID}/preview`,
      openUrl: `https://drive.google.com/file/d/${FILE_ID}/view`,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${FILE_ID}`,
      driveFileId: FILE_ID,
    });
  }

  // Invalid Google Drive IDs/hosts
  assert.equal(hscc.extractGoogleDriveFileId("https://drive.google.com/file/d/short/view"), null);
  assert.equal(hscc.extractGoogleDriveFileId("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrSt"), null);
  assert.equal(hscc.extractGoogleDriveFileId(`https://evil.com/file/d/${FILE_ID}/view`), null);

  // Direct PDF & Supabase Storage PDF
  const supaPdf =
    "https://obckjffquzziqzrdmufk.supabase.co/storage/v1/object/public/event-landing-assets/events/123/docs/abc.pdf";
  const parsedSupa = hscc.parsePdfReportUrl(supaPdf);
  assert.deepEqual(parsedSupa, {
    kind: "direct_pdf",
    rawUrl: supaPdf,
    previewUrl: supaPdf,
    openUrl: supaPdf,
    downloadUrl: supaPdf,
  });

  const directPdfWithQuery = "https://cdn.hoithao.vn/files/bai-bao-cao.PDF?v=2";
  assert.equal(hscc.parsePdfReportUrl(directPdfWithQuery)?.kind, "direct_pdf");

  const relPdf = "/uploads/bao-cao-1.pdf";
  assert.equal(hscc.parsePdfReportUrl(relPdf)?.kind, "direct_pdf");

  // External safe URL
  const extUrl = "https://hoithao.example.vn/tai-lieu/phien-1";
  assert.deepEqual(hscc.parsePdfReportUrl(extUrl), {
    kind: "external",
    rawUrl: extUrl,
    previewUrl: extUrl,
    openUrl: extUrl,
    downloadUrl: extUrl,
  });

  // XSS / unsafe schemes rejected
  for (const unsafe of [
    null,
    undefined,
    "",
    "javascript:alert(1)",
    "data:application/pdf;base64,JVBERi0xLjQK",
    "vbscript:msgbox(1)",
    "//evil.example.com/report.pdf",
    "mailto:btc@hoithao.vn",
    "#section",
  ]) {
    assert.equal(hscc.parsePdfReportUrl(unsafe), null, `Expected null for unsafe PDF URL: ${String(unsafe)}`);
  }
});

// ─── 8. Videos & News Config Sanitization ────────────────────────────────────

test("HSCC videos and news config defaults, enforces caps, deduplicates IDs, and strips XSS URLs", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");

  // Defaults & legacy configs
  const def = hscc.buildDefaultHsccConfig({ name: "Hội nghị HSCC 2026" });
  assert.equal(def.sections.showVideos, true);
  assert.equal(def.sections.showNews, true);
  assert.deepEqual(def.videos, {
    heading: "Video & Clip Hội nghị",
    subtitle: "",
    items: [],
  });
  assert.deepEqual(def.news, {
    heading: "Thông tin & Tin tức",
    subtitle: "",
    items: [],
  });

  const legacy = hscc.sanitizeHsccConfig({ hero: { titleLine1: "Legacy" } }, { name: "Legacy Event" });
  assert.equal(legacy.sections.showVideos, true);
  assert.equal(legacy.sections.showNews, true);
  assert.equal(legacy.videos.heading, "Video & Clip Hội nghị");
  assert.equal(legacy.news.heading, "Thông tin & Tin tức");

  // Dirty videos & news input
  const dirty = {
    sections: {
      showVideos: false,
      showNews: true,
    },
    videos: {
      heading: "  Clip giới thiệu  ",
      subtitle: "  Video chính thức\r\nHội nghị  ",
      items: [
        {
          id: "v-xss",
          title: "Video độc hại",
          description: "Thử XSS",
          youtubeUrl: "javascript:alert(1)",
        },
        {
          id: "v-empty",
          title: "   ",
          youtubeUrl: "data:text/html,evil",
        },
        ...Array.from({ length: 25 }, (_, i) => ({
          id: "dup-vid",
          title: `Clip ${i + 1}`,
          youtubeUrl: i === 0 ? "https://youtu.be/dQw4w9WgXcQ" : `https://www.youtube.com/watch?v=abcDEF123_${String(i % 10)}`,
        })),
      ],
    },
    news: {
      heading: "  Thông báo mới  ",
      subtitle: "Cập nhật từ Ban Tổ chức",
      items: [
        {
          id: "n-xss",
          title: "Thông báo có link độc hại",
          summary: "Tóm tắt",
          content: "Nội dung chi tiết\r\nDòng 2",
          category: "Thông báo",
          publishedAt: "2026-08-15",
          coverImageUrl: "javascript:alert(1)",
          attachmentUrl: "data:text/html,<script>alert(1)</script>",
          attachmentLabel: "Tải PDF",
          pinned: true,
        },
        {
          id: "n-empty",
          title: "  ",
          summary: "",
          content: "",
        },
        ...Array.from({ length: 45 }, (_, i) => ({
          id: "dup-news",
          title: `Tin tức ${i + 1}`,
          summary: `Tóm tắt ${i + 1}`,
          content: `Nội dung ${i + 1}`,
          publishedAt: i === 0 ? "not-a-date" : "2026-08-20",
          coverImageUrl: "https://cdn.example.vn/cover.webp",
          attachmentUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view",
          attachmentLabel: "Xem công văn",
        })),
      ],
    },
  };

  const clean = hscc.sanitizeHsccConfig(dirty, { name: "Hội nghị Test" });
  assert.equal(clean.sections.showVideos, false);
  assert.equal(clean.sections.showNews, true);

  // Videos assertions
  assert.equal(clean.videos.heading, "Clip giới thiệu");
  assert.equal(clean.videos.subtitle, "Video chính thức\nHội nghị");
  assert.equal(clean.videos.items.length, hscc.MAX_HSCC_VIDEOS);
  assert.equal(clean.videos.items[0].id, "v-xss");
  assert.equal(clean.videos.items[0].youtubeUrl, ""); // XSS stripped
  assert.equal(clean.videos.items[1].youtubeUrl, "https://youtu.be/dQw4w9WgXcQ");
  assert.equal(new Set(clean.videos.items.map((v) => v.id)).size, hscc.MAX_HSCC_VIDEOS);

  // News assertions
  assert.equal(clean.news.heading, "Thông báo mới");
  assert.equal(clean.news.items.length, hscc.MAX_HSCC_NEWS);
  assert.equal(clean.news.items[0].id, "n-xss");
  assert.equal(clean.news.items[0].content, "Nội dung chi tiết\nDòng 2");
  assert.equal(clean.news.items[0].publishedAt, "2026-08-15");
  assert.equal(clean.news.items[0].coverImageUrl, undefined); // XSS stripped
  assert.equal(clean.news.items[0].attachmentUrl, undefined); // XSS stripped
  assert.equal(clean.news.items[0].pinned, true);
  assert.equal(clean.news.items[1].publishedAt, ""); // invalid date cleared
  assert.equal(clean.news.items[1].coverImageUrl, "https://cdn.example.vn/cover.webp");
  assert.equal(
    clean.news.items[1].attachmentUrl,
    "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view",
  );
  assert.equal(new Set(clean.news.items.map((n) => n.id)).size, hscc.MAX_HSCC_NEWS);
});

// ─── 9. Session reportPdfUrl Persistence & report_pdf Asset Upload ───────────

test("Sessions API sanitizes and persists reportPdfUrl & reportPdfLabel across POST, PATCH, GET", async () => {
  const EVENT_ID = "11111111-1111-4111-8111-111111111234";
  const mockService = createPortalMockService({
    events: [
      {
        id: EVENT_ID,
        name: "Hội nghị Báo cáo PDF",
        slug: "bao-cao-pdf",
        event_date: "2026-09-01",
      },
    ],
  });

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/server/admin-api": {
      async authorizeEventPortalApi() {
        return {
          userId: "u-admin",
          email: "admin@isolution.vn",
          globalRole: "admin",
          eventRole: "admin",
          isGlobalAdmin: true,
          canWriteContent: true,
          canManageFormsPayos: true,
          canReconcilePayments: true,
          canManageMembers: false,
          service: mockService,
        };
      },
    },
  });

  const sessionsRoute = load("src/app/api/admin/events/[id]/portal/sessions/route.ts");
  const ctx = { params: Promise.resolve({ id: EVENT_ID }) };

  const driveLink = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing";
  const postRes = await sessionsRoute.POST(
    makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/sessions`, {
      method: "POST",
      body: {
        title: "Cập nhật xử trí sốc nhiễm khuẩn",
        time: "08:30 - 09:00",
        sessionDate: "2026-09-01",
        hallName: "Hội trường 1",
        reportPdfUrl: driveLink,
        reportPdfLabel: `  ${"Slide báo cáo ".repeat(10)}  `,
      },
    }),
    ctx,
  );
  assert.equal(postRes.status, 200);
  const postJson = await postRes.json();
  assert.equal(postJson.session.reportPdfUrl, driveLink);
  assert.equal(postJson.session.reportPdfLabel.length, 80);

  // XSS URL on POST is stripped to ""
  const xssPostRes = await sessionsRoute.POST(
    makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/sessions`, {
      method: "POST",
      body: {
        title: "Bài báo cáo thử XSS",
        time: "09:00 - 09:30",
        sessionDate: "2026-09-01",
        hallName: "Hội trường 1",
        reportPdfUrl: "javascript:alert(1)",
        reportPdfLabel: "XSS",
      },
    }),
    ctx,
  );
  assert.equal(xssPostRes.status, 200);
  const xssJson = await xssPostRes.json();
  assert.equal(xssJson.session.reportPdfUrl, "");
  assert.equal(xssJson.session.reportPdfLabel, "XSS");

  // PATCH updates reportPdfUrl to direct uploaded PDF and allows clearing
  const directPdf =
    "https://obckjffquzziqzrdmufk.supabase.co/storage/v1/object/public/event-landing-assets/events/123/docs/slide.pdf";
  const patchRes = await sessionsRoute.PATCH(
    makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/sessions`, {
      method: "PATCH",
      body: {
        id: postJson.session.id,
        reportPdfUrl: directPdf,
        reportPdfLabel: "Toàn văn PDF",
      },
    }),
    ctx,
  );
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  assert.equal(patchJson.session.reportPdfUrl, directPdf);
  assert.equal(patchJson.session.reportPdfLabel, "Toàn văn PDF");

  // GET returns persisted reportPdfUrl & reportPdfLabel
  const getRes = await sessionsRoute.GET(
    makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/sessions`),
    ctx,
  );
  assert.equal(getRes.status, 200);
  const getJson = await getRes.json();
  const updated = getJson.sessions.find((s) => s.id === postJson.session.id);
  assert.equal(updated.reportPdfUrl, directPdf);
  assert.equal(updated.reportPdfLabel, "Toàn văn PDF");

  // PATCH clears reportPdfUrl when set to ""
  const clearRes = await sessionsRoute.PATCH(
    makeNextRequest(`https://app.isolution.vn/api/admin/events/${EVENT_ID}/portal/sessions`, {
      method: "PATCH",
      body: {
        id: postJson.session.id,
        reportPdfUrl: "",
        reportPdfLabel: "",
      },
    }),
    ctx,
  );
  assert.equal(clearRes.status, 200);
  const clearJson = await clearRes.json();
  assert.equal(clearJson.session.reportPdfUrl, "");
  assert.equal(clearJson.session.reportPdfLabel, "");
});

test("Landing assets API accepts slot=report_pdf up to 10MB and returns { ok, url, filename, mimeType, size }", async () => {
  const EVENT_ID = "11111111-1111-4111-8111-111111111555";
  const uploads = [];
  const mockService = {
    from(table) {
      assert.equal(table, "events");
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => ({ data: { id: EVENT_ID }, error: null }),
              };
            },
          };
        },
      };
    },
    storage: {
      from(bucket) {
        return {
          async upload(objectPath, buf, opts) {
            uploads.push({ bucket, objectPath, size: buf.length, contentType: opts.contentType });
            return { data: { path: objectPath }, error: null };
          },
          getPublicUrl(objectPath) {
            return {
              data: {
                publicUrl: `https://obckjffquzziqzrdmufk.supabase.co/storage/v1/object/public/${bucket}/${objectPath}`,
              },
            };
          },
        };
      },
    },
  };

  const { NextResponse } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@/lib/server/admin-api": {
      async authorizeEventPortalApi() {
        return {
          userId: "u-admin",
          email: "admin@isolution.vn",
          globalRole: "admin",
          eventRole: "admin",
          isGlobalAdmin: true,
          canWriteContent: true,
          canManageFormsPayos: true,
          canReconcilePayments: true,
          canManageMembers: false,
          service: mockService,
        };
      },
    },
  });

  const assetsRoute = load("src/app/api/admin/events/[id]/landing/assets/route.ts");
  const ctx = { params: Promise.resolve({ id: EVENT_ID }) };

  const makeUploadReq = (file, slot = "report_pdf") => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("slot", slot);
    return {
      headers: new Headers(),
      async formData() {
        return fd;
      },
    };
  };

  // 1. Valid PDF upload on slot=report_pdf
  const pdfBytes = Buffer.from("%PDF-1.7\n% Test report PDF content\n%%EOF", "ascii");
  const pdfFile = new File([pdfBytes], "Bao-cao-phien-1.pdf", { type: "application/pdf" });
  const okRes = await assetsRoute.POST(makeUploadReq(pdfFile, "report_pdf"), ctx);
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.ok(okJson.url.includes("/storage/v1/object/public/event-landing-assets/"));
  assert.ok(okJson.url.endsWith(".pdf"));
  assert.equal(okJson.filename, "Bao-cao-phien-1.pdf");
  assert.equal(okJson.mimeType, "application/pdf");
  assert.equal(okJson.size, pdfBytes.length);
  assert.equal(uploads.length, 1);

  // 2. Non-PDF image rejected on slot=report_pdf
  const pngFile = new File([Buffer.from([0x89, 0x50, 0x4e, 0x47])], "photo.png", { type: "image/png" });
  const badMimeRes = await assetsRoute.POST(makeUploadReq(pngFile, "report_pdf"), ctx);
  assert.equal(badMimeRes.status, 400);

  // 3. Spoofed PDF MIME without %PDF- magic header rejected
  const fakePdf = new File([Buffer.from("<script>alert(1)</script>")], "fake.pdf", { type: "application/pdf" });
  const badMagicRes = await assetsRoute.POST(makeUploadReq(fakePdf, "report_pdf"), ctx);
  assert.equal(badMagicRes.status, 400);

  // 4. Oversized > 10MB PDF rejected with 413
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 16, 0x20);
  oversized.write("%PDF-1.7", 0, "ascii");
  const bigPdf = new File([oversized], "too-big.pdf", { type: "application/pdf" });
  const bigRes = await assetsRoute.POST(makeUploadReq(bigPdf, "report_pdf"), ctx);
  assert.equal(bigRes.status, 413);
});

test("sanitizeHsccConfig preserves postTest config, strips XSS URLs, and omits when absent", () => {
  const { load } = createTsLoader();
  const hscc = load("src/lib/hscc/index.ts");
  const seed = { name: "Hội nghị TMH 2027" };

  const withoutPostTest = hscc.sanitizeHsccConfig({}, seed);
  assert.equal(withoutPostTest.postTest, undefined);

  const pending = hscc.sanitizeHsccConfig(
    {
      postTest: {
        enabled: true,
        label: "Post-test",
        url: "",
      },
    },
    seed,
  );
  assert.equal(pending.postTest.enabled, true);
  assert.equal(pending.postTest.label, "Post-test");
  assert.equal(pending.postTest.url, "");
  assert.ok(pending.postTest.unavailableMessage.length > 0);

  const withValidUrl = hscc.sanitizeHsccConfig(
    {
      postTest: {
        enabled: true,
        label: "Làm Post-test",
        url: "https://forms.gle/tmh2027posttest",
        note: "Hoàn thành bài kiểm tra để cấp CME.",
      },
    },
    seed,
  );
  assert.equal(withValidUrl.postTest.url, "https://forms.gle/tmh2027posttest");
  assert.equal(withValidUrl.postTest.note, "Hoàn thành bài kiểm tra để cấp CME.");

  const withXssUrl = hscc.sanitizeHsccConfig(
    {
      postTest: {
        enabled: true,
        url: "javascript:alert(1)",
      },
    },
    seed,
  );
  assert.equal(withXssUrl.postTest.url, "");
});
