// node --test scripts/test-dup-pay-vietqr.cjs
// Comprehensive unit & API route test suite for:
// 1. Local EMVCo Napas247 VietQR payload generator & CRC-16/CCITT-FALSE
// 2. 3-Tier ENT Conference Early-Bird Pricing Engine (01.02.2027 cutoff)
// 3. Live Duplicate Check normalization & config toggles
// 4. POST /api/public/surveys/[id]/check-duplicate (allowlist, zero-PII, rate limit)
// 5. POST /api/public/surveys/[id]/register (bank_transfer & free, server-side dup & pricing)
// 6. POST /api/payos/create-payment (bank_transfer guard, cross-email phone/CCCD block, resume)
// 7. POST /api/admin/forms/[id]/confirm-payment (auth, idempotency, in-process QR email)
// Runs completely offline with mocked Supabase/PayOS/email; zero real writes or emails.

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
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
    }
    async json() {
      return typeof this.body === "string" ? JSON.parse(this.body) : this.body;
    }
    static json(data, init = {}) {
      return new MockNextResponse(JSON.stringify(data), {
        status: init.status ?? 200,
        headers: { "content-type": "application/json", ...(init.headers ?? {}) },
      });
    }
  }

  function makeNextRequest(url, opts = {}) {
    const headers = new Headers(opts.headers ?? {});
    const rawBody = opts.body === undefined ? null : JSON.stringify(opts.body);
    return {
      url,
      method: opts.method ?? "GET",
      headers,
      nextUrl: new URL(url),
      async json() {
        if (rawBody === null) throw new Error("No body");
        return JSON.parse(rawBody);
      },
    };
  }

  return { NextResponse: MockNextResponse, makeNextRequest };
}

