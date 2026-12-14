// node --test scripts/test-vnpay.cjs
// Comprehensive offline unit & API route test suite for VNPAY-QR v2.1.0 integration:
// 1. VNPAY signing, GMT+7 dates, IPv4 extraction, HMAC-SHA512 checksum & timing-safe verification
// 2. POST /api/vnpay/create-payment (method guards, min/max amount, 0 VND free tier, clean ReturnUrl,
//    duplicate email alreadyPaid zero-leak, pending resume, cross-email phone/CCCD block)
// 3. GET /api/vnpay/ipn — ALL 6 VNPAY SIT Test Cases (00, 01, 02, 04, 97, cancel 24 -> 00 -> 02)
// 4. GET /api/vnpay/return (invalid checksum 97, strictly read-only on valid return, QR after IPN)
// 5. GET /api/vnpay/status & querydr reconciliation (valid hash vs tampered response rejection)
// 6. POST /api/admin/events/[id]/portal/registrations/reconcile for VNPAY orders via querydr
// 7. Report export VNPAY column & payer metadata extraction
// Runs completely offline with mocked Supabase/fetch/email; zero real writes, requests, or emails.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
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
        if (rawBody === null) throw new Error("Empty body");
        return JSON.parse(rawBody);
      },
      async text() {
        return rawBody ?? "";
      },
    };
  }

  return { NextResponse: MockNextResponse, makeNextRequest };
}

function createInMemorySupabase(seed = {}) {
  const tables = {
    surveys: [...(seed.surveys ?? [])],
    survey_questions: [...(seed.survey_questions ?? [])],
    survey_responses: [...(seed.survey_responses ?? [])],
    events: [...(seed.events ?? [])],
  };

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((f) => {
        const val = row[f.col];
        if (f.op === "eq") return val === f.val;
        if (f.op === "neq") return val !== f.val;
        if (f.op === "gt") return String(val ?? "") > String(f.val ?? "");
        if (f.op === "ilike") {
          return typeof val === "string" && val.toLowerCase() === String(f.val).toLowerCase();
        }
        if (f.op === "in") return Array.isArray(f.val) && f.val.includes(val);
        if (f.op === "or") return true;
        return true;
      }),
    );
  }

  function makeBuilder(tableName) {
    const state = {
      mode: "select",
      filters: [],
      orderBy: null,
      limitNum: null,
      insertPayload: null,
      updatePayload: null,
      singleMode: null,
    };

    const execute = () => {
      const rows = tables[tableName] ?? [];
      if (state.mode === "insert") {
        const item = {
          id: state.insertPayload.id ?? randomUUID(),
          submitted_at: state.insertPayload.submitted_at ?? new Date().toISOString(),
          ...state.insertPayload,
        };
        rows.push(item);
        return { data: state.singleMode ? { ...item } : [{ ...item }], error: null };
      }

      if (state.mode === "update") {
        const matched = applyFilters(rows, state.filters);
        const updated = [];
        for (const row of matched) {
          Object.assign(row, state.updatePayload);
          updated.push({ ...row });
        }
        if (state.singleMode === "maybeSingle") {
          return { data: updated[0] ?? null, error: null };
        }
        if (state.singleMode === "single") {
          return updated[0]
            ? { data: updated[0], error: null }
            : { data: null, error: { message: "Row not found" } };
        }
        return { data: updated, error: null };
      }

      let matched = applyFilters(rows, state.filters);
      if (state.orderBy) {
        const { col, ascending } = state.orderBy;
        matched = [...matched].sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (state.limitNum !== null) {
        matched = matched.slice(0, state.limitNum);
      }

      // Join surveys(title, checkin_theme) when querying survey_responses
      const hydrated = matched.map((row) => {
        if (tableName === "survey_responses") {
          const survey = tables.surveys.find((s) => s.id === row.survey_id) ?? null;
          return {
            ...row,
            surveys: survey ? { title: survey.title, checkin_theme: survey.checkin_theme ?? null } : null,
          };
        }
        return { ...row };
      });

      if (state.singleMode === "single") {
        return hydrated[0]
          ? { data: hydrated[0], error: null }
          : { data: null, error: { message: "Not found" } };
      }
      if (state.singleMode === "maybeSingle") {
        return { data: hydrated[0] ?? null, error: null };
      }
      return { data: hydrated, error: null };
    };

    const builder = {
      select() { return builder; },
      insert(payload) { state.mode = "insert"; state.insertPayload = payload; return builder; },
      update(payload) { state.mode = "update"; state.updatePayload = payload; return builder; },
      eq(col, val) { state.filters.push({ op: "eq", col, val }); return builder; },
      neq(col, val) { state.filters.push({ op: "neq", col, val }); return builder; },
      gt(col, val) { state.filters.push({ op: "gt", col, val }); return builder; },
      ilike(col, val) { state.filters.push({ op: "ilike", col, val }); return builder; },
      in(col, val) { state.filters.push({ op: "in", col, val }); return builder; },
      or(expr) { state.filters.push({ op: "or", col: "", val: expr }); return builder; },
      order(col, opts = {}) { state.orderBy = { col, ascending: opts.ascending !== false }; return builder; },
      limit(n) { state.limitNum = n; return builder; },
      single() { state.singleMode = "single"; return Promise.resolve(execute()); },
      maybeSingle() { state.singleMode = "maybeSingle"; return Promise.resolve(execute()); },
      then(resolve, reject) { return Promise.resolve(execute()).then(resolve, reject); },
    };

    return builder;
  }

  return {
    tables,
    client: {
      from: (tableName) => makeBuilder(tableName),
    },
  };
}

