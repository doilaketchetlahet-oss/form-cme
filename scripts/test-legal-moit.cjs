// Unit tests for Bộ Công Thương (MOIT) legal config, policy documents,
// reserved slug protection, and custom-domain passthrough on /chinh-sach/*.
//
// Run: node --test scripts/test-legal-moit.cjs

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function createTsLoader(customMocks = {}) {
  const cache = new Map();

  function resolveFile(basePath) {
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      `${basePath}.js`,
      path.join(basePath, "index.ts"),
      path.join(basePath, "index.tsx"),
      path.join(basePath, "index.js"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  function load(relOrAbs) {
    if (Object.prototype.hasOwnProperty.call(customMocks, relOrAbs)) {
      return customMocks[relOrAbs];
    }
    const resolved = resolveFile(path.isAbsolute(relOrAbs) ? relOrAbs : path.join(ROOT, relOrAbs));
    if (!resolved) {
      throw new Error(`Cannot resolve module: ${relOrAbs}`);
    }
    if (cache.has(resolved)) return cache.get(resolved).exports;

    const source = fs.readFileSync(resolved, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: resolved,
    });

    const mod = { exports: {} };
    cache.set(resolved, mod);

    const localRequire = (spec) => {
      if (Object.prototype.hasOwnProperty.call(customMocks, spec)) {
        return customMocks[spec];
      }
      if (spec.startsWith("@/")) {
        return load(path.join(ROOT, "src", spec.slice(2)));
      }
      if (spec.startsWith("./") || spec.startsWith("../")) {
        return load(path.resolve(path.dirname(resolved), spec));
      }
      return Module.createRequire(resolved)(spec);
    };

    const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
    fn(mod.exports, localRequire, mod, resolved, path.dirname(resolved));
    return mod.exports;
  }

  return { load };
}

test("legal-config.ts: defaults, env overrides, strict online.gov.vn badge URL validation, and hotline href", () => {
  const { load } = createTsLoader();
  const legal = load("src/lib/legal-config.ts");

  const defaults = legal.getLegalConfig({});
  assert.equal(defaults.brandName, "I-solution Manager");
  assert.equal(defaults.ownerName, "CÔNG TY TNHH THIẾT KẾ MỸ THUẬT - DỊCH VỤ QUẢNG CÁO PHI LAO");
  assert.equal(defaults.businessRegNumber, "0303746573");
  assert.equal(defaults.businessRegIssuedDate, "07/04/2005");
  assert.equal(defaults.businessRegIssuedBy, "Sở Kế hoạch và Đầu tư Thành phố Hồ Chí Minh");
  assert.equal(defaults.address, "1262 Trường Sa, Phường Phú Nhuận, Thành phố Hồ Chí Minh, Việt Nam");
  assert.equal(defaults.representative, "PHAN NGỌC HỒNG");
  assert.equal(defaults.hotline, "0903 873 896");
  assert.equal(defaults.email, "sales@philao.com");
  assert.equal(defaults.companyWebsite, "www.philao.com");
  assert.equal(defaults.facebookUrl, "https://facebook.com/philao.com");
  assert.equal(defaults.websiteDomain, "tmh2027.philao.vn");
  assert.equal(legal.formatWebsiteUrl(defaults.websiteDomain), "https://tmh2027.philao.vn/");
  assert.equal(legal.formatWebsiteUrl("https://tmh2027.philao.vn/"), "https://tmh2027.philao.vn/");
  assert.equal(defaults.moitNotificationUrl, "");
  assert.equal(defaults.moitBadgeType, "notify");
  assert.equal(legal.formatHotlineHref(defaults.hotline), "tel:0903873896");
  assert.equal(legal.formatHotlineHref("[Số điện thoại hỗ trợ]"), null);
  assert.equal(legal.LEGAL_POLICY_LINKS.length, 5);

  // Strict online.gov.vn validation
  assert.equal(
    legal.normalizeMoitNotificationUrl("http://online.gov.vn/Home/WebDetails/123456"),
    "http://online.gov.vn/Home/WebDetails/123456",
  );
  assert.equal(
    legal.normalizeMoitNotificationUrl("https://online.gov.vn/Home/WebDetails/999999"),
    "https://online.gov.vn/Home/WebDetails/999999",
  );
  assert.equal(legal.normalizeMoitNotificationUrl("https://evil-online.gov.vn.attacker.com/x"), "");
  assert.equal(legal.normalizeMoitNotificationUrl("javascript:alert(1)"), "");

  // Env override works end-to-end
  const custom = legal.getLegalConfig({
    NEXT_PUBLIC_LEGAL_OWNER_NAME: "CÔNG TY TNHH PHI LAO",
    NEXT_PUBLIC_LEGAL_BUSINESS_REG_NUMBER: "0319999999",
    NEXT_PUBLIC_LEGAL_BUSINESS_REG_DATE: "10/01/2024",
    NEXT_PUBLIC_LEGAL_BUSINESS_REG_ISSUED_BY: "Sở KH&ĐT TP.HCM",
    NEXT_PUBLIC_LEGAL_ADDRESS: "123 Nguyễn Huệ, Quận 1, TP.HCM",
    NEXT_PUBLIC_LEGAL_REPRESENTATIVE: "Nguyễn Văn A",
    NEXT_PUBLIC_LEGAL_HOTLINE: "0901 234 567",
    NEXT_PUBLIC_LEGAL_EMAIL: "legal@hoithaotructuyen.net",
    NEXT_PUBLIC_MOIT_NOTIFICATION_URL: "http://online.gov.vn/Home/WebDetails/88888",
    NEXT_PUBLIC_MOIT_BADGE_TYPE: "register",
  });
  assert.equal(custom.ownerName, "CÔNG TY TNHH PHI LAO");
  assert.equal(custom.businessRegNumber, "0319999999");
  assert.equal(custom.moitNotificationUrl, "http://online.gov.vn/Home/WebDetails/88888");
  assert.equal(custom.moitBadgeType, "register");
  assert.equal(legal.formatHotlineHref(custom.hotline), "tel:0901234567");
  assert.match(legal.formatBusinessRegLine(custom), /0319999999.*10\/01\/2024.*Sở KH&ĐT TP\.HCM/);
});

test("legal-policies.ts: all 5 MOIT policy pages resolve and interpolate legal config dynamically", () => {
  const { load } = createTsLoader();
  const legal = load("src/lib/legal-config.ts");
  const policies = load("src/lib/legal-policies.ts");

  const cfg = legal.getLegalConfig({
    NEXT_PUBLIC_LEGAL_OWNER_NAME: "CÔNG TY TNHH DEMO BCT",
    NEXT_PUBLIC_LEGAL_BUSINESS_REG_NUMBER: "0312345678",
    NEXT_PUBLIC_LEGAL_ADDRESS: "456 Lê Lợi, Quận 1, TP.HCM",
    NEXT_PUBLIC_LEGAL_HOTLINE: "0988777666",
    NEXT_PUBLIC_LEGAL_EMAIL: "contact@demo-bct.vn",
  });

  assert.equal(policies.isLegalPolicySlug("khong-ton-tai"), false);

  for (const item of legal.LEGAL_POLICY_LINKS) {
    assert.equal(policies.isLegalPolicySlug(item.slug), true);
    const doc = policies.getLegalPolicyDocument(item.slug, cfg);
    assert.equal(doc.slug, item.slug);
    assert.ok(doc.title.length > 5);
    assert.ok(doc.sections.length >= 4, `Expected >=4 sections in ${item.slug}`);
  }

  // Default policies must reference official https://tmh2027.philao.vn/ and never dangky.hoithaotructuyen.net
  const defaultCfg = legal.getLegalConfig({});
  for (const item of legal.LEGAL_POLICY_LINKS) {
    const defaultDoc = policies.getLegalPolicyDocument(item.slug, defaultCfg);
    const defaultText = JSON.stringify(defaultDoc);
    assert.ok(
      defaultText.includes("https://tmh2027.philao.vn/"),
      `Expected https://tmh2027.philao.vn/ in ${item.slug}`,
    );
    assert.ok(
      !defaultText.includes("dangky.hoithaotructuyen.net"),
      `Did not expect dangky.hoithaotructuyen.net in ${item.slug}`,
    );
  }

  // Privacy policy must include all 7 mandatory Decree 52 sections + real owner metadata
  const privacy = policies.getLegalPolicyDocument("bao-mat", cfg);
  assert.equal(privacy.sections.length, 7);
  const privacyText = JSON.stringify(privacy);
  assert.ok(privacyText.includes("CÔNG TY TNHH DEMO BCT"));
  assert.ok(privacyText.includes("0312345678"));
  assert.ok(privacyText.includes("456 Lê Lợi, Quận 1, TP.HCM"));
  assert.ok(privacyText.includes("contact@demo-bct.vn"));
});

test("slug.ts & proxy.ts: chinh-sach is reserved and passes through cleanly on custom domains", async () => {
  const calls = [];
  const { load } = createTsLoader({
    "next/server": {
      NextResponse: {
        next: (init) => ({ type: "next", init }),
        redirect: (url, status) => ({ type: "redirect", url: String(url), status }),
        rewrite: (url, init) => ({ type: "rewrite", url: String(url), init }),
      },
    },
    "@/lib/server/event-domain-cache": {
      resolvePublishedEventDomain: async (host) => {
        calls.push(host);
        return { slug: "tmh2027" };
      },
    },
  });

  const slugMod = load("src/lib/landing/slug.ts");
  assert.equal(slugMod.isReservedSlug("chinh-sach"), true);
  assert.equal(slugMod.validateSlug("chinh-sach").ok, false);

  const proxyMod = load("src/proxy.ts");
  const makeReq = (pathname) => ({
    url: `https://hoithao.tmh.vn${pathname}`,
    headers: new Headers({ host: "hoithao.tmh.vn" }),
    nextUrl: {
      pathname,
      search: "",
      searchParams: new URLSearchParams(),
      clone() {
        return new URL(`https://hoithao.tmh.vn${pathname}`);
      },
    },
  });

  const resIndex = await proxyMod.proxy(makeReq("/chinh-sach"));
  assert.equal(resIndex.type, "next");
  const resDetail = await proxyMod.proxy(makeReq("/chinh-sach/bao-mat"));
  assert.equal(resDetail.type, "next");
  assert.equal(calls.length, 0, "Passthrough policy routes should not query custom-domain cache");
});