function createInMemorySupabase(state) {
  function applyFilters(rows, filters) {
    return rows.filter((row) => {
      for (const f of filters) {
        const val = row[f.col];
        if (f.op === "eq") {
          if (val !== f.val) return false;
        } else if (f.op === "neq") {
          if (val === f.val) return false;
        } else if (f.op === "ilike") {
          if (typeof val !== "string" || val.toLowerCase() !== String(f.val).toLowerCase()) {
            return false;
          }
        } else if (f.op === "gt") {
          if (String(val ?? "") <= String(f.val ?? "")) return false;
        } else if (f.op === "in") {
          if (!Array.isArray(f.val) || !f.val.includes(val)) return false;
        }
      }
      return true;
    });
  }

  function getTable(table) {
    if (!state[table]) state[table] = [];
    return state[table];
  }

  return {
    from(table) {
      return {
        select() {
          const filters = [];
          let orderSpec = null;
          let limitCount = null;
          const chain = {
            eq(col, val) { filters.push({ op: "eq", col, val }); return chain; },
            neq(col, val) { filters.push({ op: "neq", col, val }); return chain; },
            ilike(col, val) { filters.push({ op: "ilike", col, val }); return chain; },
            gt(col, val) { filters.push({ op: "gt", col, val }); return chain; },
            in(col, val) { filters.push({ op: "in", col, val }); return chain; },
            order(col, opts = {}) { orderSpec = { col, ascending: opts.ascending !== false }; return chain; },
            limit(n) { limitCount = n; return chain; },
            _exec() {
              let rows = applyFilters([...getTable(table)], filters);
              if (orderSpec) {
                const { col, ascending } = orderSpec;
                rows.sort((a, b) => {
                  const av = a[col] ?? "";
                  const bv = b[col] ?? "";
                  if (av < bv) return ascending ? -1 : 1;
                  if (av > bv) return ascending ? 1 : -1;
                  return 0;
                });
              }
              if (limitCount !== null) rows = rows.slice(0, limitCount);
              return rows;
            },
            async single() {
              const rows = chain._exec();
              if (rows.length === 0) return { data: null, error: { message: "Not found" } };
              return { data: rows[0], error: null };
            },
            async maybeSingle() {
              const rows = chain._exec();
              return { data: rows[0] ?? null, error: null };
            },
            then(resolve, reject) {
              return Promise.resolve({ data: chain._exec(), error: null }).then(resolve, reject);
            },
          };
          return chain;
        },

        insert(payload) {
          const items = Array.isArray(payload) ? payload : [payload];
          const inserted = [];
          let conflictErr = null;
          const list = getTable(table);

          for (const item of items) {
            if (table === "survey_responses" && item.email) {
              const norm = String(item.email).trim().toLowerCase();
              const exists = list.some(
                (r) => r.survey_id === item.survey_id && typeof r.email === "string" && r.email.toLowerCase() === norm,
              );
              if (exists) {
                conflictErr = { code: "23505", message: "duplicate key value violates unique constraint" };
                break;
              }
            }
            const row = {
              id: item.id || randomUUID(),
              submitted_at: item.submitted_at || new Date().toISOString(),
              ...item,
            };
            list.push(row);
            inserted.push(row);
          }

          return {
            select() {
              return {
                async single() {
                  if (conflictErr) return { data: null, error: conflictErr };
                  return { data: inserted[0] ?? null, error: null };
                },
                async maybeSingle() {
                  if (conflictErr) return { data: null, error: conflictErr };
                  return { data: inserted[0] ?? null, error: null };
                },
              };
            },
            then(resolve, reject) {
              return Promise.resolve({
                data: conflictErr ? null : inserted,
                error: conflictErr,
              }).then(resolve, reject);
            },
          };
        },

        update(patch) {
          const filters = [];
          const runUpdate = () => {
            if (
              table === "survey_responses"
              && state._missingPayerCols
              && (
                Object.hasOwn(patch, "payment_payer_name")
                || Object.hasOwn(patch, "payment_payer_bank")
                || Object.hasOwn(patch, "payment_transaction_datetime")
              )
            ) {
              return {
                data: null,
                error: { code: "PGRST204", message: "Could not find the 'payment_payer_name' column" },
              };
            }
            const list = getTable(table);
            const matched = applyFilters(list, filters);
            for (const row of matched) {
              Object.assign(row, patch);
            }
            return { data: matched, error: null };
          };
          const chain = {
            eq(col, val) { filters.push({ op: "eq", col, val }); return chain; },
            neq(col, val) { filters.push({ op: "neq", col, val }); return chain; },
            select() {
              return {
                async maybeSingle() {
                  const res = runUpdate();
                  if (res.error) return { data: null, error: res.error };
                  return { data: res.data[0] ?? null, error: null };
                },
              };
            },
            then(resolve, reject) {
              return Promise.resolve(runUpdate()).then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
  };
}

function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === "function") {
      return out.finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

// Helper to parse top-level EMVCo TLV tags for assertions
function parseEmvTlv(payload) {
  const tags = {};
  let i = 0;
  while (i + 4 <= payload.length) {
    const id = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    assert.ok(Number.isInteger(len) && i + 4 + len <= payload.length, `Invalid TLV at ${i}`);
    tags[id] = payload.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  assert.equal(i, payload.length, "Payload should parse completely with zero leftover bytes");
  return tags;
}

// ─── 1. EMVCo Napas247 VietQR Tests ───────────────────────────────────────────

test("vietqr.ts: CRC-16/CCITT-FALSE vector, VietinBank 3-tier ENT payloads, Vietnamese stripping, and validation", () => {
  const { load } = createTsLoader();
  const vietqr = load("src/lib/vietqr.ts");

  // Standard CRC-16/CCITT-FALSE check vector
  assert.equal(vietqr.computeCrc16CcittFalse("123456789"), "29B1");

  // Bank catalog includes VietinBank 970415
  const icb = vietqr.findBankByBin("970415");
  assert.ok(icb);
  assert.equal(icb.code, "ICB");
  assert.equal(icb.shortName, "VietinBank");
  assert.equal(vietqr.findBankByCode("icb")?.bin, "970415");
  assert.ok(vietqr.VIETNAM_BANKS.length >= 20);

  // Diacritic stripping including đ/Đ and en-dash
  assert.equal(
    vietqr.sanitizeVietQRPurpose("Đặng Thị Điệp – Tham gia HNKH Hội TMH Tp.HCM 2027"),
    "Dang Thi Diep - Tham gia HNKH Hoi TMH Tp.HCM 2027",
  );
  // Purpose truncation respects maxLen
  assert.equal(vietqr.sanitizeVietQRPurpose("A".repeat(120), 50).length, 50);

  // Exact VietinBank ENT 2027 payloads for all 3 amounts: 1,200,000 / 1,500,000 / 500,000
  for (const amount of [1_200_000, 1_500_000, 500_000]) {
    const payload = vietqr.buildVietQRPayload({
      bankBin: "970415",
      accountNumber: "129000141011",
      amount,
      purpose: "Nguyễn Văn Đạt – Tham gia HNKH Hội TMH Tp.HCM 2027",
    });

    const tags = parseEmvTlv(payload);
    assert.equal(tags["00"], "01");
    assert.equal(tags["01"], "12"); // Dynamic QR
    assert.equal(tags["53"], "704"); // VND
    assert.equal(tags["54"], String(amount));
    assert.equal(tags["58"], "VN");

    const merchant = parseEmvTlv(tags["38"]);
    assert.equal(merchant["00"], "A000000727");
    assert.equal(merchant["02"], "QRIBFTTA");
    const org = parseEmvTlv(merchant["01"]);
    assert.equal(org["00"], "970415");
    assert.equal(org["01"], "129000141011");

    const extra = parseEmvTlv(tags["62"]);
    assert.equal(extra["08"], "Nguyen Van Dat - Tham gia HNKH Hoi TMH Tp.HCM 2027");

    // Verify CRC matches body + "6304"
    assert.equal(tags["63"], vietqr.computeCrc16CcittFalse(payload.slice(0, -4)));
  }

  // Static QR when no amount and no purpose
  const staticQr = vietqr.buildVietQRPayload({ bankBin: "970415", accountNumber: "129000141011" });
  const staticTags = parseEmvTlv(staticQr);
  assert.equal(staticTags["01"], "11");
  assert.equal(staticTags["54"], undefined);
  assert.equal(staticTags["62"], undefined);

  // Reject invalid BIN / account number
  assert.throws(() => vietqr.buildVietQRPayload({ bankBin: "9704", accountNumber: "129000141011" }));
  assert.throws(() => vietqr.buildVietQRPayload({ bankBin: "970415", accountNumber: "   " }));
  assert.equal(vietqr.tryBuildVietQRPayload({ bankBin: "bad", accountNumber: "123" }), null);
});

// ─── 2. 3-Tier ENT Conference Early-Bird Pricing Engine Tests ─────────────────

test("payment-pricing.ts: ENT 2027 3-tier pricing before/at/after 01.02.2027, fallback, transfer template, and 4-key charge shape", () => {
  const { load } = createTsLoader();
  const pricing = load("src/lib/payment-pricing.ts");

  const entConfig = pricing.normalizePaymentConfig({
    enabled: true,
    paymentMethod: "bank_transfer",
    pricingMode: "by_choice",
    tierQuestionId: "q-ent-tier",
    earlyBirdDeadline: "2027-02-01T00:00:00+07:00",
    earlyBirdLabel: "Trước ngày 01/02/2027",
    tierAmounts: { "0": 1_200_000, "1": 500_000, "2": 500_000 },
    // Omit tier "1" & "2" from afterDeadlineAmounts to verify automatic fallback!
    tierAfterDeadlineAmounts: { "0": 1_500_000 },
    tierNames: {
      "0": "Đại biểu dự trực tiếp — Đại biểu",
      "1": "Đại biểu dự trực tiếp — BS nội trú 2027",
      "2": "Đại biểu dự trực tuyến",
    },
    tierDescriptions: {
      "0": ["Tham dự toàn bộ phiên hội nghị", "Cấp chứng chỉ CME", "Ăn trưa & Gala 06/03/2027"],
      "1": ["Tham dự toàn bộ phiên hội nghị", "Cấp chứng chỉ CME", "Ăn trưa & Gala 06/03/2027"],
      "2": ["Nhận link trực tuyến", "Cấp chứng chỉ CME", "Xem lại video báo cáo"],
    },
    bankInfo: {
      bankBin: "970415",
      bankCode: "ICB",
      bankName: "VietinBank - CN TPHCM",
      accountName: "HIEP HOI Y HOC TPHCM-A04",
      accountNumber: "129000141011",
      transferTemplate: "{{name}} - Tham gia HNKH Hội TMH Tp.HCM 2027",
      note: "Công ty tài trợ gửi danh sách về hoitaimuihong@gmail.com",
    },
  });

  assert.ok(entConfig);
  assert.equal(entConfig.paymentMethod, "bank_transfer");
  assert.equal(entConfig.tierDisplayStyle, "cards");
  assert.equal(pricing.formatEarlyBirdDeadlineDate(entConfig.earlyBirdDeadline), "01/02/2027");

  // tierDisplayStyle normalization: preserves "dropdown" in by_choice, defaults to "cards" otherwise
  const dropdownConfig = pricing.normalizePaymentConfig({
    enabled: true,
    pricingMode: "by_choice",
    tierDisplayStyle: "dropdown",
    tierQuestionId: "q-ent-tier",
    tierAmounts: { "0": 1_200_000, "1": 500_000 },
  });
  assert.equal(dropdownConfig.tierDisplayStyle, "dropdown");

  const invalidStyleConfig = pricing.normalizePaymentConfig({
    enabled: true,
    pricingMode: "by_choice",
    tierDisplayStyle: "tabs",
    tierQuestionId: "q-ent-tier",
    tierAmounts: { "0": 1_200_000 },
  });
  assert.equal(invalidStyleConfig.tierDisplayStyle, "cards");

  const fixedWithDropdown = pricing.normalizePaymentConfig({
    enabled: true,
    pricingMode: "fixed",
    tierDisplayStyle: "dropdown",
    amount: 500_000,
  });
  assert.equal(fixedWithDropdown.tierDisplayStyle, "cards");

  const beforeMs = Date.parse("2027-01-31T23:59:59+07:00");
  const atCutoffMs = Date.parse("2027-02-01T00:00:00+07:00");
  const afterMs = Date.parse("2027-02-15T10:00:00+07:00");

  assert.equal(pricing.isEarlyBirdActive(entConfig, beforeMs), true);
  assert.equal(pricing.isEarlyBirdActive(entConfig, atCutoffMs), false);
  assert.equal(pricing.isPastEarlyBirdDeadline(entConfig, atCutoffMs), true);

  // Before 01.02.2027: 1.2M / 500k / 500k (exact 4-key shape preserved!)
  const t0Before = pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 0 }, beforeMs);
  assert.deepEqual(t0Before, {
    ok: true,
    amount: 1_200_000,
    itemName: "Đại biểu dự trực tiếp — Đại biểu",
    tierIndex: 0,
  });
  assert.deepEqual(Object.keys(t0Before).sort(), ["amount", "itemName", "ok", "tierIndex"]);

  assert.equal(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 1 }, beforeMs).amount, 500_000);
  assert.equal(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 2 }, beforeMs).amount, 500_000);

  // On/after 01.02.2027: 1.5M / 500k / 500k
  assert.deepEqual(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 0 }, atCutoffMs), {
    ok: true,
    amount: 1_500_000,
    itemName: "Đại biểu dự trực tiếp — Đại biểu",
    tierIndex: 0,
  });
  assert.equal(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 0 }, afterMs).amount, 1_500_000);
  assert.equal(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 1 }, afterMs).amount, 500_000);
  assert.equal(pricing.resolvePaymentCharge(entConfig, { "q-ent-tier": 2 }, afterMs).amount, 500_000);

  // getTierPricingInfo reflects Early Bird vs flat tier metadata
  const info0Before = pricing.getTierPricingInfo(entConfig, "0", beforeMs);
  assert.equal(info0Before.activeAmount, 1_200_000);
  assert.equal(info0Before.earlyBirdAmount, 1_200_000);
  assert.equal(info0Before.afterDeadlineAmount, 1_500_000);
  assert.equal(info0Before.hasEarlyBirdDiff, true);
  assert.equal(info0Before.isEarlyBirdActive, true);
  assert.equal(info0Before.benefits.length, 3);

  const info0After = pricing.getTierPricingInfo(entConfig, "0", afterMs);
  assert.equal(info0After.activeAmount, 1_500_000);
  assert.equal(info0After.isEarlyBirdActive, false);

  const info1 = pricing.getTierPricingInfo(entConfig, "1", beforeMs);
  assert.equal(info1.hasEarlyBirdDiff, false);
  assert.equal(info1.activeAmount, 500_000);

  // Transfer content substitution
  assert.equal(
    pricing.formatBankTransferContent(
      entConfig.bankInfo.transferTemplate,
      "BS. Trần Minh Tuấn",
    ),
    "BS. Trần Minh Tuấn - Tham gia HNKH Hội TMH Tp.HCM 2027",
  );
  assert.equal(
    pricing.formatBankTransferContent(entConfig.bankInfo.transferTemplate, ""),
    "Ho Ten - Tham gia HNKH Hội TMH Tp.HCM 2027",
  );
});

