// node --test scripts/test-event-landing.cjs
// Comprehensive unit & route regression suite for Event Landing Pages,
// custom-domain proxy routing, HMAC draft previews, tiered PayOS checkout/webhooks,
// and admin draft/published snapshot isolation. Runs completely offline with mocked DB/PayOS.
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
    const bodyText = opts.body !== undefined
      ? (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body))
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

// ─── 1. Vietnamese Slug & Custom Domain Normalization ────────────────────────

test("Vietnamese slug generation handles đ/Đ, diacritics, reserved routes, and bounds", () => {
  const { load } = createTsLoader();
  const slugMod = load("src/lib/landing/slug.ts");

  assert.equal(
    slugMod.slugifyVietnamese("Hội thảo Khoa học Y tế Đà Nẵng 2026 — Đột phá CME!"),
    "hoi-thao-khoa-hoc-y-te-da-nang-2026-dot-pha-cme",
  );
  assert.equal(slugMod.slugifyVietnamese("ĐẠI HỘI ĐIỀU DƯỠNG"), "dai-hoi-dieu-duong");
  assert.equal(slugMod.slugifyVietnamese("admin"), "admin-event");
  assert.equal(slugMod.slugifyVietnamese("checkin"), "checkin-event");
  assert.equal(slugMod.slugifyVietnamese("AB"), "su-kien-ab");
  assert.equal(slugMod.slugifyVietnamese("!!!"), "su-kien-moi");
  assert.ok(slugMod.slugifyVietnamese("a".repeat(120)).length <= 80);

  assert.equal(slugMod.isValidSlug("hoi-thao-2026"), true);
  assert.equal(slugMod.isValidSlug("ab"), false);
  assert.equal(slugMod.isValidSlug("a".repeat(81)), false);
  assert.equal(slugMod.isValidSlug("Hoi-Thao"), false);
  assert.equal(slugMod.isValidSlug("admin"), false);
  assert.equal(slugMod.isValidSlug("domain-not-found"), false);
  assert.equal(slugMod.validateSlug("api").ok, false);
  assert.equal(slugMod.validateSlug("hoi-thao-huna-2026").ok, true);
});

test("normalizeCustomDomain accepts valid subdomains and blocks unsafe/platform hosts", () => {
  const { load } = createTsLoader();
  const slugMod = load("src/lib/landing/slug.ts");
  const opts = { platformHosts: ["https://app.isolution.vn"] };

  assert.deepEqual(slugMod.normalizeCustomDomain("HoiThao.PhiLao.VN.", opts), {
    ok: true,
    domain: "hoithao.philao.vn",
  });
  assert.deepEqual(slugMod.normalizeCustomDomain("   ", opts), { ok: true, domain: null });
  assert.deepEqual(slugMod.normalizeCustomDomain(null, opts), { ok: true, domain: null });

  const rejected = [
    "localhost",
    "test.local",
    "hoithao.localhost",
    "my-app.vercel.app",
    "xyz.supabase.co",
    "https://hoithao.philao.vn",
    "hoithao.philao.vn:8080",
    "hoithao.philao.vn/register",
    "192.168.1.10",
    "app.isolution.vn",
    "www.app.isolution.vn",
    "singlelabel",
    "bad..domain.vn",
  ];
  for (const host of rejected) {
    assert.equal(slugMod.normalizeCustomDomain(host, opts).ok, false, `Expected reject for: ${host}`);
  }

  // *.localhost explicitly allowed only when allowLocalhostSubdomain is enabled (dev/tests)
  assert.deepEqual(
    slugMod.normalizeCustomDomain("hoithao.localhost", { allowLocalhostSubdomain: true }),
    { ok: true, domain: "hoithao.localhost" },
  );
});

// ─── 2. Sanitizer, CSS Scoping, Limits & WCAG Contrast ───────────────────────