function withEnv(overrides, fn) {
  const prev = {};
  for (const key of Object.keys(overrides)) {
    prev[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(overrides)) {
        if (prev[key] === undefined) delete process.env[key];
        else process.env[key] = prev[key];
      }
    });
}

const TEST_TMN_CODE = "PHILAOT9";
const TEST_SECRET = "VNPAY_SANDBOX_TEST_SECRET_KEY_1234567890";

// ─── 1. VNPAY Core Library Tests ─────────────────────────────────────────────

test("VNPAY core: GMT+7 date format, signing (%20 -> +), timing-safe verify & querydr hash", () => {
  const { load } = createTsLoader();
  const vnpay = load("src/lib/server/vnpay.ts");

  // 2026-12-09T09:15:30Z == 2026-12-09 16:15:30 GMT+7
  const utcDate = new Date("2026-12-09T09:15:30.000Z");
  assert.equal(vnpay.formatVnpayDate(utcDate), "20261209161530");
  assert.equal(vnpay.parseVnpayPayDate("20261209161530"), "2026-12-09 16:15:30");
  assert.equal(vnpay.parseVnpayPayDate("invalid"), null);

  // IPv4 extraction strips ::ffff: and rejects IPv6 loopback
  assert.equal(
    vnpay.extractVnpayClientIp({ headers: new Headers({ "x-forwarded-for": "::ffff:203.113.152.10, 10.0.0.1" }) }),
    "203.113.152.10",
  );
  assert.equal(
    vnpay.extractVnpayClientIp({ headers: new Headers({ "x-forwarded-for": "::1" }) }),
    "127.0.0.1",
  );

  // OrderInfo ASCII sanitization
  assert.equal(
    vnpay.sanitizeVnpayOrderInfo("Phí đăng ký Hội nghị TMH 2027!", 123456),
    "Phi dang ky Hoi nghi TMH 2027 CME-123456",
  );

  // Build signed payment URL & verify signature round-trip
  const built = vnpay.buildVnpayPaymentUrl(
    {
      tmnCode: TEST_TMN_CODE,
      hashSecret: TEST_SECRET,
      paymentUrl: vnpay.DEFAULT_VNPAY_PAYMENT_URL,
      apiUrl: vnpay.DEFAULT_VNPAY_API_URL,
      returnUrl: null,
    },
    {
      orderCode: 174202612345,
      amountVnd: 500_000,
      orderInfo: "Phí đăng ký hội thảo",
      returnUrl: "https://philao.com/payment/vnpay-return",
      ipAddr: "113.161.72.10",
      expiresInMinutes: 15,
      now: utcDate,
    },
  );

  assert.ok(built.checkoutUrl.startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?"));
  assert.ok(built.checkoutUrl.includes("vnp_OrderInfo=Phi+dang+ky+hoi+thao+CME-174202612345"));
  assert.ok(built.checkoutUrl.includes("vnp_Amount=50000000"));
  assert.ok(built.checkoutUrl.includes("vnp_TmnCode=PHILAOT9"));
  assert.ok(built.checkoutUrl.includes("vnp_CreateDate=20261209161530"));
  assert.ok(built.checkoutUrl.includes("vnp_ExpireDate=20261209163030"));

  const parsedUrl = new URL(built.checkoutUrl);
  const verifyOk = vnpay.verifyVnpaySignature(parsedUrl.searchParams, TEST_SECRET);
  assert.equal(verifyOk.valid, true);

  // Extra non-vnp_ param does not break verification
  parsedUrl.searchParams.set("utm_source", "test");
  assert.equal(vnpay.verifyVnpaySignature(parsedUrl.searchParams, TEST_SECRET).valid, true);

  // Tampering vnp_Amount fails verification
  parsedUrl.searchParams.set("vnp_Amount", "100000");
  assert.equal(vnpay.verifyVnpaySignature(parsedUrl.searchParams, TEST_SECRET).valid, false);

  // QueryDR response pipe-delimited hash verification (15-field & 13-field)
  const qPayload15 = {
    vnp_ResponseId: "resp123",
    vnp_Command: "querydr",
    vnp_ResponseCode: "00",
    vnp_Message: "Success",
    vnp_TmnCode: TEST_TMN_CODE,
    vnp_TxnRef: "174202612345",
    vnp_Amount: "50000000",
    vnp_BankCode: "NCB",
    vnp_PayDate: "20261209162000",
    vnp_TransactionNo: "14555666",
    vnp_TransactionType: "01",
    vnp_TransactionStatus: "00",
    vnp_OrderInfo: "Phi dang ky CME-174202612345",
    vnp_PromotionCode: "",
    vnp_PromotionAmount: "",
  };
  const pipe15 = Object.values(qPayload15).join("|");
  qPayload15.vnp_SecureHash = crypto
    .createHmac("sha512", TEST_SECRET)
    .update(Buffer.from(pipe15, "utf-8"))
    .digest("hex");
  assert.equal(vnpay.verifyVnpayQueryDrResponseHash(qPayload15, TEST_SECRET), true);

  // Tampering amount rejects querydr hash
  assert.equal(
    vnpay.verifyVnpayQueryDrResponseHash({ ...qPayload15, vnp_Amount: "99999900" }, TEST_SECRET),
    false,
  );
});

// ─── 2. POST /api/vnpay/create-payment Tests ─────────────────────────────────

test("POST /api/vnpay/create-payment enforces guards, free tier, signed checkout, duplicate resume & cross-email dup", async () => {
  const SURVEY_ID = "11111111-1111-4111-8111-111111111111";
  const Q_NAME = "22222222-2222-4222-8222-222222222221";
  const Q_EMAIL = "22222222-2222-4222-8222-222222222222";
  const Q_PHONE = "22222222-2222-4222-8222-222222222223";
  const Q_TIER = "22222222-2222-4222-8222-222222222224";

  const surveyRow = {
    id: SURVEY_ID,
    title: "Hội nghị CME VNPAY 2026",
    form_type: "registration",
    is_closed: false,
    close_at: null,
    checkin_theme: null,
    payment_config: { enabled: true, paymentMethod: "payos", amount: 500_000 },
  };

  const db = createInMemorySupabase({
    surveys: [surveyRow],
    survey_questions: [
      { id: Q_NAME, survey_id: SURVEY_ID, type: "text", text: "Họ và tên" },
      { id: Q_EMAIL, survey_id: SURVEY_ID, type: "text", text: "Email" },
      { id: Q_PHONE, survey_id: SURVEY_ID, type: "phone", text: "Số điện thoại" },
      { id: Q_TIER, survey_id: SURVEY_ID, type: "choice", text: "Hạng vé" },
    ],
    survey_responses: [
      {
        id: "33333333-3333-4333-8333-333333333301",
        survey_id: SURVEY_ID,
        email: "paid@bv.vn",
        answers: { [Q_NAME]: "BS Đã Thanh Toán", [Q_EMAIL]: "paid@bv.vn", [Q_PHONE]: "0901234567", [Q_TIER]: 0 },
        payment_status: "paid",
        payment_amount: 500_000,
        payment_order_code: 910001,
        submitted_at: "2026-12-09T08:00:00Z",
      },
    ],
  });

  const sentEmails = [];
  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => db.client },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
  });

  const route = load("src/app/api/vnpay/create-payment/route.ts");

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      NEXT_PUBLIC_SITE_URL: "https://philao.com",
      VNPAY_TMN_CODE: TEST_TMN_CODE,
      VNPAY_HASH_SECRET: TEST_SECRET,
      VNPAY_PAYMENT_URL: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
      VNPAY_RETURN_URL: undefined,
    },
    async () => {
      // 1. Rejects PayOS-configured form with 400
      const resPayos = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: { surveyId: SURVEY_ID, answers: { [Q_NAME]: "Test" }, email: "a@bv.vn" },
        }),
      );
      assert.equal(resPayos.status, 400);

      // 2. Switch survey to VNPAY tiered pricing (tier 0 = 500,000đ, tier 1 = 0đ free, tier 2 = 3,000đ too low)
      surveyRow.payment_config = {
        enabled: true,
        paymentMethod: "vnpay",
        pricingMode: "by_choice",
        tierQuestionId: Q_TIER,
        tierAmounts: { "0": 500_000, "1": 0, "2": 3_000 },
        tierNames: { "0": "Bác sĩ", "1": "Báo cáo viên", "2": "Test nhỏ" },
        expiresInMinutes: 30,
      };

      // Rejects amount < 5,000 VND
      const resLow = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "BS Nhỏ", [Q_EMAIL]: "low@bv.vn", [Q_PHONE]: "0909999000", [Q_TIER]: 2 },
            email: "low@bv.vn",
          },
        }),
      );
      assert.equal(resLow.status, 400);

      // 3. Duplicate alreadyPaid email -> ok:true, alreadyPaid:true, ZERO responseId leak
      const resAlreadyPaid = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "Hacker", [Q_EMAIL]: "paid@bv.vn", [Q_TIER]: 0 },
            email: "paid@bv.vn",
          },
        }),
      );
      assert.equal(resAlreadyPaid.status, 200);
      const paidBody = await resAlreadyPaid.json();
      assert.equal(paidBody.alreadyPaid, true);
      assert.equal(paidBody.responseId, undefined);

      // 4. Cross-email duplicate phone -> 409 blocked
      const resPhoneDup = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "Other Email", [Q_EMAIL]: "new@bv.vn", [Q_PHONE]: "0901234567", [Q_TIER]: 0 },
            email: "new@bv.vn",
          },
        }),
      );
      assert.equal(resPhoneDup.status, 409);

      // 5. Free 0 VND tier -> paymentRequired:false + sends QR email immediately
      const resFree = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "PGS Báo Cáo Viên", [Q_EMAIL]: "vip@bv.vn", [Q_PHONE]: "0912345678", [Q_TIER]: 1 },
            email: "vip@bv.vn",
          },
        }),
      );
      assert.equal(resFree.status, 200);
      const freeBody = await resFree.json();
      assert.equal(freeBody.paymentRequired, false);
      assert.ok(freeBody.responseId);
      assert.equal(sentEmails.length, 1);

      // 6. Paid tier -> creates pending VNPAY order with signed checkoutUrl & clean vnp_ReturnUrl
      const resCreate = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          headers: { "x-forwarded-for": "14.161.22.5" },
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "BS Nguyễn Văn A", [Q_EMAIL]: "bs.a@bv.vn", [Q_PHONE]: "0988777666", [Q_TIER]: 0 },
            email: "bs.a@bv.vn",
            eventSlug: "hoi-nghi-2026",
          },
        }),
      );
      assert.equal(resCreate.status, 200);
      const createBody = await resCreate.json();
      assert.equal(createBody.ok, true);
      assert.equal(createBody.paymentRequired, true);
      assert.ok(createBody.orderCode > 0);
      assert.ok(createBody.checkoutUrl.startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?"));

      const checkoutParsed = new URL(createBody.checkoutUrl);
      assert.equal(checkoutParsed.searchParams.get("vnp_TmnCode"), TEST_TMN_CODE);
      assert.equal(checkoutParsed.searchParams.get("vnp_Amount"), "50000000");
      assert.equal(checkoutParsed.searchParams.get("vnp_TxnRef"), String(createBody.orderCode));
      assert.equal(checkoutParsed.searchParams.get("vnp_ReturnUrl"), "https://philao.com/payment/vnpay-return");
      assert.equal(checkoutParsed.searchParams.get("vnp_IpAddr"), "14.161.22.5");

      // 7. Same email retries while pending & unexpired -> resumes same checkoutUrl cleanly
      const resResume = await route.POST(
        makeNextRequest("https://philao.com/api/vnpay/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: { [Q_NAME]: "BS Nguyễn Văn A", [Q_EMAIL]: "bs.a@bv.vn", [Q_PHONE]: "0988777666", [Q_TIER]: 0 },
            email: "bs.a@bv.vn",
          },
        }),
      );
      assert.equal(resResume.status, 200);
      const resumeBody = await resResume.json();
      assert.equal(resumeBody.duplicate, true);
      assert.equal(resumeBody.checkoutUrl, createBody.checkoutUrl);
    },
  );
});