// ─── 3. Duplicate-Check Normalization & Toggle Logic Tests ────────────────────

test("duplicate-check.ts: email, VN phone, CCCD/CMND normalization and auto-detect/explicit/excluded toggles", () => {
  const { load } = createTsLoader();
  const dup = load("src/lib/duplicate-check.ts");

  assert.equal(dup.normalizeDuplicateValue("  Dr.Nguyen@Hospital.VN ", "email"), "dr.nguyen@hospital.vn");
  assert.equal(dup.normalizeDuplicateValue("not-an-email", "email"), null);

  assert.equal(dup.normalizeDuplicateValue("+84 912.345-678", "phone"), "0912345678");
  assert.equal(dup.normalizeDuplicateValue("84987654321", "phone"), "0987654321");
  assert.equal(dup.normalizeDuplicateValue("091234", "phone"), null); // incomplete while typing

  assert.equal(dup.normalizeDuplicateValue("079 090-123.456", "id_number"), "079090123456");
  assert.equal(dup.normalizeDuplicateValue("12345", "id_number"), null); // too short

  assert.equal(dup.normalizeDuplicateValue("  AB  123  ", "text"), "ab 123");
  assert.equal(dup.normalizeDuplicateValue("ab", "text"), null);

  const questions = [
    { id: "q-name", type: "text", text: "Họ và tên" },
    { id: "q-phone", type: "phone", text: "Số điện thoại" },
    { id: "q-email", type: "text", text: "Email nhận mã QR" },
    { id: "q-cccd", type: "text", text: "Số CCCD / CMND" },
    { id: "q-sec-phone", type: "phone", text: "SĐT người liên hệ khẩn cấp" },
  ];

  // Default: auto-detects email + phones only (NOT name or CCCD until opted in)
  const defaultMap = dup.resolveDuplicateCheckQuestionIds({ form_type: "registration", checkin_theme: null }, questions);
  assert.equal(defaultMap.get("q-phone"), "phone");
  assert.equal(defaultMap.get("q-email"), "email");
  assert.equal(defaultMap.get("q-sec-phone"), "phone");
  assert.equal(defaultMap.has("q-name"), false);
  assert.equal(defaultMap.has("q-cccd"), false);

  // Toggle ON CCCD, toggle OFF secondary phone
  let cfg = dup.toggleQuestionDuplicateCheck(null, questions[3], true);
  cfg = dup.toggleQuestionDuplicateCheck(cfg, questions[4], false);
  const customMap = dup.resolveDuplicateCheckQuestionIds(
    { form_type: "registration", checkin_theme: { duplicateCheck: cfg } },
    questions,
  );
  assert.equal(customMap.get("q-cccd"), "id_number");
  assert.equal(customMap.has("q-sec-phone"), false);
  assert.equal(customMap.get("q-phone"), "phone");
  assert.equal(customMap.get("q-email"), "email");

  // Master disable turns everything off
  const disabledMap = dup.resolveDuplicateCheckQuestionIds(
    { form_type: "registration", checkin_theme: { duplicateCheck: { enabled: false, questionIds: ["q-cccd"] } } },
    questions,
  );
  assert.equal(disabledMap.size, 0);
});