test("sanitizeLandingConfig enforces URL/iframe allowlists, CSS scoping, 40-section cap, and 512KB checks", () => {
  const { load } = createTsLoader();
  const landing = load("src/lib/landing/index.ts");

  assert.equal(landing.sanitizeUrl("javascript:alert(1)"), null);
  assert.equal(landing.sanitizeUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(landing.sanitizeUrl("vbscript:msgbox(1)"), null);
  assert.equal(landing.sanitizeUrl("https://hoithao.philao.vn/brochure"), "https://hoithao.philao.vn/brochure");
  assert.equal(landing.sanitizeUrl("#dang-ky"), "#dang-ky");
  assert.equal(landing.sanitizeUrl("mailto:btc@philao.vn"), "mailto:btc@philao.vn");
  assert.equal(landing.sanitizeUrl("tel:+84901234567"), "tel:+84901234567");

  // Embed allowlist
  assert.equal(landing.sanitizeEmbedUrl("https://evil.example/embed"), null);
  assert.equal(
    landing.sanitizeEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
  );
  assert.ok(landing.sanitizeEmbedUrl("https://www.google.com/maps/embed?pb=123"));

  // Scoped CSS sanitizer
  const dirtyCss = `
    @import url("https://evil.com/x.css");
    </style><script>alert(1)</script>
    .hero { color: red; background: url(javascript:alert(1)); width: expression(alert(1)); }
    body { margin: 0; }
  `;
  const cleanCss = landing.sanitizeScopedCss(dirtyCss);
  assert.equal(/<script|<\/style|@import|expression\s*\(|javascript:/i.test(cleanCss), false);
  assert.ok(cleanCss.includes("[data-lp-root]"));

  // Max 40 sections + URL stripping inside config + deduped IDs/anchors
  const base = landing.buildDefaultLandingConfig({ name: "Hội nghị Phi Lao 2026" });
  const oversized = {
    ...base,
    navbar: { ...base.navbar, ctaHref: "javascript:void(0)" },
    sections: Array.from({ length: 55 }, (_, i) => ({
      ...base.sections[0],
      id: "dup-id",
      anchor: "dup-anchor",
      data: {
        ...base.sections[0].data,
        primaryCta: { label: "Click", href: i === 0 ? "javascript:alert(1)" : "#dang-ky" },
      },
    })),
  };
  const sanitized = landing.sanitizeLandingConfig(oversized, { name: "Hội nghị Phi Lao 2026" });
  assert.equal(sanitized.sections.length, landing.MAX_LANDING_SECTIONS);
  assert.equal(sanitized.navbar.ctaHref, "#dang-ky");
  assert.equal(sanitized.sections[0].data.primaryCta.href, "#dang-ky");
  assert.equal(new Set(sanitized.sections.map((s) => s.id)).size, 40);
  assert.equal(new Set(sanitized.sections.map((s) => s.anchor)).size, 40);

  // Byte size validation
  assert.equal(landing.validateLandingConfigSize(sanitized).ok, true);
  const huge = { ...sanitized, customCss: "a".repeat(landing.MAX_LANDING_CONFIG_BYTES + 1024) };
  assert.equal(landing.validateLandingConfigSize(huge).ok, false);

  // WCAG AA contrast verification on all 5 curated presets
  assert.ok(landing.getContrastRatio("#FFFFFF", "#0F172A") > 15);
  assert.equal(landing.isWcagAaContrast("#FFFFFF", "#0F172A"), true);
  assert.equal(landing.isWcagAaContrast("#CCCCCC", "#FFFFFF"), false);
  for (const preset of landing.LANDING_PRESET_LIST) {
    assert.ok(
      landing.isWcagAaContrast(preset.theme.colors.text, preset.theme.colors.background),
      `Preset ${preset.id} text/bg fails WCAG AA`,
    );
    assert.ok(
      landing.isWcagAaContrast(preset.theme.colors.primaryFg, preset.theme.colors.primary),
      `Preset ${preset.id} primaryFg/primary fails WCAG AA`,
    );
  }
});

// ─── 3. Default Config, All 5 Presets & All 15 Section Factories ─────────────

test("buildDefaultLandingConfig, all 5 presets, and all 15 block factories produce valid configs", () => {
  const { load } = createTsLoader();
  const landing = load("src/lib/landing/index.ts");

  const seed = {
    name: "Hội nghị Hô hấp Toàn quốc 2026",
    description: "Cập nhật phác đồ điều trị và cấp chứng chỉ CME.",
    eventDate: "2026-10-15",
    eventEndDate: "2026-10-16",
    venueName: "Trung tâm Hội nghị Quốc gia, Hà Nội",
    primarySurveyId: "11111111-1111-1111-1111-111111111111",
    presetId: "medical-cme",
  };
  const cfg = landing.buildDefaultLandingConfig(seed);
  assert.equal(cfg.version, 1);
  assert.equal(cfg.navbar.brandName, seed.name);
  assert.equal(cfg.navbar.ctaHref, "#dang-ky");
  const hero = cfg.sections.find((s) => s.type === "hero");
  assert.ok(hero);
  assert.equal(hero.data.headline, seed.name);
  assert.equal(hero.data.eventDateLabel, "15/10/2026 – 16/10/2026");
  const reg = cfg.sections.find((s) => s.type === "registration");
  assert.ok(reg);
  assert.equal(reg.data.surveyId, seed.primarySurveyId);
  assert.equal(reg.anchor, "dang-ky");

  // All 15 section factories construct clean sections
  assert.equal(landing.LANDING_SECTION_TYPES.length, 15);
  for (const type of landing.LANDING_SECTION_TYPES) {
    const sec = landing.createDefaultSection(type, seed);
    assert.equal(sec.type, type);
    assert.ok(sec.id);
    assert.ok(sec.style);
  }

  // Apply all 5 presets in theme_only and full_layout modes
  const customized = {
    ...cfg,
    navbar: { ...cfg.navbar, logoUrl: "https://cdn.example.com/logo.png" },
    seo: { ...cfg.seo, ogImageUrl: "https://cdn.example.com/og.webp" },
    sections: cfg.sections.map((s) =>
      s.type === "hero" ? { ...s, data: { ...s.data, headline: "Tiêu đề đã chỉnh tay" } } : s,
    ),
  };

  for (const presetId of landing.LANDING_PRESET_IDS) {
    const themeOnly = landing.applyPresetToConfig(customized, presetId, "theme_only", seed);
    assert.equal(themeOnly.presetId, presetId);
    assert.equal(themeOnly.sections.find((s) => s.type === "hero").data.headline, "Tiêu đề đã chỉnh tay");

    const fullLayout = landing.applyPresetToConfig(customized, presetId, "full_layout", seed);
    assert.equal(fullLayout.presetId, presetId);
    assert.equal(fullLayout.navbar.logoUrl, "https://cdn.example.com/logo.png");
    assert.equal(fullLayout.seo.ogImageUrl, "https://cdn.example.com/og.webp");
    const fullReg = fullLayout.sections.find((s) => s.type === "registration");
    if (fullReg) assert.equal(fullReg.data.surveyId, seed.primarySurveyId);
  }
});

// ─── 4. Next.js 16 src/proxy.ts Custom Domain Routing ────────────────────────

test("src/proxy.ts routes primary hosts, custom domains, passthroughs, admin redirects, *.localhost, and 404s", async () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const domainCalls = [];
  const domainMap = {
    "hoithao.philao.vn": { eventId: "evt-1", slug: "hoi-thao-philao-2026" },
    "hoithao.localhost": { eventId: "evt-local", slug: "hoi-thao-local" },
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@/lib/server/event-domain-cache": {
      async resolvePublishedEventDomain(host, opts) {
        domainCalls.push({ host, opts });
        return domainMap[host] ?? null;
      },
    },
  });

  try {
    const { proxy } = load("src/proxy.ts");

    // 1. Primary hosts bypass with ZERO DB/domain lookups
    for (const host of ["app.isolution.vn", "www.app.isolution.vn", "localhost:3000", "demo-branch.vercel.app"]) {
      const res = await proxy(makeNextRequest(`https://${host}/`, { headers: { host } }));
      assert.equal(res._kind, "next", `Primary host ${host} must bypass`);
    }
    assert.equal(domainCalls.length, 0);

    // 2. Custom domain root rewrites transparently to /e/<slug> with headers
    const rootRes = await proxy(
      makeNextRequest("https://hoithao.philao.vn/?utm=zalo", { headers: { host: "hoithao.philao.vn" } }),
    );
    assert.equal(rootRes._kind, "rewrite");
    assert.equal(rootRes._target, "https://hoithao.philao.vn/e/hoi-thao-philao-2026?utm=zalo");
    assert.equal(rootRes._requestHeaders.get("x-event-custom-domain"), "hoithao.philao.vn");
    assert.equal(rootRes._requestHeaders.get("x-event-slug"), "hoi-thao-philao-2026");

    // 3. /register on custom domain redirects to /#dang-ky
    const regRes = await proxy(
      makeNextRequest("https://hoithao.philao.vn/register", { headers: { host: "hoithao.philao.vn" } }),
    );
    assert.equal(regRes._kind, "redirect");
    assert.equal(regRes.status, 307);
    assert.equal(regRes._target, "https://hoithao.philao.vn/#dang-ky");

    // 4. Passthrough paths untouched on custom domain
    for (const p of [
      "/api/payos/create-payment",
      "/payment/success?responseId=123",
      "/checkin/11111111-1111-1111-1111-111111111111",
      "/s/22222222-2222-2222-2222-222222222222",
      "/e/hoi-thao-philao-2026",
    ]) {
      const res = await proxy(
        makeNextRequest(`https://hoithao.philao.vn${p}`, { headers: { host: "hoithao.philao.vn" } }),
      );
      assert.equal(res._kind, "next", `Expected passthrough for ${p}`);
      assert.equal(res._requestHeaders.get("x-event-custom-domain"), "hoithao.philao.vn");
    }

    // 5. Admin / scanner / auth routes redirect away from custom domain to canonical platform URL
    for (const p of ["/admin", "/admin/events", "/login", "/signup", "/scan/abc", "/attendees/abc"]) {
      const res = await proxy(
        makeNextRequest(`https://hoithao.philao.vn${p}?tab=1`, { headers: { host: "hoithao.philao.vn" } }),
      );
      assert.equal(res._kind, "redirect", `Expected redirect for ${p}`);
      assert.equal(res._target, `https://app.isolution.vn${p}?tab=1`);
    }

    // 6. Unmatched/unpublished custom domain rewrites to /e/domain-not-found
    const unknownRes = await proxy(
      makeNextRequest("https://unlinked.example.vn/", { headers: { host: "unlinked.example.vn" } }),
    );
    assert.equal(unknownRes._kind, "rewrite");
    assert.ok(unknownRes._target.endsWith("/e/domain-not-found"));

    // 7. *.localhost supports local dev / Playwright custom-domain testing
    const localSubRes = await proxy(
      makeNextRequest("http://hoithao.localhost:3000/", { headers: { host: "hoithao.localhost:3000" } }),
    );
    assert.equal(localSubRes._kind, "rewrite");
    assert.equal(localSubRes._target, "http://hoithao.localhost:3000/e/hoi-thao-local");
  } finally {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }
});