// ─── 3. GET /api/vnpay/ipn & GET /api/vnpay/return — ALL VNPAY SIT Cases ─────

test("VNPAY SIT: IPN (00, 01, 02, 04, 97, cancel 24) and read-only Return URL verification", async () => {
  const SURVEY_ID = "44444444-4444-4444-8444-444444444444";
  const RESP_SUCCESS_ID = "55555555-5555-4555-8555-555555555501";
  const RESP_CANCEL_ID = "55555555-5555-4555-8555-555555555502";

  const db = createInMemorySupabase({
    surveys: [
      {
        id: SURVEY_ID,
        title: "Hội nghị VNPAY SIT",
        form_type: "registration",
        checkin_theme: { qr: { darkColor: "#000000" } },
      },
    ],
    survey_responses: [
      {
        id: RESP_SUCCESS_ID,
        survey_id: SURVEY_ID,
        email: "sit-ok@bv.vn",
        answers: {},
        payment_status: "pending",
        payment_amount: 250_000,
        payment_order_code: 99000111,
        payment_link_id: "vnpay:20261209161500",
        payment_checkout_url: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?mock=1",
        payment_raw: { provider: "vnpay", createDate: "20261209161500", eventSlug: "sit-event" },
        submitted_at: "2026-12-09T09:15:00Z",
        paid_at: null,
      },
      {
        id: RESP_CANCEL_ID,
        survey_id: SURVEY_ID,
        email: "sit-cancel@bv.vn",
        answers: {},
        payment_status: "pending",
        payment_amount: 300_000,
        payment_order_code: 99000222,
        payment_link_id: "vnpay:20261209161600",
        payment_raw: { provider: "vnpay", createDate: "20261209161600" },
        submitted_at: "2026-12-09T09:16:00Z",
        paid_at: null,
      },
    ],
  });

  const sentEmails = [];
  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => db.client },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
  });

  const vnpay = load("src/lib/server/vnpay.ts");
  const ipnRoute = load("src/app/api/vnpay/ipn/route.ts");
  const returnRoute = load("src/app/api/vnpay/return/route.ts");

  function buildSignedVnpQuery(params, secret = TEST_SECRET) {
    const { queryString } = vnpay.signVnpayParams(params, secret);
    return queryString;
  }

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      NEXT_PUBLIC_SITE_URL: "https://philao.com",
      VNPAY_TMN_CODE: TEST_TMN_CODE,
      VNPAY_HASH_SECRET: TEST_SECRET,
    },
    async () => {
      const successParams = {
        vnp_TmnCode: TEST_TMN_CODE,
        vnp_Amount: "25000000",
        vnp_BankCode: "NCB",
        vnp_BankTranNo: "VNP14555001",
        vnp_CardType: "ATM",
        vnp_OrderInfo: "Thanh toan CME-99000111",
        vnp_PayDate: "20261209161800",
        vnp_ResponseCode: "00",
        vnp_TransactionNo: "14555001",
        vnp_TransactionStatus: "00",
        vnp_TxnRef: "99000111",
      };

      // A. Return URL with tampered hash -> validSignature:false, code:97
      const badReturnQs = buildSignedVnpQuery(successParams, "WRONG_SECRET");
      const badReturnRes = await returnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/return?${badReturnQs}`),
      );
      const badReturnJson = await badReturnRes.json();
      assert.equal(badReturnJson.validSignature, false);
      assert.equal(badReturnJson.code, "97");

      // B. Valid Return URL BEFORE IPN -> verifies cleanly, MUST STAY READ-ONLY (pending in DB!)
      const okReturnQs = buildSignedVnpQuery(successParams);
      const preIpnReturnRes = await returnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/return?${okReturnQs}`),
      );
      const preIpnReturnJson = await preIpnReturnRes.json();
      assert.equal(preIpnReturnJson.validSignature, true);
      assert.equal(preIpnReturnJson.vnpSuccess, true);
      assert.equal(preIpnReturnJson.paymentStatus, "pending");
      assert.equal(preIpnReturnJson.checkinUrl, null);
      assert.equal(db.tables.survey_responses[0].payment_status, "pending");

      // SIT Case 3: IPN Invalid Checksum -> HTTP 200, RspCode "97"
      const badIpnRes = await ipnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/ipn?${badReturnQs}`),
      );
      assert.equal(badIpnRes.status, 200);
      assert.equal((await badIpnRes.json()).RspCode, "97");

      // SIT Case 4: IPN Order Not Found (numeric & non-numeric) -> HTTP 200, RspCode "01"
      const notFoundQs1 = buildSignedVnpQuery({ ...successParams, vnp_TxnRef: "99999999" });
      assert.equal(
        (await (await ipnRoute.GET(makeNextRequest(`https://philao.com/api/vnpay/ipn?${notFoundQs1}`))).json()).RspCode,
        "01",
      );
      const notFoundQs2 = buildSignedVnpQuery({ ...successParams, vnp_TxnRef: "INVALID_ORDER_ABC" });
      assert.equal(
        (await (await ipnRoute.GET(makeNextRequest(`https://philao.com/api/vnpay/ipn?${notFoundQs2}`))).json()).RspCode,
        "01",
      );

      // SIT Case 5: IPN Invalid Amount (underpaid AND overpaid) -> HTTP 200, RspCode "04"
      const underQs = buildSignedVnpQuery({ ...successParams, vnp_Amount: "10000000" });
      assert.equal(
        (await (await ipnRoute.GET(makeNextRequest(`https://philao.com/api/vnpay/ipn?${underQs}`))).json()).RspCode,
        "04",
      );
      const overQs = buildSignedVnpQuery({ ...successParams, vnp_Amount: "50000000" });
      assert.equal(
        (await (await ipnRoute.GET(makeNextRequest(`https://philao.com/api/vnpay/ipn?${overQs}`))).json()).RspCode,
        "04",
      );
      assert.equal(db.tables.survey_responses[0].payment_status, "pending");

      // SIT Case 1: IPN Valid Success -> HTTP 200, RspCode "00", updates DB to paid + sends QR email!
      const okIpnRes = await ipnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/ipn?${okReturnQs}`),
      );
      assert.equal(okIpnRes.status, 200);
      assert.deepEqual(await okIpnRes.json(), { RspCode: "00", Message: "Confirm Success" });
      assert.equal(db.tables.survey_responses[0].payment_status, "paid");
      assert.equal(db.tables.survey_responses[0].payment_reference, "14555001");
      assert.equal(db.tables.survey_responses[0].payment_payer_bank, "NCB (ATM)");
      assert.equal(db.tables.survey_responses[0].payment_transaction_datetime, "2026-12-09 16:18:00");
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].responseId, RESP_SUCCESS_ID);

      // SIT Case 2: Duplicate IPN on confirmed order -> HTTP 200, RspCode "02", NO second email!
      const dupIpnRes = await ipnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/ipn?${okReturnQs}`),
      );
      assert.equal(dupIpnRes.status, 200);
      assert.deepEqual(await dupIpnRes.json(), { RspCode: "02", Message: "Order already confirmed" });
      assert.equal(sentEmails.length, 1);

      // C. Return URL AFTER IPN -> now reveals checkinUrl & qrStyle!
      const postIpnReturnRes = await returnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/return?${okReturnQs}`),
      );
      const postIpnReturnJson = await postIpnReturnRes.json();
      assert.equal(postIpnReturnJson.paymentStatus, "paid");
      assert.equal(postIpnReturnJson.checkinUrl, `https://philao.com/checkin/${RESP_SUCCESS_ID}`);
      assert.deepEqual(postIpnReturnJson.qrStyle, { darkColor: "#000000" });

      // SIT Case 6: Cancelled transaction (ResponseCode 24) -> RspCode "00", status="cancelled", no email, then retry -> "02"
      const cancelQs = buildSignedVnpQuery({
        vnp_TmnCode: TEST_TMN_CODE,
        vnp_Amount: "30000000",
        vnp_BankCode: "NCB",
        vnp_OrderInfo: "Thanh toan CME-99000222",
        vnp_PayDate: "20261209161900",
        vnp_ResponseCode: "24",
        vnp_TransactionNo: "0",
        vnp_TransactionStatus: "02",
        vnp_TxnRef: "99000222",
      });
      const cancelRes1 = await ipnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/ipn?${cancelQs}`),
      );
      assert.deepEqual(await cancelRes1.json(), { RspCode: "00", Message: "Confirm Success" });
      assert.equal(db.tables.survey_responses[1].payment_status, "cancelled");
      assert.equal(sentEmails.length, 1);

      const cancelRes2 = await ipnRoute.GET(
        makeNextRequest(`https://philao.com/api/vnpay/ipn?${cancelQs}`),
      );
      assert.deepEqual(await cancelRes2.json(), { RspCode: "02", Message: "Order already confirmed" });
    },
  );
});