// ─── 4. POST /api/public/surveys/[id]/check-duplicate Tests ───────────────────

test("POST /api/public/surveys/[id]/check-duplicate enforces allowlist, normalized matching, ZERO PII, status priority, and IP rate limit", async () => {
  const surveyId = randomUUID();
  const qNameId = randomUUID();
  const qPhoneId = randomUUID();
  const qEmailId = randomUUID();
  const qCccdId = randomUUID();
  const secretRespId = randomUUID();

  const dbState = {
    surveys: [
      {
        id: surveyId,
        form_type: "registration",
        is_closed: false,
        close_at: null,
        checkin_theme: {
          duplicateCheck: {
            enabled: true,
            autoDetectEmailPhone: true,
            questionIds: [qCccdId],
          },
        },
      },
    ],
    survey_questions: [
      { id: qNameId, survey_id: surveyId, type: "text", text: "Họ và tên" },
      { id: qPhoneId, survey_id: surveyId, type: "phone", text: "Số điện thoại" },
      { id: qEmailId, survey_id: surveyId, type: "text", text: "Email" },
      { id: qCccdId, survey_id: surveyId, type: "text", text: "Số CCCD" },
    ],
    survey_responses: [
      {
        id: secretRespId,
        survey_id: surveyId,
        email: "paid.doctor@ent.vn",
        payment_status: "paid",
        answers: {
          [qNameId]: "PGS.TS Nguyễn Bí Mật",
          [qPhoneId]: "+84 912.345.678",
          [qEmailId]: "paid.doctor@ent.vn",
          [qCccdId]: "079 090 123 456",
        },
      },
      {
        id: randomUUID(),
        survey_id: surveyId,
        email: "pending.doc@ent.vn",
        payment_status: "pending",
        answers: {
          [qNameId]: "BS Chờ Thanh Toán",
          [qPhoneId]: "0988777666",
          [qEmailId]: "pending.doc@ent.vn",
          [qCccdId]: "079099888777",
        },
      },
      {
        id: randomUUID(),
        survey_id: surveyId,
        email: "free.guest@ent.vn",
        payment_status: "not_required",
        answers: {
          [qNameId]: "Khách Miễn Phí",
          [qPhoneId]: "0909111222",
          [qEmailId]: "free.guest@ent.vn",
        },
      },
    ],
  };

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const mockSupabase = { createClient: () => createInMemorySupabase(dbState) };
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": mockSupabase,
  });

  const dupServer = load("src/lib/server/duplicate-check.ts");
  dupServer.resetDuplicateRateLimiterForTests();
  const route = load("src/app/api/public/surveys/[id]/check-duplicate/route.ts");

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
    },
    async () => {
      const ctx = { params: Promise.resolve({ id: surveyId }) };

      // 1. Non-allowlisted question (Họ và tên) NEVER probes survey_responses
      const nameRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qNameId, value: "PGS.TS Nguyễn Bí Mật" },
        }),
        ctx,
      );
      assert.equal(nameRes.status, 200);
      assert.deepEqual(await nameRes.json(), { ok: true, duplicate: false });

      // 2. Normalized phone match returns paid status with ZERO PII
      const phoneRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qPhoneId, value: "0912345678" },
        }),
        ctx,
      );
      const phoneBody = await phoneRes.json();
      assert.equal(phoneRes.status, 200);
      assert.equal(phoneBody.duplicate, true);
      assert.equal(phoneBody.status, "paid");
      assert.equal(phoneBody.fieldKind, "phone");
      assert.equal(phoneBody.responseId, undefined);
      assert.equal(phoneBody.matchedResponseId, undefined);
      const serialized = JSON.stringify(phoneBody);
      assert.ok(!serialized.includes(secretRespId), "Must never leak responseId");
      assert.ok(!serialized.includes("Bí Mật"), "Must never leak guest name");
      assert.ok(!serialized.includes("paid.doctor@ent.vn"), "Must never leak guest email");

      // 3. Normalized CCCD match (spaces stripped)
      const cccdRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qCccdId, value: "079-090-123-456" },
        }),
        ctx,
      );
      const cccdBody = await cccdRes.json();
      assert.equal(cccdBody.duplicate, true);
      assert.equal(cccdBody.status, "paid");
      assert.equal(cccdBody.fieldKind, "id_number");

      // 4. Pending status distinct from registered
      const pendRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qEmailId, value: "PENDING.DOC@ent.vn" },
        }),
        ctx,
      );
      assert.equal((await pendRes.json()).status, "pending");

      const freeRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qEmailId, value: "free.guest@ent.vn" },
        }),
        ctx,
      );
      assert.equal((await freeRes.json()).status, "registered");

      // 5. Fresh unused value returns duplicate: false
      const clearRes = await route.POST(
        makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
          method: "POST",
          headers: { "x-forwarded-for": "10.0.0.1" },
          body: { questionId: qEmailId, value: "brand.new@ent.vn" },
        }),
        ctx,
      );
      assert.deepEqual(await clearRes.json(), { ok: true, duplicate: false });

      // 6. IP Rate limiting trips 429 + Retry-After after 30 req/min on same survey
      dupServer.resetDuplicateRateLimiterForTests();
      let got429 = false;
      for (let i = 0; i < 32; i++) {
        const res = await route.POST(
          makeNextRequest(`https://app.test/api/public/surveys/${surveyId}/check-duplicate`, {
            method: "POST",
            headers: { "x-forwarded-for": "203.0.113.9" },
            body: { questionId: qEmailId, value: `user${i}@ent.vn` },
          }),
          ctx,
        );
        if (res.status === 429) {
          got429 = true;
          assert.ok(Number(res.headers.get("retry-after")) >= 1);
          break;
        }
      }
      assert.equal(got429, true, "Expected 429 rate limit after 30 requests/min");
    },
  );
});