// ─── 5. Signed 2h HMAC Preview Tokens & Safe Public Event Loader ─────────────

test("HMAC preview tokens validate cleanly and loadPublicEventLanding enforces draft/published isolation & survey redaction", async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-hmac-secret-key-987654321";

  const eventId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const surveyId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

  let currentEventRow = null;
  const mockSurveyRow = {
    id: surveyId,
    quiz_id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
    prize_campaign_id: null,
    form_type: "registration",
    position: 0,
    title: "Form Hội thảo Phi Lao",
    is_anonymous: true,
    thank_you_message: "Cảm ơn!",
    banner_url: null,
    accent_color: "#0A4D68",
    redirect_url: null,
    redirect_delay: 5,
    payment_config: { enabled: true, amount: 500000 },
    vip_checkin_enabled: false,
    is_closed: false,
    close_at: null,
    created_at: "2026-01-01T00:00:00Z",
    checkin_theme: { qr: { darkColor: "#000000" } },
    // Sensitive fields that must never leak out of sanitizePublicSurveyRow:
    checkin_pin: "9999",
    email_subject: "SECRET_SUBJECT",
    email_body: "SECRET_BODY",
  };

  const mockSupabase = {
    createClient() {
      return {
        from(table) {
          return {
            select() {
              const chain = {
                eq() { return chain; },
                order() {
                  return Promise.resolve({
                    data: table === "survey_questions"
                      ? [{ id: "q1", survey_id: surveyId, position: 0, type: "text", text: "Họ và tên", options: null, required: true, allow_multiple: false, show_if: null }]
                      : [],
                    error: null,
                  });
                },
                maybeSingle() {
                  if (table === "events") return Promise.resolve({ data: currentEventRow, error: null });
                  if (table === "surveys") return Promise.resolve({ data: mockSurveyRow, error: null });
                  return Promise.resolve({ data: null, error: null });
                },
              };
              return chain;
            },
          };
        },
      };
    },
  };

  const { load } = createTsLoader({ "@supabase/supabase-js": mockSupabase });
  const landingCore = load("src/lib/landing/index.ts");
  const serverLanding = load("src/lib/server/event-landing.ts");

  try {
    // Token signing & verification
    const validToken = serverLanding.createEventPreviewToken(eventId, 7200);
    assert.equal(serverLanding.verifyEventPreviewToken(eventId, validToken), true);
    assert.equal(serverLanding.verifyEventPreviewToken("dddddddd-dddd-dddd-dddd-dddddddddddd", validToken), false);
    assert.equal(serverLanding.verifyEventPreviewToken(eventId, `${validToken}tampered`), false);
    assert.equal(serverLanding.verifyEventPreviewToken(eventId, "not-a-token"), false);
    assert.equal(serverLanding.verifyEventPreviewToken(eventId, "1000.expiredsig"), false);

    const draftCfg = landingCore.buildDefaultLandingConfig({
      name: "Bản Nháp Hội Nghị",
      primarySurveyId: surveyId,
    });
    const publishedCfg = landingCore.buildDefaultLandingConfig({
      name: "Bản Chính Thức Hội Nghị",
      primarySurveyId: surveyId,
    });

    // Draft event is hidden publicly (returns null), visible with valid signed previewToken
    currentEventRow = {
      id: eventId,
      name: "Hội nghị Phi Lao",
      description: null,
      event_date: "2026-11-20",
      event_end_date: null,
      venue_name: "TP.HCM",
      slug: "hoi-nghi-phi-lao",
      custom_domain: "hoithao.philao.vn",
      landing_enabled: true,
      landing_status: "draft",
      landing_config: draftCfg,
      landing_published_config: null,
      primary_survey_id: surveyId,
      landing_published_at: null,
    };

    assert.equal(await serverLanding.loadPublicEventLanding({ slug: "hoi-nghi-phi-lao" }), null);
    assert.equal(
      await serverLanding.loadPublicEventLanding({ slug: "hoi-nghi-phi-lao", previewToken: "bad.token" }),
      null,
    );

    const previewLoaded = await serverLanding.loadPublicEventLanding({
      slug: "hoi-nghi-phi-lao",
      previewToken: validToken,
    });
    assert.ok(previewLoaded);
    assert.equal(previewLoaded.isPreview, true);
    assert.equal(previewLoaded.config.navbar.brandName, "Bản Nháp Hội Nghị");

    // Published event returns published snapshot (NOT draft) publicly, and redacts sensitive survey fields
    currentEventRow = {
      ...currentEventRow,
      landing_status: "published",
      landing_published_config: publishedCfg,
      landing_published_at: "2026-10-01T10:00:00Z",
    };

    const publicLoaded = await serverLanding.loadPublicEventLanding({ slug: "hoi-nghi-phi-lao" });
    assert.ok(publicLoaded);
    assert.equal(publicLoaded.isPreview, false);
    assert.equal(publicLoaded.config.navbar.brandName, "Bản Chính Thức Hội Nghị");
    assert.equal(publicLoaded.primarySurvey.id, surveyId);
    assert.equal(publicLoaded.primarySurvey.checkin_pin, null);
    assert.equal(publicLoaded.primarySurvey.email_subject, null);
    assert.equal(publicLoaded.primarySurvey.email_body, null);
    assert.equal(publicLoaded.primarySurveyQuestions.length, 1);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ─── 6. PayOS Tiered Pricing, Checkout Security & Webhook In-Process Email ───

test("resolvePaymentCharge handles fixed, tiered, 0 VND free tier, and invalid tier", () => {
  const { load } = createTsLoader({ "@payos/node": { PayOS: class {} } });
  const payos = load("src/lib/server/payos.ts");

  const fixed = payos.normalizePaymentConfig({ enabled: true, amount: 500_000, itemName: "Vé chuẩn" });
  assert.deepEqual(payos.resolvePaymentCharge(fixed, {}), {
    ok: true,
    amount: 500_000,
    itemName: "Vé chuẩn",
    tierIndex: null,
  });

  const tiered = payos.normalizePaymentConfig({
    enabled: true,
    amount: 0,
    pricingMode: "by_choice",
    tierQuestionId: "q-tier",
    tierAmounts: { "0": 500_000, "1": 1_200_000, "2": 0 },
    tierNames: { "0": "Hội nghị", "1": "Hội nghị + Gala", "2": "Khách mời VIP" },
  });
  assert.deepEqual(payos.resolvePaymentCharge(tiered, { "q-tier": 0 }), {
    ok: true,
    amount: 500_000,
    itemName: "Hội nghị",
    tierIndex: 0,
  });
  assert.deepEqual(payos.resolvePaymentCharge(tiered, { "q-tier": 1 }), {
    ok: true,
    amount: 1_200_000,
    itemName: "Hội nghị + Gala",
    tierIndex: 1,
  });
  assert.deepEqual(payos.resolvePaymentCharge(tiered, { "q-tier": 2 }), {
    ok: true,
    amount: 0,
    itemName: "Khách mời VIP",
    tierIndex: 2,
  });
  assert.equal(payos.resolvePaymentCharge(tiered, { "q-tier": 99 }).ok, false);
});

test("PayOS webhook verifies amount, guarantees idempotency, and sends QR email in-process (no self-fetch)", async () => {
  const prevEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL,
    cid: process.env.PAYOS_CLIENT_ID,
    akey: process.env.PAYOS_API_KEY,
    ckey: process.env.PAYOS_CHECKSUM_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.PAYOS_CLIENT_ID = "cid";
  process.env.PAYOS_API_KEY = "akey";
  process.env.PAYOS_CHECKSUM_KEY = "ckey";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const sentEmails = [];
  let selfFetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    selfFetchCalled = true;
    throw new Error("Webhook must NEVER call global fetch to self-POST /api/send-checkin-email!");
  };

  let dbRow = {
    id: "resp-100",
    survey_id: "surv-100",
    email: "bacsi@philao.vn",
    payment_status: "pending",
    payment_amount: 1_200_000,
    payment_order_code: 998877,
  };

  const mockSupabase = {
    createClient() {
      return {
        from() {
          return {
            select() {
              const chain = {
                eq(_col, val) {
                  this._val = val;
                  return chain;
                },
                maybeSingle() {
                  return Promise.resolve({
                    data: this._val === dbRow.payment_order_code ? { ...dbRow } : null,
                    error: null,
                  });
                },
              };
              return chain;
            },
            update(patch) {
              const filters = {};
              const chain = {
                eq(col, val) { filters.eq = [col, val]; return chain; },
                neq(col, val) { filters.neq = [col, val]; return chain; },
                select() { return chain; },
                maybeSingle() {
                  if (filters.eq?.[1] !== dbRow.id) return Promise.resolve({ data: null, error: null });
                  if (filters.neq && dbRow[filters.neq[0]] === filters.neq[1]) {
                    return Promise.resolve({ data: null, error: null });
                  }
                  dbRow = { ...dbRow, ...patch };
                  return Promise.resolve({
                    data: { id: dbRow.id, survey_id: dbRow.survey_id, email: dbRow.email, payment_status: dbRow.payment_status },
                    error: null,
                  });
                },
              };
              return chain;
            },
          };
        },
      };
    },
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": mockSupabase,
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.webhooks = {
            verify: async (payload) => payload.data,
          };
        }
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true, messageId: "msg-1", provider: "resend" };
      },
    },
  });

  try {
    const webhookRoute = load("src/app/api/payos/webhook/route.ts");

    // 1. Underpaid amount mismatch must fail and NOT send QR email
    const badAmountRes = await webhookRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/payos/webhook", {
        method: "POST",
        body: {
          success: true,
          data: { code: "00", orderCode: 998877, amount: 500_000, paymentLinkId: "pl-1", reference: "ref-1" },
        },
      }),
    );
    assert.equal(badAmountRes.status, 200);
    assert.equal((await badAmountRes.json()).status, "failed");
    assert.equal(sentEmails.length, 0);

    // Reset row to pending for legitimate full payment
    dbRow.payment_status = "pending";

    // 2. Full payment marks paid and sends QR email directly in-process
    const okRes = await webhookRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/payos/webhook", {
        method: "POST",
        body: {
          success: true,
          data: { code: "00", orderCode: 998877, amount: 1_200_000, paymentLinkId: "pl-1", reference: "ref-2" },
        },
      }),
    );
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).status, "paid");
    assert.equal(selfFetchCalled, false);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].responseId, "resp-100");
    assert.equal(sentEmails[0].checkinUrl, "https://app.isolution.vn/checkin/resp-100");

    // 3. Duplicate webhook delivery is idempotent and sends ZERO extra emails
    const retryRes = await webhookRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/payos/webhook", {
        method: "POST",
        body: {
          success: true,
          data: { code: "00", orderCode: 998877, amount: 1_200_000, paymentLinkId: "pl-1", reference: "ref-2" },
        },
      }),
    );
    assert.equal(retryRes.status, 200);
    assert.equal((await retryRes.json()).alreadyPaid, true);
    assert.equal(sentEmails.length, 1);
  } finally {
    globalThis.fetch = origFetch;
    if (prevEnv.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prevEnv.url;
    if (prevEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevEnv.key;
    if (prevEnv.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevEnv.site;
    if (prevEnv.cid === undefined) delete process.env.PAYOS_CLIENT_ID; else process.env.PAYOS_CLIENT_ID = prevEnv.cid;
    if (prevEnv.akey === undefined) delete process.env.PAYOS_API_KEY; else process.env.PAYOS_API_KEY = prevEnv.akey;
    if (prevEnv.ckey === undefined) delete process.env.PAYOS_CHECKSUM_KEY; else process.env.PAYOS_CHECKSUM_KEY = prevEnv.ckey;
  }
});

test("PayOS create-payment enforces closed forms, hides paid duplicate responseId, supports 0-VND tier, and verifies custom-domain redirects", async () => {
  const prevEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL,
    cid: process.env.PAYOS_CLIENT_ID,
    akey: process.env.PAYOS_API_KEY,
    ckey: process.env.PAYOS_CHECKSUM_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.PAYOS_CLIENT_ID = "cid";
  process.env.PAYOS_API_KEY = "akey";
  process.env.PAYOS_CHECKSUM_KEY = "ckey";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const payosCreateCalls = [];
  const sentEmails = [];
  let surveyRow = {
    id: "surv-1",
    title: "Hội thảo Phi Lao",
    form_type: "registration",
    is_closed: false,
    close_at: null,
    payment_config: {
      enabled: true,
      amount: 0,
      pricingMode: "by_choice",
      tierQuestionId: "q-tier",
      tierAmounts: { "0": 500_000, "1": 0 },
      tierNames: { "0": "Đại biểu", "1": "Khách mời miễn phí" },
    },
  };
  let existingResponses = [];
  let insertedResponses = [];

  const mockSupabase = {
    createClient() {
      return {
        from(table) {
          if (table === "surveys") {
            return {
              select() {
                return {
                  eq() {
                    return { single: async () => ({ data: surveyRow, error: null }) };
                  },
                };
              },
            };
          }
          if (table === "events") {
            return {
              select() {
                let candidates = [];
                const chain = {
                  in(_col, vals) { candidates = vals; return chain; },
                  eq() { return chain; },
                  limit: async () => ({
                    data: candidates.includes("hoithao.philao.vn")
                      ? [{ slug: "hoi-thao-philao", custom_domain: "hoithao.philao.vn" }]
                      : [],
                    error: null,
                  }),
                };
                return chain;
              },
            };
          }
          if (table === "survey_responses") {
            return {
              select() {
                let emailFilter = null;
                let orderFilter = null;
                const chain = {
                  eq(col, val) { if (col === "payment_order_code") orderFilter = val; return chain; },
                  ilike(_col, val) { emailFilter = val; return chain; },
                  order() { return chain; },
                  limit: async () => ({
                    data: existingResponses.filter((r) => !emailFilter || r.email === emailFilter),
                    error: null,
                  }),
                  maybeSingle: async () => ({
                    data: orderFilter ? null : existingResponses[0] ?? null,
                    error: null,
                  }),
                };
                return chain;
              },
              insert(row) {
                const created = { id: `resp-new-${insertedResponses.length + 1}`, ...row };
                insertedResponses.push(created);
                return {
                  select() {
                    return { single: async () => ({ data: { id: created.id }, error: null }) };
                  },
                };
              },
              update() {
                const chain = { eq() { return chain; }, neq() { return Promise.resolve({ error: null }); } };
                return chain;
              },
            };
          }
          throw new Error(`Unexpected table ${table}`);
        },
      };
    },
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": mockSupabase,
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.paymentRequests = {
            create: async (args) => {
              payosCreateCalls.push(args);
              return {
                status: "PENDING",
                amount: args.amount,
                orderCode: args.orderCode,
                paymentLinkId: "pl-new",
                checkoutUrl: "https://pay.payos.vn/web/abc",
                expiredAt: args.expiredAt,
              };
            },
          };
        }
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true, messageId: "m1", provider: "resend" };
      },
    },
  });

  try {
    const createRoute = load("src/app/api/payos/create-payment/route.ts");

    // 1. Closed form rejected 403
    surveyRow.is_closed = true;
    const closedRes = await createRoute.POST(
      makeNextRequest("https://hoithao.philao.vn/api/payos/create-payment", {
        method: "POST",
        headers: { host: "hoithao.philao.vn" },
        body: { surveyId: "surv-1", answers: { "q-tier": 0 }, email: "a@test.vn" },
      }),
    );
    assert.equal(closedRes.status, 403);
    surveyRow.is_closed = false;

    // 2. Paid duplicate email never leaks responseId (and does not set alreadyRegisteredFree)
    existingResponses = [{ id: "secret-resp-id", email: "paid@test.vn", payment_status: "paid", answers: {} }];
    const dupRes = await createRoute.POST(
      makeNextRequest("https://hoithao.philao.vn/api/payos/create-payment", {
        method: "POST",
        headers: { host: "hoithao.philao.vn" },
        body: { surveyId: "surv-1", answers: { "q-tier": 0 }, email: "paid@test.vn" },
      }),
    );
    const dupJson = await dupRes.json();
    assert.equal(dupJson.ok, true);
    assert.equal(dupJson.alreadyPaid, true);
    assert.equal(dupJson.alreadyRegisteredFree, undefined);
    assert.equal(dupJson.responseId, undefined);

    // 2b. Legacy free (not_required) duplicate email sets alreadyRegisteredFree alongside alreadyPaid
    existingResponses = [{ id: "secret-free-id", email: "free@test.vn", payment_status: "not_required", answers: {} }];
    const dupFreeRes = await createRoute.POST(
      makeNextRequest("https://hoithao.philao.vn/api/payos/create-payment", {
        method: "POST",
        headers: { host: "hoithao.philao.vn" },
        body: { surveyId: "surv-1", answers: { "q-tier": 0 }, email: "free@test.vn" },
      }),
    );
    const dupFreeJson = await dupFreeRes.json();
    assert.equal(dupFreeJson.ok, true);
    assert.equal(dupFreeJson.duplicate, true);
    assert.equal(dupFreeJson.alreadyPaid, true);
    assert.equal(dupFreeJson.alreadyRegisteredFree, true);
    assert.equal(dupFreeJson.responseId, undefined);

    // 3. Verified custom domain sets branded returnUrl & cancelUrl with event slug
    existingResponses = [];
    const customRes = await createRoute.POST(
      makeNextRequest("https://hoithao.philao.vn/api/payos/create-payment", {
        method: "POST",
        headers: { host: "hoithao.philao.vn" },
        body: { surveyId: "surv-1", answers: { "q-tier": 0 }, email: "new@test.vn" },
      }),
    );
    assert.equal(customRes.status, 200);
    assert.ok(payosCreateCalls[0].returnUrl.startsWith("https://hoithao.philao.vn/payment/success?responseId="));
    assert.ok(payosCreateCalls[0].returnUrl.includes("&event=hoi-thao-philao"));

    // 4. Spoofed Host header falls back safely to canonical site URL (blocks open redirect!)
    const spoofRes = await createRoute.POST(
      makeNextRequest("https://evil.attacker.com/api/payos/create-payment", {
        method: "POST",
        headers: { host: "evil.attacker.com" },
        body: { surveyId: "surv-1", answers: { "q-tier": 0 }, email: "new2@test.vn" },
      }),
    );
    assert.equal(spoofRes.status, 200);
    assert.ok(payosCreateCalls[1].returnUrl.startsWith("https://app.isolution.vn/payment/success?responseId="));

    // 5. 0 VND complimentary tier registers without PayOS redirect and triggers email
    const freeRes = await createRoute.POST(
      makeNextRequest("https://hoithao.philao.vn/api/payos/create-payment", {
        method: "POST",
        headers: { host: "hoithao.philao.vn" },
        body: { surveyId: "surv-1", answers: { "q-tier": 1 }, email: "vip@test.vn" },
      }),
    );
    const freeJson = await freeRes.json();
    assert.equal(freeRes.status, 200);
    assert.equal(freeJson.paymentRequired, false);
    assert.ok(freeJson.responseId);
    assert.equal(sentEmails.length, 1);
  } finally {
    if (prevEnv.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prevEnv.url;
    if (prevEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevEnv.key;
    if (prevEnv.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevEnv.site;
    if (prevEnv.cid === undefined) delete process.env.PAYOS_CLIENT_ID; else process.env.PAYOS_CLIENT_ID = prevEnv.cid;
    if (prevEnv.akey === undefined) delete process.env.PAYOS_API_KEY; else process.env.PAYOS_API_KEY = prevEnv.akey;
    if (prevEnv.ckey === undefined) delete process.env.PAYOS_CHECKSUM_KEY; else process.env.PAYOS_CHECKSUM_KEY = prevEnv.ckey;
  }
});

// ─── 7. Event Auto-Generation & Draft/Published Snapshot Isolation ───────────

test("Event creation auto-generates unique slug + default landing_config; PATCH isolates draft vs published and enforces optimistic 409", async () => {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key-for-events-route";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const revalidated = [];
  const eventsStore = new Map();
  let currentAuth = { userId: "user-admin-1", email: "admin@isolution.vn", role: "admin" };

  // Seed a colliding event so slug uniqueness suffix (-2) is verified
  eventsStore.set("00000000-0000-0000-0000-000000000001", {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Hội thảo Phi Lao",
    slug: "hoi-thao-phi-lao",
    custom_domain: "existing.philao.vn",
    form_ids: [],
    landing_enabled: true,
    landing_status: "published",
    landing_config: {},
    landing_published_config: null,
    landing_updated_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    created_at: "2026-01-01T00:00:00.000Z",
  });

  const mockService = {
    from(table) {
      if (table === "surveys") {
        return {
          select() {
            const chain = {
              order() { return chain; },
              limit: async () => ({ data: [], error: null }),
              eq() { return { maybeSingle: async () => ({ data: null, error: null }) }; },
            };
            return chain;
          },
        };
      }
      if (table === "events") {
        return {
          select() {
            let eqFilters = [];
            let neqFilters = [];
            let likeFilter = null;
            const filterRows = () => {
              let rows = [...eventsStore.values()];
              for (const [c, v] of eqFilters) rows = rows.filter((r) => r[c] === v);
              for (const [c, v] of neqFilters) rows = rows.filter((r) => r[c] !== v);
              if (likeFilter) {
                const prefix = likeFilter.val.replace(/%$/, "");
                rows = rows.filter((r) => typeof r[likeFilter.col] === "string" && r[likeFilter.col].startsWith(prefix));
              }
              return rows;
            };
            const chain = {
              eq(col, val) { eqFilters.push([col, val]); return chain; },
              neq(col, val) { neqFilters.push([col, val]); return chain; },
              like(col, val) { likeFilter = { col, val }; return chain; },
              order() { return chain; },
              limit: async () => ({ data: filterRows(), error: null }),
              maybeSingle: async () => ({ data: filterRows()[0] ?? null, error: null }),
            };
            return chain;
          },
          insert(record) {
            const id = "11111111-2222-3333-4444-555555555555";
            const saved = { id, created_at: record.updated_at, ...record };
            eventsStore.set(id, saved);
            return {
              select() {
                return { single: async () => ({ data: saved, error: null }) };
              },
            };
          },
          update(patch) {
            let targetId = null;
            const chain = {
              eq(col, val) { if (col === "id") targetId = val; return chain; },
              select() { return chain; },
              single: async () => {
                const prev = eventsStore.get(targetId);
                if (!prev) return { data: null, error: { message: "not found" } };
                const next = { ...prev, ...patch };
                eventsStore.set(targetId, next);
                return { data: next, error: null };
              },
              maybeSingle: async () => {
                const prev = eventsStore.get(targetId);
                if (!prev) return { data: null, error: null };
                const next = { ...prev, ...patch };
                eventsStore.set(targetId, next);
                return { data: next, error: null };
              },
            };
            return chain;
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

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
    },
  });

  try {
    const eventsRoute = load("src/app/api/admin/events/route.ts");
    const landingRoute = load("src/app/api/admin/events/[id]/landing/route.ts");

    // 1. Viewer can GET events but is blocked 403 on POST
    currentAuth = { userId: "u-view", email: "viewer@isolution.vn", role: "viewer" };
    const viewerGet = await eventsRoute.GET(makeNextRequest("https://app.isolution.vn/api/admin/events"));
    assert.equal(viewerGet.status, 200);
    const viewerPost = await eventsRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/admin/events", { method: "POST", body: { name: "Test" } }),
    );
    assert.equal(viewerPost.status, 403);

    // 2. Admin creates event -> auto-generates collision-safe slug ("hoi-thao-phi-lao-2") + default landing_config
    currentAuth = { userId: "u-admin", email: "admin@isolution.vn", role: "admin" };
    const createRes = await eventsRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/admin/events", {
        method: "POST",
        body: { name: "Hội thảo Phi Lao", event_date: "2026-12-01", venue_name: "GEM Center" },
      }),
    );
    const created = await createRes.json();
    assert.equal(createRes.status, 200);
    assert.equal(created.ok, true);
    assert.equal(created.slug, "hoi-thao-phi-lao-2");
    assert.equal(created.landing_status, "draft");
    assert.equal(created.landing_url, "/e/hoi-thao-phi-lao-2");

    const stored = eventsStore.get(created.id);
    assert.equal(stored.landing_config.version, 1);
    assert.ok(Array.isArray(stored.landing_config.sections) && stored.landing_config.sections.length >= 6);
    assert.equal(stored.landing_published_config, null);

    // 3. Publish snapshot -> sets landing_published_config & revalidates /e/<slug>
    const pubRes = await landingRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${created.id}/landing`, {
        method: "PATCH",
        body: {
          action: "publish",
          config: stored.landing_config,
          custom_domain: "hoithao.philao.vn",
        },
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    const pubJson = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.equal(pubJson.event.landing_status, "published");
    assert.equal(pubJson.event.custom_domain, "hoithao.philao.vn");
    assert.equal(pubJson.hasUnpublishedChanges, false);
    assert.ok(revalidated.includes("/e/hoi-thao-phi-lao-2"));

    const livePublishedHeadline = pubJson.publishedConfig.sections.find((s) => s.type === "hero").data.headline;
    const updatedAtAfterPublish = pubJson.event.landing_updated_at;

    // 4. Draft save mutates landing_config ONLY — NEVER alters live landing_published_config!
    const editedDraft = {
      ...pubJson.draftConfig,
      sections: pubJson.draftConfig.sections.map((s) =>
        s.type === "hero" ? { ...s, data: { ...s.data, headline: "Tiêu đề đang sửa dở..." } } : s,
      ),
    };
    const draftRes = await landingRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${created.id}/landing`, {
        method: "PATCH",
        body: {
          action: "save_draft",
          config: editedDraft,
          expected_updated_at: updatedAtAfterPublish,
        },
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    const draftJson = await draftRes.json();
    assert.equal(draftRes.status, 200);
    assert.equal(draftJson.hasUnpublishedChanges, true);
    assert.equal(draftJson.draftConfig.sections.find((s) => s.type === "hero").data.headline, "Tiêu đề đang sửa dở...");
    assert.equal(draftJson.publishedConfig.sections.find((s) => s.type === "hero").data.headline, livePublishedHeadline);

    // 5. Optimistic concurrency check: stale expected_updated_at returns 409 STALE_REVISION
    const staleRes = await landingRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${created.id}/landing`, {
        method: "PATCH",
        body: {
          action: "save_draft",
          config: editedDraft,
          expected_updated_at: "2020-01-01T00:00:00.000Z",
        },
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    assert.equal(staleRes.status, 409);
    assert.equal((await staleRes.json()).code, "STALE_REVISION");

    // 6. Conflicting custom_domain returns 409
    const conflictRes = await landingRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${created.id}/landing`, {
        method: "PATCH",
        body: { action: "save_draft", custom_domain: "existing.philao.vn" },
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    assert.equal(conflictRes.status, 409);

    // 7. Revert to published restores draft back to live snapshot
    const revertRes = await landingRoute.PATCH(
      makeNextRequest(`https://app.isolution.vn/api/admin/events/${created.id}/landing`, {
        method: "PATCH",
        body: { action: "revert_to_published" },
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    const revertJson = await revertRes.json();
    assert.equal(revertRes.status, 200);
    assert.equal(revertJson.draftConfig.sections.find((s) => s.type === "hero").data.headline, livePublishedHeadline);
    assert.equal(revertJson.hasUnpublishedChanges, false);
  } finally {
    if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevSite;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ─── 8. PayOS Reconciliation: Payer Extraction, Status & Webhook Backfill ────

test("reconcilePayOSOrderStatus & extractPayOSPayerDetails parse transactions and webhook payloads cleanly", async () => {
  const { load } = createTsLoader({ "@payos/node": { PayOS: class {} } });
  const payosMod = load("src/lib/server/payos.ts");

  const fakePayos = {
    paymentRequests: {
      async get(orderCode) {
        return {
          id: "pl-xyz",
          orderCode,
          amount: 500_000,
          amountPaid: 500_000,
          status: "PAID",
          transactions: [
            {
              reference: "FT-OLD-001",
              amount: 100_000,
              description: "CME-111 partial",
              transactionDateTime: "2026-08-21 09:00:00",
              counterAccountBankId: "970436",
              counterAccountBankName: "Vietcombank",
              counterAccountName: "NGUYEN VAN CU",
              counterAccountNumber: "001100001",
            },
            {
              reference: "FT-LATEST-002",
              amount: 400_000,
              description: "CME-111 final",
              transactionDateTime: "2026-08-21 10:15:00",
              counterAccountBankId: "970407",
              counterAccountBankName: "",
              counterAccountName: "NGUYEN VAN MOI",
              counterAccountNumber: "1903999888",
            },
            {}, // empty trailing entry must NOT shadow populated latest transaction
          ],
        };
      },
    },
  };

  const rec = await payosMod.reconcilePayOSOrderStatus(fakePayos, 123456);
  assert.ok(rec);
  assert.equal(rec.status, "paid");
  assert.equal(rec.amountPaid, 500_000);
  assert.equal(rec.amount, 500_000);
  assert.equal(rec.reference, "FT-LATEST-002");
  assert.equal(rec.payerName, "NGUYEN VAN MOI");
  assert.equal(rec.payerBank, "970407"); // falls back to counterAccountBankId when name is empty
  assert.equal(rec.payerAccount, "1903999888");
  assert.equal(rec.transactionDateTime, "2026-08-21 10:15:00");
  assert.equal(rec.description, "CME-111 final");

  // extractPayOSPayerDetails works on BOTH webhook payloads and paymentRequests.get() payloads
  const fromWebhook = payosMod.extractPayOSPayerDetails({
    success: true,
    code: "00",
    data: {
      reference: "FT-WH-999",
      counterAccountName: "TRAN THI HOAI",
      counterAccountBankName: "BIDV",
      counterAccountBankId: "970418",
      counterAccountNumber: "2151000222",
      transactionDateTime: "2026-08-22 14:20:00",
    },
  });
  assert.deepEqual(fromWebhook, {
    reference: "FT-WH-999",
    payerName: "TRAN THI HOAI",
    payerBank: "BIDV",
    payerAccount: "2151000222",
    transactionDateTime: "2026-08-22 14:20:00",
  });

  const fromGet = payosMod.extractPayOSPayerDetails(rec.raw);
  assert.equal(fromGet.reference, "FT-LATEST-002");
  assert.equal(fromGet.payerName, "NGUYEN VAN MOI");
  assert.equal(fromGet.payerBank, "970407");

  assert.equal(payosMod.isMissingPaymentPayerColumn({ code: "PGRST204", message: "missing" }), true);
  assert.equal(
    payosMod.isMissingPaymentPayerColumn({ code: "42703", message: "column survey_responses.payment_payer_name does not exist" }),
    true,
  );
  assert.equal(payosMod.isMissingPaymentPayerColumn({ code: "23505", message: "duplicate key" }), false);
});

test("GET /api/payos/status writes full payer fields on pending->paid and backfills already-paid rows without touching paid_at or re-emailing", async () => {
  const prevEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL,
    cid: process.env.PAYOS_CLIENT_ID,
    akey: process.env.PAYOS_API_KEY,
    ckey: process.env.PAYOS_CHECKSUM_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.PAYOS_CLIENT_ID = "cid";
  process.env.PAYOS_API_KEY = "akey";
  process.env.PAYOS_CHECKSUM_KEY = "ckey";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const sentEmails = [];
  const RESP_PENDING = "11111111-1111-4111-8111-111111111101";
  const RESP_PAID_MISSING = "11111111-1111-4111-8111-111111111102";
  const ORIGINAL_PAID_AT = "2026-08-20T08:00:00.000Z";

  const rows = new Map([
    [
      RESP_PENDING,
      {
        id: RESP_PENDING,
        survey_id: "surv-1",
        email: "pending@test.vn",
        payment_status: "pending",
        payment_amount: 500_000,
        payment_order_code: 777001,
        payment_checkout_url: "https://pay.payos.vn/web/1",
        payment_reference: null,
        payment_payer_name: null,
        payment_payer_bank: null,
        payment_payer_account: null,
        payment_transaction_datetime: null,
        submitted_at: "2026-08-21T01:00:00.000Z",
        paid_at: null,
        surveys: { title: "Hội nghị Test", checkin_theme: null },
      },
    ],
    [
      RESP_PAID_MISSING,
      {
        id: RESP_PAID_MISSING,
        survey_id: "surv-1",
        email: "paid-old@test.vn",
        payment_status: "paid",
        payment_amount: 500_000,
        payment_order_code: 777002,
        payment_checkout_url: null,
        payment_reference: "FT-EXISTING",
        payment_payer_name: null,
        payment_payer_bank: null,
        payment_payer_account: null,
        payment_transaction_datetime: null,
        submitted_at: "2026-08-20T07:50:00.000Z",
        paid_at: ORIGINAL_PAID_AT,
        surveys: { title: "Hội nghị Test", checkin_theme: null },
      },
    ],
  ]);

  const payosGetResults = {
    777001: {
      orderCode: 777001,
      amount: 500_000,
      amountPaid: 500_000,
      status: "PAID",
      transactions: [{
        reference: "FT-STATUS-001",
        amount: 500_000,
        description: "CME-777001",
        transactionDateTime: "2026-08-21 08:15:00",
        counterAccountBankName: "Vietcombank",
        counterAccountName: "LE THI THANH",
        counterAccountNumber: "0011223344",
      }],
    },
    777002: {
      orderCode: 777002,
      amount: 500_000,
      amountPaid: 500_000,
      status: "PAID",
      transactions: [{
        reference: "FT-SHOULD-NOT-OVERWRITE",
        amount: 500_000,
        description: "CME-777002",
        transactionDateTime: "2026-08-20 15:00:00",
        counterAccountBankName: "MBBank",
        counterAccountName: "PHAM QUOC HUNG",
        counterAccountNumber: "88889999",
      }],
    },
  };

  const mockSupabase = {
    createClient() {
      return {
        from(table) {
          if (table === "events") {
            const chain = {
              select() { return chain; },
              or() { return chain; },
              eq() { return chain; },
              limit() { return chain; },
              maybeSingle: async () => ({ data: null, error: null }),
            };
            return chain;
          }
          return {
            select() {
              let idVal = null;
              const chain = {
                eq(col, val) { if (col === "id") idVal = val; return chain; },
                maybeSingle: async () => ({ data: rows.has(idVal) ? { ...rows.get(idVal) } : null, error: null }),
              };
              return chain;
            },
            update(patch) {
              let idVal = null;
              let neqPair = null;
              const chain = {
                eq(col, val) { if (col === "id") idVal = val; return chain; },
                neq(col, val) { neqPair = [col, val]; return chain; },
                select() { return chain; },
                maybeSingle: async () => {
                  const cur = rows.get(idVal);
                  if (!cur) return { data: null, error: null };
                  if (neqPair && cur[neqPair[0]] === neqPair[1]) return { data: null, error: null };
                  const next = { ...cur, ...patch };
                  rows.set(idVal, next);
                  return { data: { id: next.id, email: next.email }, error: null };
                },
              };
              return chain;
            },
          };
        },
      };
    },
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": mockSupabase,
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.paymentRequests = { get: async (code) => payosGetResults[code] };
        }
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
  });

  try {
    const statusRoute = load("src/app/api/payos/status/route.ts");

    // 1. Pending -> paid stores all 5 bank/payer fields and triggers 1 email
    const r1 = await statusRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/payos/status?responseId=${RESP_PENDING}`),
    );
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).paymentStatus, "paid");
    const updated1 = rows.get(RESP_PENDING);
    assert.equal(updated1.payment_reference, "FT-STATUS-001");
    assert.equal(updated1.payment_payer_name, "LE THI THANH");
    assert.equal(updated1.payment_payer_bank, "Vietcombank");
    assert.equal(updated1.payment_payer_account, "0011223344");
    assert.equal(updated1.payment_transaction_datetime, "2026-08-21 08:15:00");
    assert.equal(sentEmails.length, 1);

    // 2. Already paid row missing payer fields gets backfilled WITHOUT touching paid_at, existing ref, or re-emailing
    const r2 = await statusRoute.GET(
      makeNextRequest(`https://app.isolution.vn/api/payos/status?responseId=${RESP_PAID_MISSING}`),
    );
    assert.equal(r2.status, 200);
    const updated2 = rows.get(RESP_PAID_MISSING);
    assert.equal(updated2.paid_at, ORIGINAL_PAID_AT);
    assert.equal(updated2.payment_reference, "FT-EXISTING");
    assert.equal(updated2.payment_payer_name, "PHAM QUOC HUNG");
    assert.equal(updated2.payment_payer_bank, "MBBank");
    assert.equal(updated2.payment_payer_account, "88889999");
    assert.equal(updated2.payment_transaction_datetime, "2026-08-20 15:00:00");
    assert.equal(sentEmails.length, 1, "Backfill on already-paid order must NEVER send a duplicate email");
  } finally {
    if (prevEnv.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prevEnv.url;
    if (prevEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevEnv.key;
    if (prevEnv.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevEnv.site;
    if (prevEnv.cid === undefined) delete process.env.PAYOS_CLIENT_ID; else process.env.PAYOS_CLIENT_ID = prevEnv.cid;
    if (prevEnv.akey === undefined) delete process.env.PAYOS_API_KEY; else process.env.PAYOS_API_KEY = prevEnv.akey;
    if (prevEnv.ckey === undefined) delete process.env.PAYOS_CHECKSUM_KEY; else process.env.PAYOS_CHECKSUM_KEY = prevEnv.ckey;
  }
});

test("POST /api/payos/webhook backfills missing payer fields on alreadyPaid rows without touching paid_at or sending duplicate email", async () => {
  const prevEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL,
    cid: process.env.PAYOS_CLIENT_ID,
    akey: process.env.PAYOS_API_KEY,
    ckey: process.env.PAYOS_CHECKSUM_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.isolution.vn";
  process.env.PAYOS_CLIENT_ID = "cid";
  process.env.PAYOS_API_KEY = "akey";
  process.env.PAYOS_CHECKSUM_KEY = "ckey";

  const { NextResponse, makeNextRequest } = createNextServerMock();
  const sentEmails = [];
  const ORIGINAL_PAID_AT = "2026-08-19T12:00:00.000Z";
  let dbRow = {
    id: "resp-already-paid",
    survey_id: "surv-1",
    email: "doctor@hospital.vn",
    payment_status: "paid",
    payment_amount: 500_000,
    payment_order_code: 555666,
    payment_reference: "FT-INIT",
    payment_payer_name: null,
    payment_payer_bank: null,
    payment_payer_account: null,
    payment_transaction_datetime: null,
    payment_raw: null,
    paid_at: ORIGINAL_PAID_AT,
  };

  const mockSupabase = {
    createClient() {
      return {
        from() {
          return {
            select() {
              let orderVal = null;
              const chain = {
                eq(_col, val) { orderVal = val; return chain; },
                maybeSingle: async () => ({
                  data: orderVal === dbRow.payment_order_code ? { ...dbRow } : null,
                  error: null,
                }),
              };
              return chain;
            },
            update(patch) {
              let idVal = null;
              const chain = {
                eq(col, val) { if (col === "id") idVal = val; return chain; },
                select() { return chain; },
                maybeSingle: async () => {
                  if (idVal !== dbRow.id) return { data: null, error: null };
                  dbRow = { ...dbRow, ...patch };
                  return { data: { id: dbRow.id }, error: null };
                },
              };
              return chain;
            },
          };
        },
      };
    },
  };

  const { load } = createTsLoader({
    "next/server": { NextResponse },
    "@supabase/supabase-js": mockSupabase,
    "@payos/node": {
      PayOS: class {
        constructor() {
          this.webhooks = { verify: async (payload) => payload.data };
        }
      },
    },
    "@/lib/server/checkin-email": {
      async sendCheckinEmail(input) {
        sentEmails.push(input);
        return { ok: true };
      },
    },
  });

  try {
    const webhookRoute = load("src/app/api/payos/webhook/route.ts");
    const body = {
      success: true,
      data: {
        code: "00",
        orderCode: 555666,
        amount: 500_000,
        paymentLinkId: "pl-555",
        reference: "FT-NEW-SHOULD-NOT-REPLACE",
        counterAccountName: "BS NGUYEN THI MAI",
        counterAccountBankName: "VietinBank",
        counterAccountNumber: "1020304050",
        transactionDateTime: "2026-08-19 18:59:55",
      },
    };

    // 1. First webhook on already-paid row backfills missing payer cols & payment_raw, preserves paid_at, zero emails
    const res1 = await webhookRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/payos/webhook", { method: "POST", body }),
    );
    assert.equal(res1.status, 200);
    assert.deepEqual(await res1.json(), { ok: true, alreadyPaid: true, backfilled: true });
    assert.equal(dbRow.paid_at, ORIGINAL_PAID_AT);
    assert.equal(dbRow.payment_reference, "FT-INIT");
    assert.equal(dbRow.payment_payer_name, "BS NGUYEN THI MAI");
    assert.equal(dbRow.payment_payer_bank, "VietinBank");
    assert.equal(dbRow.payment_payer_account, "1020304050");
    assert.equal(dbRow.payment_transaction_datetime, "2026-08-19 18:59:55");
    assert.ok(dbRow.payment_raw);
    assert.equal(sentEmails.length, 0);

    // 2. Second identical webhook sees nothing missing -> backfilled: false
    const res2 = await webhookRoute.POST(
      makeNextRequest("https://app.isolution.vn/api/payos/webhook", { method: "POST", body }),
    );
    assert.equal(res2.status, 200);
    assert.deepEqual(await res2.json(), { ok: true, alreadyPaid: true, backfilled: false });
    assert.equal(sentEmails.length, 0);
  } finally {
    if (prevEnv.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prevEnv.url;
    if (prevEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prevEnv.key;
    if (prevEnv.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = prevEnv.site;
    if (prevEnv.cid === undefined) delete process.env.PAYOS_CLIENT_ID; else process.env.PAYOS_CLIENT_ID = prevEnv.cid;
    if (prevEnv.akey === undefined) delete process.env.PAYOS_API_KEY; else process.env.PAYOS_API_KEY = prevEnv.akey;
    if (prevEnv.ckey === undefined) delete process.env.PAYOS_CHECKSUM_KEY; else process.env.PAYOS_CHECKSUM_KEY = prevEnv.ckey;
  }
});