// ─── 4. QueryDR Status & Admin Portal Reconciliation Tests ───────────────────

test("VNPAY status(?reconcile=1) and Admin Portal reconcile use querydr with response hash verification", async () => {
  const EVENT_ID = "66666666-6666-4666-8666-666666666666";
  const SURVEY_ID = "77777777-7777-4777-8777-777777777777";
  const RESP_1 = "88888888-8888-4888-8888-888888888801";
  const RESP_2 = "88888888-8888-4888-8888-888888888802";

  const db = createInMemorySupabase({
    events: [{ id: EVENT_ID, name: "Hội nghị VNPAY", slug: "vnpay-2026", primary_survey_id: SURVEY_ID }],
    surveys: [{ id: SURVEY_ID, title: "Form VNPAY", payment_config: { enabled: true, paymentMethod: "vnpay", amount: 400_000 } }],
    survey_responses: [
      {
        id: RESP_1,
        survey_id: SURVEY_ID,
        email: "reconcile1@bv.vn",
        answers: {},
        payment_status: "pending",
        payment_amount: 400_000,
        payment_order_code: 99110001,
        payment_link_id: "vnpay:20261209160000",
        payment_raw: { provider: "vnpay", createDate: "20261209160000" },
        submitted_at: "2026-12-09T09:00:00Z",
        paid_at: null,
      },
      {
        id: RESP_2,
        survey_id: SURVEY_ID,
        email: "reconcile2@bv.vn",
        answers: {},
        payment_status: "pending",
        payment_amount: 400_000,
        payment_order_code: 99110002,
        payment_link_id: "vnpay:20261209160500",
        payment_raw: { provider: "vnpay", createDate: "20261209160500" },
        submitted_at: "2026-12-09T09:05:00Z",
        paid_at: null,
      },
    ],
  });

  function signQueryDrResponse(obj, secret = TEST_SECRET) {
    const data = [
      obj.vnp_ResponseId,
      obj.vnp_Command,
      obj.vnp_ResponseCode,
      obj.vnp_Message,
      obj.vnp_TmnCode,
      obj.vnp_TxnRef,
      obj.vnp_Amount,
      obj.vnp_BankCode,
      obj.vnp_PayDate,
      obj.vnp_TransactionNo,
      obj.vnp_TransactionType,
      obj.vnp_TransactionStatus,
      obj.vnp_OrderInfo,
      obj.vnp_PromotionCode ?? "",
      obj.vnp_PromotionAmount ?? "",
    ].join("|");
    return {
      ...obj,
      vnp_SecureHash: crypto.createHmac("sha512", secret).update(Buffer.from(data, "utf-8")).digest("hex"),
    };
  }

  const origFetch = global.fetch;
  const queryDrCalls = [];
  global.fetch = async (url, init) => {
    const reqBody = JSON.parse(init.body);
    queryDrCalls.push({ url, reqBody });

    if (reqBody.vnp_TxnRef === "99110001") {
      // Valid paid querydr response
      const resp = signQueryDrResponse({
        vnp_ResponseId: "QRESP-1",
        vnp_Command: "querydr",
        vnp_ResponseCode: "00",
        vnp_Message: "Success",
        vnp_TmnCode: TEST_TMN_CODE,
        vnp_TxnRef: "99110001",
        vnp_Amount: "40000000",
        vnp_BankCode: "NCB",
        vnp_PayDate: "20261209160200",
        vnp_TransactionNo: "14599001",
        vnp_TransactionType: "01",
        vnp_TransactionStatus: "00",
        vnp_OrderInfo: reqBody.vnp_OrderInfo,
        vnp_PromotionCode: "",
        vnp_PromotionAmount: "",
      });
      return { ok: true, async json() { return resp; } };
    }

    // Order 99110002 returns tampered signature -> MUST be rejected!
    const badResp = signQueryDrResponse(
      {
        vnp_ResponseId: "QRESP-2",
        vnp_Command: "querydr",
        vnp_ResponseCode: "00",
        vnp_Message: "Success",
        vnp_TmnCode: TEST_TMN_CODE,
        vnp_TxnRef: "99110002",
        vnp_Amount: "40000000",
        vnp_BankCode: "NCB",
        vnp_PayDate: "20261209160600",
        vnp_TransactionNo: "14599002",
        vnp_TransactionType: "01",
        vnp_TransactionStatus: "00",
        vnp_OrderInfo: reqBody.vnp_OrderInfo,
      },
      "TAMPERED_SECRET",
    );
    return { ok: true, async json() { return badResp; } };
  };

  const sentEmails = [];
  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => db.client },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
    "@/lib/server/admin-api": {
      async authorizeAdminApi() {
        return { userId: "admin-1", email: "admin@philao.com", role: "admin", service: db.client };
      },
    },
  });

  const statusRoute = load("src/app/api/vnpay/status/route.ts");
  const reconcileRoute = load("src/app/api/admin/events/[id]/portal/registrations/reconcile/route.ts");

  try {
    await withEnv(
      {
        NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
        NEXT_PUBLIC_SITE_URL: "https://philao.com",
        // PayOS intentionally unset — VNPAY reconciliation must still work!
        PAYOS_CLIENT_ID: undefined,
        PAYOS_API_KEY: undefined,
        PAYOS_CHECKSUM_KEY: undefined,
        VNPAY_TMN_CODE: TEST_TMN_CODE,
        VNPAY_HASH_SECRET: TEST_SECRET,
      },
      async () => {
        // 1. Default status poll without reconcile=1 stays read-only (0 querydr calls)
        const pollRes = await statusRoute.GET(
          makeNextRequest(`https://philao.com/api/vnpay/status?responseId=${RESP_1}`),
        );
        const pollJson = await pollRes.json();
        assert.equal(pollJson.paymentStatus, "pending");
        assert.equal(queryDrCalls.length, 0);

        // 2. Admin reconcile triggers querydr for both VNPAY orders:
        //    RESP_1 transitions pending -> paid + sends email; RESP_2 tampered hash fails safely!
        const recRes = await reconcileRoute.POST(
          makeNextRequest(`https://philao.com/api/admin/events/${EVENT_ID}/portal/registrations/reconcile`, {
            method: "POST",
            body: {},
          }),
          { params: Promise.resolve({ id: EVENT_ID }) },
        );
        assert.equal(recRes.status, 200);
        const recJson = await recRes.json();
        assert.equal(recJson.ok, true);
        assert.equal(recJson.scanned, 2);
        assert.equal(recJson.transitionedToPaid, 1);
        assert.equal(recJson.failedCount, 1);
        assert.equal(db.tables.survey_responses[0].payment_status, "paid");
        assert.equal(db.tables.survey_responses[0].payment_reference, "14599001");
        assert.equal(db.tables.survey_responses[1].payment_status, "pending");
        assert.equal(sentEmails.length, 1);
      },
    );
  } finally {
    global.fetch = origFetch;
  }
});