// ─── 5. POST /api/public/surveys/[id]/register Tests ──────────────────────────

test("POST /api/public/surveys/[id]/register enforces closed forms, cross-field duplicates, authoritative Early Bird bank transfer, and free-tier email", async () => {
  const surveyId = randomUUID();
  const qNameId = randomUUID();
  const qPhoneId = randomUUID();
  const qEmailId = randomUUID();
  const qCccdId = randomUUID();
  const qTierId = randomUUID();

  const sentEmails = [];
  const surveyRow = {
    id: surveyId,
    title: "Hội nghị Tai Mũi Họng TP.HCM 2027",
    form_type: "registration",
    is_closed: false,
    close_at: null,
    checkin_theme: {
      duplicateCheck: { enabled: true, autoDetectEmailPhone: true, questionIds: [qCccdId] },
    },
    payment_config: {
      enabled: true,
      paymentMethod: "bank_transfer",
      pricingMode: "by_choice",
      tierQuestionId: qTierId,
      earlyBirdDeadline: "2099-02-01T00:00:00+07:00",
      tierAmounts: { "0": 1_200_000, "1": 500_000, "2": 0 },
      tierAfterDeadlineAmounts: { "0": 1_500_000, "1": 500_000, "2": 0 },
      tierNames: { "0": "Đại biểu trực tiếp", "1": "BS Nội trú 2027", "2": "Khách mời VIP" },
      bankInfo: {
        bankBin: "970415",
        bankCode: "ICB",
        bankName: "VietinBank - CN TPHCM",
        accountName: "HIEP HOI Y HOC TPHCM-A04",
        accountNumber: "129000141011",
        transferTemplate: "{{name}} - Tham gia HNKH Hội TMH Tp.HCM 2027",
      },
    },
  };

  const dbState = {
    surveys: [surveyRow],
    survey_questions: [
      { id: qNameId, survey_id: surveyId, position: 0, type: "text", text: "Họ và tên" },
      { id: qPhoneId, survey_id: surveyId, position: 1, type: "phone", text: "Số điện thoại" },
      { id: qEmailId, survey_id: surveyId, position: 2, type: "text", text: "Email" },
      { id: qCccdId, survey_id: surveyId, position: 3, type: "text", text: "Số CCCD" },
      {
        id: qTierId,
        survey_id: surveyId,
        position: 4,
        type: "choice",
        text: "Hạng tham dự",
        options: ["Đại biểu trực tiếp", "BS Nội trú 2027", "Khách mời VIP"],
      },
    ],
    survey_responses: [],
  };

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => createInMemorySupabase(dbState) },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(opts) {
        sentEmails.push(opts);
        return { ok: true, messageId: "msg-1", provider: "resend" };
      },
    },
  });

  const route = load("src/app/api/public/surveys/[id]/register/route.ts");
  const ctx = { params: Promise.resolve({ id: surveyId }) };

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
      NEXT_PUBLIC_SITE_URL: "https://app.isolution.vn",
    },
    async () => {
      // 1. Bank transfer paid tier -> pending, authoritative Early Bird 1.2M, NO QR email yet
      const res1 = await route.POST(
        makeNextRequest(`https://app.isolution.vn/api/public/surveys/${surveyId}/register`, {
          method: "POST",
          body: {
            answers: {
              [qNameId]: "BS. Lê Hoàng Nam",
              [qPhoneId]: "0912345678",
              [qEmailId]: "nam@ent.vn",
              [qCccdId]: "079091000111",
              [qTierId]: 0,
            },
            email: "nam@ent.vn",
          },
        }),
        ctx,
      );
      const body1 = await res1.json();
      assert.equal(res1.status, 200);
      assert.equal(body1.ok, true);
      assert.equal(body1.duplicate, false);
      assert.equal(body1.paymentMethod, "bank_transfer");
      assert.equal(body1.paymentStatus, "pending");
      assert.equal(body1.paymentRequired, true);
      assert.equal(body1.paymentAmount, 1_200_000);
      assert.equal(body1.transferContent, "BS. Lê Hoàng Nam - Tham gia HNKH Hội TMH Tp.HCM 2027");
      assert.equal(body1.bankInfo.accountNumber, "129000141011");
      assert.equal(sentEmails.length, 0, "Pending bank transfer must NOT send QR check-in email yet");

      // 2. Cross-email duplicate via SAME phone/CCCD -> blocked cleanly with NO responseId leaked
      const dupPhoneRes = await route.POST(
        makeNextRequest(`https://app.isolution.vn/api/public/surveys/${surveyId}/register`, {
          method: "POST",
          body: {
            answers: {
              [qNameId]: "Người Khác",
              [qPhoneId]: "+84 912 345 678",
              [qEmailId]: "other.email@ent.vn",
              [qCccdId]: "079099999999",
              [qTierId]: 1,
            },
            email: "other.email@ent.vn",
          },
        }),
        ctx,
      );
      const dupPhoneBody = await dupPhoneRes.json();
      assert.equal(dupPhoneRes.status, 200);
      assert.equal(dupPhoneBody.duplicate, true);
      assert.equal(dupPhoneBody.fieldKind, "phone");
      assert.equal(dupPhoneBody.status, "pending");
      assert.equal(dupPhoneBody.responseId, undefined);
      assert.equal(dbState.survey_responses.length, 1);

      // 3. 0 VND free tier -> not_required + sends QR email in-process
      const freeRes = await route.POST(
        makeNextRequest(`https://app.isolution.vn/api/public/surveys/${surveyId}/register`, {
          method: "POST",
          body: {
            answers: {
              [qNameId]: "GS. Phạm Minh",
              [qPhoneId]: "0909888777",
              [qEmailId]: "vip@ent.vn",
              [qCccdId]: "079092000222",
              [qTierId]: 2,
            },
            email: "vip@ent.vn",
          },
        }),
        ctx,
      );
      const freeBody = await freeRes.json();
      assert.equal(freeRes.status, 200);
      assert.equal(freeBody.paymentStatus, "not_required");
      assert.equal(freeBody.paymentRequired, false);
      assert.equal(freeBody.paymentAmount, 0);
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].responseId, freeBody.responseId);

      // 4. Past Early Bird deadline -> server computes 1,500,000 automatically
      surveyRow.payment_config.earlyBirdDeadline = "2020-01-01T00:00:00+07:00";
      const lateRes = await route.POST(
        makeNextRequest(`https://app.isolution.vn/api/public/surveys/${surveyId}/register`, {
          method: "POST",
          body: {
            answers: {
              [qNameId]: "BS. Trễ Hạn",
              [qPhoneId]: "0933444555",
              [qEmailId]: "late@ent.vn",
              [qCccdId]: "079093000333",
              [qTierId]: 0,
            },
            email: "late@ent.vn",
          },
        }),
        ctx,
      );
      const lateBody = await lateRes.json();
      assert.equal(lateBody.paymentAmount, 1_500_000);
      assert.equal(lateBody.isEarlyBird, false);

      // 5. Closed form returns 403
      surveyRow.is_closed = true;
      const closedRes = await route.POST(
        makeNextRequest(`https://app.isolution.vn/api/public/surveys/${surveyId}/register`, {
          method: "POST",
          body: { answers: { [qNameId]: "A" } },
        }),
        ctx,
      );
      assert.equal(closedRes.status, 403);
    },
  );
});

// ─── 6. POST /api/payos/create-payment Guards Tests ───────────────────────────

test("POST /api/payos/create-payment rejects bank_transfer (400), blocks cross-email phone/CCCD dup (409), and preserves same-email pending resume", async () => {
  const surveyId = randomUUID();
  const qPhoneId = randomUUID();
  const qEmailId = randomUUID();
  const qCccdId = randomUUID();

  const surveyRow = {
    id: surveyId,
    title: "ENT PayOS",
    form_type: "registration",
    is_closed: false,
    close_at: null,
    checkin_theme: {
      duplicateCheck: { enabled: true, autoDetectEmailPhone: true, questionIds: [qCccdId] },
    },
    payment_config: {
      enabled: true,
      paymentMethod: "bank_transfer",
      amount: 1_200_000,
      bankInfo: {
        bankBin: "970415",
        bankName: "VietinBank",
        accountName: "HIEP HOI",
        accountNumber: "129000141011",
      },
    },
  };

  const dbState = {
    surveys: [surveyRow],
    events: [],
    survey_questions: [
      { id: qPhoneId, survey_id: surveyId, type: "phone", text: "Số điện thoại" },
      { id: qEmailId, survey_id: surveyId, type: "text", text: "Email" },
      { id: qCccdId, survey_id: surveyId, type: "text", text: "Số CCCD" },
    ],
    survey_responses: [
      {
        id: randomUUID(),
        survey_id: surveyId,
        email: "existing@ent.vn",
        payment_status: "pending",
        payment_amount: 1_200_000,
        payment_checkout_url: "https://pay.payos.vn/web/resume-existing",
        payment_raw: { expiredAt: Math.floor(Date.now() / 1000) + 3600 },
        submitted_at: new Date().toISOString(),
        answers: {
          [qPhoneId]: "0911222333",
          [qEmailId]: "existing@ent.vn",
          [qCccdId]: "079099111222",
        },
      },
    ],
  };

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => createInMemorySupabase(dbState) },
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.paymentRequests = {
            create: async (p) => ({
              status: "PENDING",
              amount: p.amount,
              orderCode: p.orderCode,
              paymentLinkId: "pl-1",
              checkoutUrl: "https://pay.payos.vn/web/new-link",
              expiredAt: p.expiredAt,
            }),
          };
        }
      },
    },
    "@/lib/server/checkin-email": { sendCheckinEmail: async () => ({ ok: true }) },
  });

  const route = load("src/app/api/payos/create-payment/route.ts");

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
      NEXT_PUBLIC_SITE_URL: "https://app.isolution.vn",
      PAYOS_CLIENT_ID: "cid",
      PAYOS_API_KEY: "akey",
      PAYOS_CHECKSUM_KEY: "ckey",
    },
    async () => {
      // 1. Rejects bank_transfer with 400
      const bankRes = await route.POST(
        makeNextRequest("https://app.isolution.vn/api/payos/create-payment", {
          method: "POST",
          body: { surveyId, answers: {}, email: "new@ent.vn" },
        }),
      );
      assert.equal(bankRes.status, 400);

      // Switch to PayOS mode
      surveyRow.payment_config = { enabled: true, paymentMethod: "payos", amount: 1_200_000 };

      // 2. Different email with existing CCCD/phone -> 409 duplicate blocked BEFORE insert!
      const dupRes = await route.POST(
        makeNextRequest("https://app.isolution.vn/api/payos/create-payment", {
          method: "POST",
          body: {
            surveyId,
            email: "second.email@ent.vn",
            answers: {
              [qPhoneId]: "0988111222",
              [qEmailId]: "second.email@ent.vn",
              [qCccdId]: "079 099 111 222",
            },
          },
        }),
      );
      const dupBody = await dupRes.json();
      assert.equal(dupRes.status, 409);
      assert.equal(dupBody.duplicate, true);
      assert.equal(dupBody.fieldKind, "id_number");
      assert.equal(dbState.survey_responses.length, 1);

      // 3. Same email with pending unexpired PayOS link -> resumes existing checkoutUrl cleanly
      const resumeRes = await route.POST(
        makeNextRequest("https://app.isolution.vn/api/payos/create-payment", {
          method: "POST",
          body: {
            surveyId,
            email: "existing@ent.vn",
            answers: {
              [qPhoneId]: "0911222333",
              [qEmailId]: "existing@ent.vn",
              [qCccdId]: "079099111222",
            },
          },
        }),
      );
      const resumeBody = await resumeRes.json();
      assert.equal(resumeRes.status, 200);
      assert.equal(resumeBody.duplicate, true);
      assert.equal(resumeBody.checkoutUrl, "https://pay.payos.vn/web/resume-existing");
    },
  );
});