// ─── 5. Report Export VNPAY Column & Fallback Metadata ───────────────────────

test("buildReportExport uses 'Mã giao dịch VNPAY' and extracts VNPAY payer metadata cleanly", () => {
  const { load } = createTsLoader();
  const { buildReportExport } = load("src/lib/report-export.ts");

  const analytics = {
    survey: {
      id: "s1",
      title: "Hội nghị VNPAY",
      payment_config: { enabled: true, paymentMethod: "vnpay", amount: 500_000 },
      checkin_theme: null,
    },
    questions: [{ id: "q1", text: "Họ và tên", type: "text", options: null, is_hall_selector: false }],
    responses: [
      {
        id: "r1",
        answers: { q1: "BS Trần Văn B" },
        submitted_at: "2026-12-09T09:00:00Z",
        checked_in: false,
        payment_status: "paid",
        payment_amount: 500_000,
        payment_order_code: 99123456,
        payment_reference: null,
        payment_payer_bank: null,
        payment_raw: {
          provider: "vnpay",
          ipn: {
            vnp_TransactionNo: "14600777",
            vnp_BankCode: "NCB",
            vnp_CardType: "ATM",
            vnp_BankTranNo: "VNP14600777",
            vnp_PayDate: "20261209162500",
          },
        },
        paid_at: "2026-12-09T09:25:00Z",
      },
    ],
  };

  const table = buildReportExport(analytics, analytics.responses);
  assert.ok(table.headers.includes("Mã giao dịch VNPAY"));
  assert.equal(table.rows[0][table.headers.indexOf("Mã giao dịch VNPAY")], "99123456");
  assert.equal(table.rows[0][table.headers.indexOf("Mã tham chiếu ngân hàng")], "14600777");
  assert.equal(table.rows[0][table.headers.indexOf("Ngân hàng")], "NCB (ATM)");
  assert.equal(table.rows[0][table.headers.indexOf("Số TK chuyển")], "VNP14600777");
  assert.equal(table.rows[0][table.headers.indexOf("Thời gian GD ngân hàng")], "2026-12-09 16:25:00");
});