// ─── 7. POST /api/admin/forms/[id]/confirm-payment Tests ──────────────────────

test("POST /api/admin/forms/[id]/confirm-payment rejects viewer (403), confirms pending->paid idempotently, stores payer details, and sends QR email once", async () => {
  const surveyId = randomUUID();
  const respId = randomUUID();
  const sentEmails = [];
  let authRole = "viewer";

  const dbState = {
    _missingPayerCols: false,
    survey_responses: [
      {
        id: respId,
        survey_id: surveyId,
        email: "delegate@ent.vn",
        payment_status: "pending",
        payment_amount: 1_200_000,
        payment_reference: null,
        payment_raw: { method: "bank_transfer", transferContent: "BS A - ENT 2027" },
        paid_at: null,
      },
    ],
  };

  const serviceClient = createInMemorySupabase(dbState);
  const { NextResponse, makeNextRequest } = createNextServerMock();

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@/lib/server/admin-api": {
      async authorizeAdminApi(_req, requireWrite) {
        if (requireWrite && authRole === "viewer") {
          return { error: "Chỉ admin hoặc owner mới được thao tác.", status: 403 };
        }
        return {
          service: serviceClient,
          email: "owner@isolution.vn",
          role: authRole,
          userId: "u-1",
        };
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(opts) {
        sentEmails.push(opts);
        return { ok: true, messageId: "qr-mail-1", provider: "resend" };
      },
    },
  });

  const route = load("src/app/api/admin/forms/[id]/confirm-payment/route.ts");
  const ctx = { params: Promise.resolve({ id: surveyId }) };

  await withEnv({ NEXT_PUBLIC_SITE_URL: "https://app.isolution.vn" }, async () => {
    // 1. Viewer rejected with 403
    const forbiddenRes = await route.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/forms/${surveyId}/confirm-payment`, {
        method: "POST",
        body: { responseId: respId },
      }),
      ctx,
    );
    assert.equal(forbiddenRes.status, 403);
    assert.equal(sentEmails.length, 0);

    // 2. Admin confirms payment (accepting W3 paymentReference/paymentPayerName/paymentPayerBank aliases!)
    authRole = "admin";
    const okRes = await route.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/forms/${surveyId}/confirm-payment`, {
        method: "POST",
        body: {
          responseId: respId,
          paymentReference: "FT27020112345",
          paymentPayerName: "NGUYEN VAN A",
          paymentPayerBank: "VietinBank",
          note: "Đã khớp sao kê VietinBank",
        },
      }),
      ctx,
    );
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.ok, true);
    assert.equal(okBody.alreadyPaid, false);
    assert.equal(okBody.paymentStatus, "paid");
    assert.equal(okBody.emailSent, true);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].responseId, respId);
    assert.equal(sentEmails[0].checkinUrl, `https://app.isolution.vn/checkin/${respId}`);

    const updated = dbState.survey_responses[0];
    assert.equal(updated.payment_status, "paid");
    assert.equal(updated.payment_reference, "FT27020112345");
    assert.equal(updated.payment_payer_name, "NGUYEN VAN A");
    assert.equal(updated.payment_payer_bank, "VietinBank");
    assert.equal(updated.payment_raw.manualConfirm.confirmedBy, "owner@isolution.vn");
    const firstPaidAt = updated.paid_at;
    assert.ok(firstPaidAt);

    // 3. Retry confirmation is strictly idempotent — NEVER modifies paid_at or sends duplicate email!
    const retryRes = await route.POST(
      makeNextRequest(`https://app.isolution.vn/api/admin/forms/${surveyId}/confirm-payment`, {
        method: "POST",
        body: { responseId: respId },
      }),
      ctx,
    );
    const retryBody = await retryRes.json();
    assert.equal(retryRes.status, 200);
    assert.equal(retryBody.alreadyPaid, true);
    assert.equal(retryBody.emailSent, false);
    assert.equal(sentEmails.length, 1, "Must NEVER send a duplicate QR email on retry");
    assert.equal(dbState.survey_responses[0].paid_at, firstPaidAt);
  });
});

// ─── 8. Inline "Khác" (Other) Choice Option Tests ─────────────────────────────

test("choice-other.ts & decoders: inline Other text formats cleanly across reports, attendance, and emails", () => {
  const { load } = createTsLoader();
  const choiceOther = load("src/lib/choice-other.ts");
  const reportExport = load("src/lib/report-export.ts");
  const attendanceDisplay = load("src/lib/attendance-display.ts");
  const emailTemplate = load("src/lib/email-template.ts");

  const opts = ["BS", "THS BS", "KHÁC"];
  const q = { id: "q-role", text: "CHỨC DANH", type: "choice", options: opts };

  assert.equal(choiceOther.getChoiceOtherOptionIndex(opts), 2);
  assert.equal(choiceOther.isChoiceOtherSelected(2, opts), true);
  assert.equal(choiceOther.isChoiceOtherSelected(0, opts), false);
  assert.equal(choiceOther.isChoiceOtherSelected([0, 2], opts), true);
  assert.equal(choiceOther.isOtherLikeOptionLabel("KHÁC"), true);
  assert.equal(choiceOther.isOtherLikeOptionLabel("Other"), true);
  assert.equal(choiceOther.isOtherLikeOptionLabel("BS CK2"), false);

  const answers = {
    "q-role": 2,
    "q-role__other": "Dược sĩ CK1",
  };

  assert.equal(
    choiceOther.formatChoiceOptionsWithOther([2], opts, choiceOther.getChoiceOtherText(answers, "q-role")),
    "KHÁC: Dược sĩ CK1",
  );
  assert.equal(
    choiceOther.formatChoiceOptionsWithOther([0, 2], opts, "Dược sĩ CK1"),
    "BS, KHÁC: Dược sĩ CK1",
  );
  assert.equal(reportExport.reportAnswer(2, q, answers), "KHÁC: Dược sĩ CK1");
  assert.equal(reportExport.reportAnswer(0, q, answers), "BS");
  assert.equal(attendanceDisplay.formatAttendanceAnswer(2, q, answers), "KHÁC: Dược sĩ CK1");

  const merged = emailTemplate.buildMergeValues(
    {
      answers,
      questions: [q],
      surveyTitle: "Hội nghị TMH",
    },
    false,
  );
  assert.equal(merged.chuc_danh, "KHÁC: Dược sĩ CK1");
  // Fallback name extraction must never treat __other text as attendee name when no name question exists
  assert.equal(emailTemplate.findAttendeeName({ "q-role": 2, "q-role__other": "Dược sĩ CK1" }, []), "");
});