// ─── 6. Switching Payment Provider (VNPAY -> PayOS) Must Not Reuse Old Link ──

test("POST /api/payos/create-payment regenerates a fresh PayOS link instead of resuming a pending VNPAY link", async () => {
  const SURVEY_ID = "99999999-9999-4999-8999-999999999999";
  const RESP_ID = "99999999-9999-4999-8999-999999999901";

  const db = createInMemorySupabase({
    surveys: [
      {
        id: SURVEY_ID,
        title: "Form đổi từ VNPAY về PayOS",
        form_type: "registration",
        is_closed: false,
        close_at: null,
        checkin_theme: null,
        payment_config: { enabled: true, paymentMethod: "payos", amount: 5_000, expiresInMinutes: 60 },
      },
    ],
    survey_responses: [
      {
        id: RESP_ID,
        survey_id: SURVEY_ID,
        email: "switch@bv.vn",
        answers: {},
        payment_status: "pending",
        payment_amount: 5_000,
        payment_order_code: 88001122,
        payment_link_id: "vnpay:20261214100632",
        payment_checkout_url: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=88001122",
        payment_raw: {
          provider: "vnpay",
          expiredAt: Math.floor(Date.now() / 1000) + 3600,
        },
        submitted_at: new Date().toISOString(),
      },
    ],
  });

  let payosCreateCalls = 0;
  const { NextResponse, makeNextRequest } = createNextServerMock();
  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": { createClient: () => db.client },
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.paymentRequests = {
            create: async (args) => {
              payosCreateCalls += 1;
              return {
                status: "PENDING",
                amount: args.amount,
                orderCode: args.orderCode,
                paymentLinkId: "payos-fresh-link-id",
                checkoutUrl: "https://pay.payos.vn/web/fresh-payos-order",
                expiredAt: args.expiredAt,
              };
            },
          };
        }
      },
    },
  });

  const payosCreateRoute = load("src/app/api/payos/create-payment/route.ts");

  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      NEXT_PUBLIC_SITE_URL: "https://dangky.hoithaotructuyen.net",
      PAYOS_CLIENT_ID: "cid",
      PAYOS_API_KEY: "akey",
      PAYOS_CHECKSUM_KEY: "ckey",
    },
    async () => {
      const res = await payosCreateRoute.POST(
        makeNextRequest("https://dangky.hoithaotructuyen.net/api/payos/create-payment", {
          method: "POST",
          body: {
            surveyId: SURVEY_ID,
            answers: {},
            email: "switch@bv.vn",
          },
        }),
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(payosCreateCalls, 1);
      assert.equal(body.checkoutUrl, "https://pay.payos.vn/web/fresh-payos-order");
      assert.equal(db.tables.survey_responses[0].payment_checkout_url, "https://pay.payos.vn/web/fresh-payos-order");
      assert.equal(db.tables.survey_responses[0].payment_link_id, "payos-fresh-link-id");
    },
  );
});
