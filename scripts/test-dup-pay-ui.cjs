// Live Duplicate Check While Typing + 3-Tier Early-Bird VietQR Bank Transfer
// + Admin Form Editor + HSCC Portal Manual Bank-Transfer Confirmation E2E UI Suite.
//
// Usage:
//   Option A (against an already-running production server on port 3112):
//     CHECKIN_TEST_DEPS=<dir with playwright or playwright-core> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-dup-pay-ui.cjs
//
//   Option B (self-hosted temporary `next start -p 3112`, stopped in finally):
//     DUP_PAY_E2E_SPAWN=1 CHECKIN_TEST_DEPS=<dir> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-dup-pay-ui.cjs
//
// All Supabase auth/REST, public duplicate/register APIs, admin form/portal APIs,
// and external requests are 100% mocked. Zero real database writes or emails occur.

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

function loadPlaywright() {
  const candidates = [];
  if (process.env.CHECKIN_TEST_DEPS) {
    candidates.push(createRequire(path.join(process.env.CHECKIN_TEST_DEPS, 'package.json')));
  }
  candidates.push(require);
  for (const loader of candidates) {
    for (const pkg of ['playwright', 'playwright-core']) {
      try {
        return loader(pkg);
      } catch {
        // try next
      }
    }
  }
  throw new Error(
    'Playwright not found. Set CHECKIN_TEST_DEPS to a directory with playwright or playwright-core installed.',
  );
}

const { chromium } = loadPlaywright();
require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });

const PORT = Number(process.env.DUP_PAY_E2E_PORT || 3112);
const BASE = (process.env.DUP_PAY_E2E_BASE || `http://localhost:${PORT}`).replace(/\/+$/, '');
const SUPABASE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mock.supabase.co').host;
  } catch {
    return 'mock.supabase.co';
  }
})();
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR ? path.resolve(process.env.SCREENSHOT_DIR) : null;
if (SCREENSHOT_DIR) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

const IDS = {
  event: 'e2027000-0000-4000-8000-000000000001',
  survey: 'd2027000-0000-4000-8000-000000000001',
  qName: 'd2027000-0000-4000-8000-000000000011',
  qPhone: 'd2027000-0000-4000-8000-000000000012',
  qEmail: 'd2027000-0000-4000-8000-000000000013',
  qCccd: 'd2027000-0000-4000-8000-000000000014',
  qTier: 'd2027000-0000-4000-8000-000000000015',
  regPaid: 'd2027000-0000-4000-8000-000000000021',
  regPending: 'd2027000-0000-4000-8000-000000000022',
  regCreated: 'd2027000-0000-4000-8000-000000000099',
};

const AUTH_USER = {
  id: randomUUID(),
  email: 'admin-ent2027@example.test',
  aud: 'authenticated',
  role: 'authenticated',
  user_metadata: {},
  app_metadata: {},
};
const AUTH_EXPIRES = Math.floor(Date.now() / 1000) + 3600;
const AUTH_TOKEN = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(
  JSON.stringify({ sub: AUTH_USER.id, email: AUTH_USER.email, exp: AUTH_EXPIRES }),
).toString('base64url')}.test-only`;
const AUTH_SESSION = {
  access_token: AUTH_TOKEN,
  refresh_token: 'test-only',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: AUTH_EXPIRES,
  user: AUTH_USER,
};

function buildEnt2027Fixture() {
  const bankInfo = {
    bankBin: '970415',
    bankCode: 'ICB',
    bankName: 'Ngân hàng TMCP Công Thương Việt Nam (VietinBank)',
    accountName: 'HIEP HOI Y HOC TPHCM-A04',
    accountNumber: '129000141011',
    transferTemplate: '{{name}} - Tham gia HNKH Hoi TMH Tp.HCM 2027',
    note: 'Đơn vị / Công ty tài trợ theo đoàn vui lòng gửi danh sách về email banthuky@hoitmh-hcm.vn để Ban tổ chức đối soát nhanh.',
  };

  const survey = {
    id: IDS.survey,
    prize_campaign_id: null,
    quiz_id: '',
    form_type: 'registration',
    position: 0,
    title: 'Đăng ký Hội nghị Khoa học Hội Tai Mũi Họng TP.HCM 2027',
    is_anonymous: true,
    thank_you_message: 'Cảm ơn Quý đại biểu đã đăng ký tham dự!',
    banner_url: null,
    accent_color: '#0369a1',
    redirect_url: null,
    redirect_delay: 5,
    email_subject: null,
    email_body: null,
    checkin_pin: null,
    checkin_theme: {
      duplicateCheck: {
        enabled: true,
        autoDetectEmailPhone: true,
        questionIds: [IDS.qCccd],
        excludedQuestionIds: [],
      },
    },
    scoring_config: null,
    payment_config: {
      enabled: true,
      paymentMethod: 'bank_transfer',
      pricingMode: 'by_choice',
      amount: 1200000,
      itemName: 'Phí tham dự Hội nghị TMH TP.HCM 2027',
      description: 'HNKH TMH TPHCM 2027',
      expiresInMinutes: 60,
      tierQuestionId: IDS.qTier,
      earlyBirdDeadline: '2027-02-01T00:00:00+07:00',
      earlyBirdLabel: 'Trước ngày 01/02/2027',
      tierAmounts: {
        '0': 1200000,
        '1': 500000,
        '2': 500000,
      },
      tierAfterDeadlineAmounts: {
        '0': 1500000,
      },
      tierNames: {
        '0': 'Đại biểu trực tiếp',
        '1': 'BS nội trú 2027',
        '2': 'Đại biểu trực tuyến',
      },
      tierBadges: {
        '0': 'Phổ biến',
        '1': 'Ưu đãi BSNT',
        '2': 'Trực tuyến',
      },
      tierDescriptions: {
        '0': [
          'Tham dự trực tiếp toàn bộ phiên khoa học & triển lãm',
          'Tài liệu hội nghị, ăn trưa và tiệc Gala kết nối',
          'Cấp chứng nhận đào tạo y khoa liên tục (CME)',
        ],
        '1': [
          'Áp dụng cho Bác sĩ nội trú năm 2027 (có thẻ xác nhận)',
          'Tham dự các phiên chuyên đề & tài liệu điện tử',
        ],
        '2': [
          'Truy cập nền tảng phát trực tuyến độ phân giải cao',
          'Tài liệu báo cáo điện tử & chứng nhận tham dự trực tuyến',
        ],
      },
      bankInfo,
    },
    vip_checkin_enabled: false,
    is_closed: false,
    close_at: null,
    created_at: '2026-12-01T08:00:00.000Z',
  };

  const questions = [
    {
      id: IDS.qName,
      survey_id: IDS.survey,
      position: 0,
      text: 'Họ và tên',
      type: 'text',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qPhone,
      survey_id: IDS.survey,
      position: 1,
      text: 'Số điện thoại',
      type: 'phone',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qEmail,
      survey_id: IDS.survey,
      position: 2,
      text: 'Email',
      type: 'text',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qCccd,
      survey_id: IDS.survey,
      position: 3,
      text: 'Số CCCD / CMND',
      type: 'text',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qTier,
      survey_id: IDS.survey,
      position: 4,
      text: 'Hạng vé tham dự',
      type: 'choice',
      options: ['Đại biểu trực tiếp', 'BS nội trú 2027', 'Đại biểu trực tuyến'],
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
  ];

  return { survey, questions, bankInfo };
}

function buildMockPortalPayload(survey) {
  const draftConfig = {
    version: 1,
    themePreset: 'botanical-green',
    colors: {
      pageBg: '#eef8df',
      navbarBg: '#8eca7d',
      navbarBorder: '#6aae52',
      primary: '#0b6b35',
      primaryDark: '#064c27',
      accentCrimson: '#ef2029',
      accentBlue: '#243f91',
      ctaBg: '#c84f0b',
      ctaHover: '#a84007',
      cardBorder: '#b8d98a',
      overviewCellBg: '#a8d18c',
    },
    navbar: {
      orgNameLine1: 'Hội Tai Mũi Họng TP.HCM',
      orgNameLine2: 'Hội nghị Khoa học Thường niên 2027',
      leftLogoUrl: '',
      rightLogoUrl: '',
      programLabel: 'Chương trình',
      proceedingsLabel: 'Kỷ yếu',
      proceedingsUrl: '',
      registerLabel: 'Đăng ký',
    },
    hero: {
      imageUrl: '/hscc/images/invite-bg.jpg',
      eyebrow: 'HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN 2027',
      titleLine1: 'HỘI NGHỊ TAI MŨI HỌNG TP.HCM 2027',
      titleLine2: 'CẬP NHẬT CHẨN ĐOÁN & PHẪU THUẬT NỘI SOI',
      description: 'Hội nghị chuyên ngành Tai Mũi Họng cấp chứng chỉ CME.',
      dateLabel: '12 - 13/03/2027',
      startDate: '2027-03-12',
      endDate: '2027-03-13',
      venueName: 'Trung tâm Hội nghị TP.HCM',
      venueCity: 'TP. Hồ Chí Minh',
      venueAddress: 'TP. Hồ Chí Minh',
      showCountdown: true,
      countdownTargetIso: '2027-03-12T08:00:00+07:00',
    },
    sections: {
      showSearch: true,
      showOverview: true,
      showSchedule: true,
      showSpeakers: true,
      showRegistration: true,
      showSponsors: true,
    },
    registration: {
      mode: 'embedded_form',
      externalUrl: '',
      sectionTitle: 'Đăng ký tham dự hội nghị',
      sectionSubtitle: 'Chuyển khoản ngân hàng VietQR & nhận mã QR check-in sau đối soát.',
      ctaLabel: 'Đăng ký ngay',
      showInlineForm: false,
      hotline: '0901 234 567',
      email: 'banthuky@hoitmh-hcm.vn',
    },
    sponsors: { heading: 'Đơn vị tài trợ', bannerImageUrl: '', items: [] },
    footer: {
      orgTitle: 'Hội Tai Mũi Họng TP.HCM 2027',
      metaLine: '12 - 13/03/2027 · TP. Hồ Chí Minh',
      contactLine: 'banthuky@hoitmh-hcm.vn',
      copyright: '© 2027 Hội Tai Mũi Họng TP.HCM',
    },
    seo: {
      shareTitle: 'Hội nghị Khoa học Hội Tai Mũi Họng TP.HCM 2027',
      shareDescription: 'Đăng ký trực tuyến 3 hạng vé Early Bird VietQR.',
      shareImageUrl: '',
      faviconUrl: '',
    },
    stats: { totalPosters: 0 },
  };

  return {
    ok: true,
    event: {
      id: IDS.event,
      name: 'Hội nghị Khoa học Hội Tai Mũi Họng TP.HCM 2027',
      description: draftConfig.hero.description,
      event_date: '2027-03-12',
      event_end_date: '2027-03-13',
      venue_name: 'Trung tâm Hội nghị TP.HCM',
      slug: 'hnkh-tmh-tphcm-2027',
      custom_domain: null,
      portal_mode: 'hscc',
      landing_enabled: true,
      landing_status: 'published',
      primary_survey_id: IDS.survey,
      form_ids: [IDS.survey],
      landing_published_at: '2026-12-01T08:00:00.000Z',
      landing_updated_at: '2026-12-05T08:00:00.000Z',
    },
    draftConfig,
    publishedConfig: structuredClone(draftConfig),
    hasUnpublishedChanges: false,
    previewToken: 'mock-preview',
    previewUrl: `${BASE}/e/hnkh-tmh-tphcm-2027?preview=mock`,
    publicUrl: `${BASE}/e/hnkh-tmh-tphcm-2027`,
    stats: {
      totalSpeakers: 0,
      landingSpeakers: 0,
      totalSessionGroups: 0,
      totalSessions: 0,
      totalPosters: 0,
      totalRegistrations: 2,
      totalCheckins: 1,
      checkinRate: 50,
      paidCount: 1,
      pendingPayments: 1,
      revenue: 1200000,
    },
    recentRegistrations: [],
    speakers: [],
    sessionGroups: [],
    sessions: [],
    primarySurveySummary: {
      id: IDS.survey,
      title: survey.title,
      formType: 'registration',
      isClosed: false,
      closeAt: null,
      paymentEnabled: true,
      paymentAmount: 1200000,
      paymentItemName: survey.payment_config.itemName,
      pricingMode: 'by_choice',
      tierQuestionId: IDS.qTier,
    },
    surveys: [
      {
        id: IDS.survey,
        title: survey.title,
        formType: 'registration',
        isClosed: false,
        closeAt: null,
        paymentEnabled: true,
        paymentAmount: 1200000,
        paymentItemName: survey.payment_config.itemName,
        pricingMode: 'by_choice',
        tierQuestionId: IDS.qTier,
      },
    ],
  };
}

async function saveShot(page, filename, opts = {}) {
  if (!SCREENSHOT_DIR) return null;
  const fullPath = path.join(SCREENSHOT_DIR, filename);
  await page.screenshot({ path: fullPath, ...opts });
  return fullPath;
}

function attachErrorListeners(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertCleanRun(label, { pageErrors, consoleErrors }, externalVietQrRequests = []) {
  assert.deepEqual(pageErrors, [], `${label}: unexpected uncaught page errors`);
  assert.deepEqual(consoleErrors, [], `${label}: unexpected console errors`);
  assert.deepEqual(
    externalVietQrRequests,
    [],
    `${label}: must NEVER request external img.vietqr.io (all VietQR rendering must be 100% local)`,
  );
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const offenders = [];
    if (sw > iw + 1) {
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.right > iw + 1 && r.width > 0 && r.height > 0) {
          offenders.push({
            tag: el.tagName.toLowerCase(),
            leaf: el.children.length === 0,
            cls: String(el.className || '').slice(0, 100),
            right: Math.round(r.right),
            width: Math.round(r.width),
            text: (el.textContent || '').trim().slice(0, 50),
          });
        }
      }
      offenders.sort((a, b) => Number(b.leaf) - Number(a.leaf) || b.right - a.right);
    }
    return { scrollWidth: sw, innerWidth: iw, offenders: offenders.slice(0, 10) };
  });
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `${label}: horizontal overflow (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}) offenders=${JSON.stringify(metrics.offenders)}`,
  );
}

function isLocalAppOrigin(url) {
  const host = url.hostname.toLowerCase();
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const expectedPort = String(new URL(BASE).port || (BASE.startsWith('https:') ? '443' : '80'));
  return port === expectedPort && (host === 'localhost' || host === '127.0.0.1');
}

async function waitForServerReady(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

function startTemporaryServer() {
  const nextBin = require.resolve('next/dist/bin/next');
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      NEXT_PUBLIC_SUPABASE_URL: 'https://placeholder.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  child.stdout?.on('data', (chunk) => logs.push(chunk.toString()));
  child.stderr?.on('data', (chunk) => logs.push(chunk.toString()));
  return { child, logs };
}

function stopChildServer(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup error
  }
}

// ─── Suite 1: Public ENT-Style 3-Tier Bank Transfer Form (/s/<mock-ent-id>) ──
async function testPublicEntForm(browser, viewport, labelTag) {
  const { survey, questions, bankInfo } = buildEnt2027Fixture();
  const checkDuplicateCalls = [];
  const registerCalls = [];
  const externalVietQrRequests = [];

  const context = await browser.newContext({ viewport });
  try {
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.hostname.toLowerCase().includes('vietqr.io')) {
        externalVietQrRequests.push(req.url());
        return route.abort();
      }

      if (url.host === SUPABASE_HOST) {
        if (url.pathname.endsWith('/surveys')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(survey),
          });
        }
        if (url.pathname.endsWith('/survey_questions')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(questions),
          });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }

      if (url.pathname === `/api/public/surveys/${IDS.survey}/check-duplicate` && req.method() === 'POST') {
        const body = req.postDataJSON() || {};
        checkDuplicateCalls.push(body);
        const rawValue = String(body.value || '').trim();
        const digits = rawValue.replace(/\D/g, '');
        if (body.questionId === IDS.qPhone && digits === '0901234567') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: true,
              duplicate: true,
              status: 'paid',
              fieldKind: 'phone',
              message:
                'Số điện thoại này đã được đăng ký và thanh toán trước đó. Vui lòng kiểm tra email hoặc liên hệ Ban tổ chức.',
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, duplicate: false }),
        });
      }

      if (url.pathname === `/api/public/surveys/${IDS.survey}/register` && req.method() === 'POST') {
        const body = req.postDataJSON() || {};
        registerCalls.push(body);
        const tierIdx = Number(body.answers?.[IDS.qTier] ?? 0);
        const amount = tierIdx === 0 ? 1200000 : 500000;
        const itemName = survey.payment_config.tierNames[String(tierIdx)] || 'Đại biểu trực tiếp';
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            duplicate: false,
            responseId: IDS.regCreated,
            paymentMethod: 'bank_transfer',
            paymentRequired: true,
            paymentStatus: 'pending',
            paymentAmount: amount,
            itemName,
            transferContent: 'Nguyen Van An - Tham gia HNKH Hoi TMH Tp.HCM 2027',
            bankInfo,
            isEarlyBird: tierIdx === 0,
          }),
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/s/${IDS.survey}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const nameCard = page.locator(`[data-question-id="${IDS.qName}"]`);
    const phoneCard = page.locator(`[data-question-id="${IDS.qPhone}"]`);
    const emailCard = page.locator(`[data-question-id="${IDS.qEmail}"]`);
    const cccdCard = page.locator(`[data-question-id="${IDS.qCccd}"]`);
    const tierCard = page.locator(`[data-question-id="${IDS.qTier}"]`);
    await nameCard.waitFor();
    await tierCard.waitFor();

    // 1. Verify 3-tier Early Bird prices, post-deadline 01/02/2027 + 1.500.000đ/₫ note & benefits bullets
    const tierButtons = tierCard.locator('button[type="button"]');
    assert.equal(await tierButtons.count(), 3, `${labelTag}: expected 3 ticket tier buttons`);
    const tierCardText = await tierCard.innerText();
    assert.match(tierCardText, /1\.200\.000\s*[₫đ]/, `${labelTag}: Tier 1 Early Bird 1.200.000 missing`);
    assert.match(tierCardText, /1\.500\.000\s*[₫đ]/, `${labelTag}: Tier 1 after-deadline 1.500.000 missing`);
    assert.ok(tierCardText.includes('01/02/2027'), `${labelTag}: Early Bird cutoff 01/02/2027 missing`);
    assert.match(tierCardText, /500\.000\s*[₫đ]/, `${labelTag}: Tier 2/3 price 500.000 missing`);
    assert.ok(
      tierCardText.includes('Cấp chứng nhận đào tạo y khoa liên tục (CME)'),
      `${labelTag}: Tier 1 benefits bullet missing`,
    );
    assert.ok(
      tierCardText.includes('Áp dụng cho Bác sĩ nội trú năm 2027'),
      `${labelTag}: Tier 2 benefits bullet missing`,
    );
    assert.ok(
      tierCardText.includes('Truy cập nền tảng phát trực tuyến độ phân giải cao'),
      `${labelTag}: Tier 3 benefits bullet missing`,
    );
    const tier1Text = await tierButtons.nth(0).innerText();
    const tier2Text = await tierButtons.nth(1).innerText();
    const tier3Text = await tierButtons.nth(2).innerText();
    assert.ok(
      /1\.200\.000\s*[₫đ]/.test(tier1Text) && /1\.500\.000\s*[₫đ]/.test(tier1Text),
      `${labelTag}: Tier 1 text mismatch: ${tier1Text}`,
    );
    assert.match(tier2Text, /500\.000\s*[₫đ]/, `${labelTag}: Tier 2 should display 500.000`);
    assert.match(tier3Text, /500\.000\s*[₫đ]/, `${labelTag}: Tier 3 should display 500.000`);

    // 2. Fill Name + Tier 1 + Fresh Email & CCCD + Duplicate Phone (0901234567)
    await nameCard.locator('input').fill('Nguyễn Văn An');
    await emailCard.locator('input').fill('bs.moi@hospital.vn');
    await cccdCard.locator('input').fill('079090001234');
    await tierButtons.nth(0).click();

    // Type duplicate phone and wait for debounced POST /check-duplicate
    await phoneCard.locator('input').fill('0901234567');
    await phoneCard.locator('[data-duplicate-feedback="paid"]').waitFor({ timeout: 5000 });
    assert.ok(
      checkDuplicateCalls.some(
        (c) => c.questionId === IDS.qPhone && String(c.value).replace(/\D/g, '') === '0901234567',
      ),
      `${labelTag}: expected POST /check-duplicate for duplicate phone 0901234567`,
    );

    // Wait for emerald clear badges on email & CCCD too
    await emailCard.locator('[data-duplicate-feedback="clear"]').waitFor({ timeout: 5000 });
    await cccdCard.locator('[data-duplicate-feedback="clear"]').waitFor({ timeout: 5000 });

    // Wait for local VietQR card image (data:image/png;base64,...)
    const qrCard = page.locator('[data-vietqr-card="true"][data-vietqr-mode="in_form"]');
    await qrCard.waitFor();
    const qrImg = qrCard.locator('img[alt*="VietQR"]');
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-vietqr-card="true"] img');
      return Boolean(img && img.getAttribute('src')?.startsWith('data:image/png;base64,') && img.naturalWidth > 100);
    });

    // Capture live duplicate warning + VietQR screenshot (scroll to top first so sticky header doesn't overlap)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    await assertNoHorizontalOverflow(page, `${labelTag} public form (duplicate state)`);
    await saveShot(page, `01-public-dup-alert-${labelTag}.png`, { fullPage: true });

    // Clicking Submit MUST block double-submit!
    const submitBtn = page.getByRole('button', { name: 'Hoàn tất đăng ký', exact: true });
    await submitBtn.click();
    await page.waitForTimeout(300);
    assert.equal(
      registerCalls.length,
      0,
      `${labelTag}: submit must be blocked while paid duplicate alert is active`,
    );

    // 3. Change phone to fresh 0987654321 → emerald "Chưa có đăng ký trùng" appears on all 3 checked fields
    await phoneCard.locator('input').fill('0987654321');
    await phoneCard.locator('[data-duplicate-feedback="clear"]').waitFor({ timeout: 5000 });
    assert.ok(
      (await phoneCard.locator('[data-duplicate-feedback="clear"]').innerText()).includes(
        'Chưa có đăng ký trùng',
      ),
      `${labelTag}: expected emerald "Chưa có đăng ký trùng" on phone`,
    );
    assert.ok(
      (await emailCard.locator('[data-duplicate-feedback="clear"]').innerText()).includes(
        'Chưa có đăng ký trùng',
      ),
      `${labelTag}: expected emerald "Chưa có đăng ký trùng" on email`,
    );
    assert.ok(
      (await cccdCard.locator('[data-duplicate-feedback="clear"]').innerText()).includes(
        'Chưa có đăng ký trùng',
      ),
      `${labelTag}: expected emerald "Chưa có đăng ký trùng" on CCCD`,
    );

    // 4. Verify Tier 1 VietQR Card details (local data-URL PNG, amount, account, accountName, dynamic content)
    const qrSrcTier1 = await qrImg.getAttribute('src');
    assert.ok(
      qrSrcTier1 && qrSrcTier1.startsWith('data:image/png;base64,') && qrSrcTier1.length > 500,
      `${labelTag}: expected local PNG data-URL for Tier 1 VietQR`,
    );
    const qrCardTextTier1 = await qrCard.innerText();
    assert.ok(qrCardTextTier1.includes('1.200.000'), `${labelTag}: VietQR card missing 1.200.000`);
    assert.ok(qrCardTextTier1.includes('129000141011'), `${labelTag}: VietQR card missing account 129000141011`);
    assert.ok(
      qrCardTextTier1.includes('HIEP HOI Y HOC TPHCM-A04'),
      `${labelTag}: VietQR card missing account name HIEP HOI Y HOC TPHCM-A04`,
    );
    const transferContentTier1 = (await qrCard.locator('[data-vietqr-content="true"]').innerText()).trim();
    assert.equal(
      transferContentTier1,
      'Nguyen Van An - Tham gia HNKH Hoi TMH Tp.HCM 2027',
      `${labelTag}: VietQR transfer content should be bank-safe ASCII matching QR payload`,
    );

    // Stale submit-blocking duplicate error banner must clear once the user enters a fresh phone
    assert.equal(
      await page.getByText('Số điện thoại này đã được đăng ký và thanh toán trước đó.').count(),
      0,
      `${labelTag}: stale form-level duplicate error banner must clear after fixing phone`,
    );

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    await assertNoHorizontalOverflow(page, `${labelTag} public form (clean + Tier 1 VietQR)`);
    await saveShot(page, `02-public-clean-vietqr-${labelTag}.png`, { fullPage: true });

    // 5. Switch to Tier 2 (BS nội trú 2027) → assert live update to 500.000 and QR src changes!
    await tierButtons.nth(1).click();
    await page.waitForFunction(
      (prevSrc) => {
        const amt = document.querySelector('[data-vietqr-amount="true"]')?.textContent || '';
        const img = document.querySelector('[data-vietqr-card="true"] img');
        const src = img?.getAttribute('src') || '';
        return amt.includes('500.000') && src.startsWith('data:image/png;base64,') && src !== prevSrc;
      },
      qrSrcTier1,
    );
    const qrSrcTier2 = await qrImg.getAttribute('src');
    assert.notEqual(qrSrcTier2, qrSrcTier1, `${labelTag}: switching to Tier 2 must regenerate local VietQR`);

    // 6. Switch back to Tier 1 & Submit → pending bank transfer confirmation screen, NO check-in QR!
    await tierButtons.nth(0).click();
    await page.waitForFunction(
      (expectedSrc) => {
        const amt = document.querySelector('[data-vietqr-amount="true"]')?.textContent || '';
        const img = document.querySelector('[data-vietqr-card="true"] img');
        return amt.includes('1.200.000') && img?.getAttribute('src') === expectedSrc;
      },
      qrSrcTier1,
    );

    await submitBtn.click();
    const confirmedWrap = page.locator('[data-bank-transfer-confirmed="true"]');
    await confirmedWrap.waitFor({ timeout: 5000 });
    assert.equal(registerCalls.length, 1, `${labelTag}: expected exactly 1 POST /register call`);
    assert.equal(registerCalls[0].answers[IDS.qTier], 0, `${labelTag}: expected Tier 1 (index 0) in register payload`);
    assert.equal(registerCalls[0].email, 'bs.moi@hospital.vn', `${labelTag}: expected fresh email in register payload`);

    await page
      .getByRole('heading', { name: 'Đăng ký thành công — Chờ xác nhận chuyển khoản', exact: true })
      .waitFor();
    const lockedQrCard = confirmedWrap.locator('[data-vietqr-card="true"][data-vietqr-mode="confirmed"]');
    await lockedQrCard.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-vietqr-mode="confirmed"] img');
      return Boolean(img && img.getAttribute('src')?.startsWith('data:image/png;base64,') && img.naturalWidth > 100);
    });
    assert.equal(
      await page.locator('.checkin-qr').count(),
      0,
      `${labelTag}: MUST NOT render premature check-in QR on pending bank transfer screen`,
    );
    assert.equal(
      await page.locator('a[href*="/checkin/"]').count(),
      0,
      `${labelTag}: MUST NOT expose /checkin/ link on pending bank transfer screen`,
    );

    await assertNoHorizontalOverflow(page, `${labelTag} confirmation screen`);
    await saveShot(page, `03-public-confirmed-${labelTag}.png`, { fullPage: true });
    assertCleanRun(`Suite 1 Public Form (${labelTag})`, errs, externalVietQrRequests);
    console.log(
      `✓ Suite 1 (${labelTag}): live duplicate check, submit guard, 3-tier Early Bird, dynamic local VietQR (0 external requests) & pending confirmation passed.`,
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 2: Admin Form Editor (/admin/forms/<mock-id>) ──────────────────────
async function testAdminFormEditor(browser, viewport, labelTag) {
  const { survey, questions } = buildEnt2027Fixture();
  const externalVietQrRequests = [];

  const context = await browser.newContext({ viewport });
  try {
    await context.addInitScript(
      ({ host, session }) => {
        localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
      },
      { host: SUPABASE_HOST, session: AUTH_SESSION },
    );

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.hostname.toLowerCase().includes('vietqr.io')) {
        externalVietQrRequests.push(req.url());
        return route.abort();
      }

      if (url.host === SUPABASE_HOST) {
        if (url.pathname.endsWith('/admin_members')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ role: 'owner', active: true, prize_draw_enabled: true }),
          });
        }
        if (url.pathname.endsWith('/surveys')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(survey),
          });
        }
        if (url.pathname.endsWith('/survey_questions')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(questions),
          });
        }
        if (url.pathname.endsWith('/user')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(AUTH_USER),
          });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }

      if (url.pathname.startsWith('/api/')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/forms/${IDS.survey}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // 1. Verify "Check trùng" pills on candidate questions (Họ tên, SĐT, Email, CCCD = 4 pills; 3 active)
    const dupPills = page.getByRole('button', { name: 'Check trùng', exact: true });
    await dupPills.first().waitFor({ timeout: 8000 });
    assert.equal(await dupPills.count(), 4, `${labelTag}: expected 4 Check trùng pills on text/phone questions`);
    const pressedStates = await dupPills.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('aria-pressed')),
    );
    assert.deepEqual(
      pressedStates,
      ['false', 'true', 'true', 'true'],
      `${labelTag}: expected Check trùng active on SĐT, Email, CCCD and inactive on Họ và tên`,
    );
    await assertNoHorizontalOverflow(page, `${labelTag} Form Editor (questions)`);

    // 2. Switch to Thanh toán tab and verify VietQR bank transfer + Early Bird cutoff + 3-tier amounts
    await page.getByRole('button', { name: 'Thanh toán', exact: true }).click();
    await page.getByRole('button', { name: /Chuyển khoản ngân hàng \(VietQR\)/ }).waitFor();
    await page.getByText('Tài khoản nhận chuyển khoản (VietQR Napas247)', { exact: true }).waitFor();

    const editorText = await page.locator('main, body').first().innerText();
    assert.ok(editorText.includes('01/02/2027'), `${labelTag}: Form Editor missing Early Bird cutoff 01/02/2027`);
    assert.ok(
      editorText.includes('1.200.000đ') && editorText.includes('1.500.000đ'),
      `${labelTag}: Form Editor missing Tier 1 1.200.000đ -> 1.500.000đ summary`,
    );
    assert.ok(editorText.includes('500.000đ'), `${labelTag}: Form Editor missing Tier 2/3 500.000đ summary`);

    const tier1BaseVal = await page.getByLabel('Mức phí cơ bản cho Đại biểu trực tiếp').inputValue();
    const tier2BaseVal = await page.getByLabel('Mức phí cơ bản cho BS nội trú 2027').inputValue();
    const tier3BaseVal = await page.getByLabel('Mức phí cơ bản cho Đại biểu trực tuyến').inputValue();
    assert.equal(tier1BaseVal, '1200000', `${labelTag}: Tier 1 base amount input mismatch`);
    assert.equal(tier2BaseVal, '500000', `${labelTag}: Tier 2 base amount input mismatch`);
    assert.equal(tier3BaseVal, '500000', `${labelTag}: Tier 3 base amount input mismatch`);

    const deadlineInput = page.locator('input[type="datetime-local"]').first();
    assert.equal(
      await deadlineInput.inputValue(),
      '2027-02-01T00:00',
      `${labelTag}: Early Bird datetime-local cutoff mismatch`,
    );

    await assertNoHorizontalOverflow(page, `${labelTag} Form Editor (payment tab)`);
    if (labelTag === 'desktop') {
      await saveShot(page, '04-admin-editor-vietqr-desktop.png', { fullPage: true });
    }
    assertCleanRun(`Suite 2 Form Editor (${labelTag})`, errs, externalVietQrRequests);
    console.log(
      `✓ Suite 2 (${labelTag}): Form Editor Check trùng pills, VietQR bank transfer, Early Bird cutoff & 3-tier amounts passed.`,
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 3: HSCC Portal Registrations (/admin/events/<id>/portal/registrations) ──
async function testHsccPortalConfirmBankTransfer(browser, viewport, labelTag) {
  const { survey, questions } = buildEnt2027Fixture();
  const portalPayload = buildMockPortalPayload(survey);
  const confirmCalls = [];
  const externalVietQrRequests = [];

  const registrationsState = {
    ok: true,
    surveyId: IDS.survey,
    surveyTitle: survey.title,
    isClosed: false,
    paymentEnabled: true,
    questions: questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      options: q.options,
      isHallSelector: false,
    })),
    registrations: [
      {
        id: IDS.regPaid,
        displayName: 'PGS.TS.BS. Lê Hoàng Minh',
        role: 'Trưởng khoa Tai Mũi Họng',
        hospital: 'Bệnh viện Tai Mũi Họng TP.HCM',
        phone: '0901234567',
        email: 'minh.le@hospital.vn',
        hall: null,
        submittedAt: '2026-12-05T08:00:00.000Z',
        checkedIn: true,
        checkedInAt: '2026-12-05T08:30:00.000Z',
        paymentStatus: 'paid',
        paymentAmount: 1200000,
        paymentOrderCode: 2027001,
        paymentReference: 'FT263400112233',
        paymentPayerName: 'LE HOANG MINH',
        paymentPayerBank: 'VietinBank',
        paymentPayerAccount: '101866677788',
        paymentTransactionDateTime: '2026-12-05 15:05:00',
        paidAt: '2026-12-05T08:05:00.000Z',
        emailStatus: 'sent',
        emailSentAt: '2026-12-05T08:05:10.000Z',
        answers: {
          [IDS.qName]: 'PGS.TS.BS. Lê Hoàng Minh',
          [IDS.qPhone]: '0901234567',
          [IDS.qEmail]: 'minh.le@hospital.vn',
          [IDS.qCccd]: '079075001122',
          [IDS.qTier]: 'Đại biểu trực tiếp',
        },
      },
      {
        id: IDS.regPending,
        displayName: 'BS. Nguyễn Văn An',
        role: 'Bác sĩ Tai Mũi Họng',
        hospital: 'Bệnh viện Đại học Y Dược TP.HCM',
        phone: '0987654321',
        email: 'bs.moi@hospital.vn',
        hall: null,
        submittedAt: '2026-12-06T09:15:00.000Z',
        checkedIn: false,
        checkedInAt: null,
        paymentStatus: 'pending',
        paymentAmount: 1200000,
        paymentOrderCode: null,
        paymentReference: null,
        paymentPayerName: null,
        paymentPayerBank: null,
        paymentPayerAccount: null,
        paymentTransactionDateTime: null,
        paidAt: null,
        emailStatus: null,
        emailSentAt: null,
        answers: {
          [IDS.qName]: 'BS. Nguyễn Văn An',
          [IDS.qPhone]: '0987654321',
          [IDS.qEmail]: 'bs.moi@hospital.vn',
          [IDS.qCccd]: '079090001234',
          [IDS.qTier]: 'Đại biểu trực tiếp',
        },
      },
    ],
    total: 2,
    filteredTotal: 2,
    summary: {
      total: 2,
      checkedIn: 1,
      paid: 1,
      pendingPayment: 1,
      paidWithPayerInfo: 1,
      revenue: 1200000,
    },
  };

  const context = await browser.newContext({ viewport });
  try {
    await context.addInitScript(
      ({ host, session }) => {
        localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
      },
      { host: SUPABASE_HOST, session: AUTH_SESSION },
    );

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.hostname.toLowerCase().includes('vietqr.io')) {
        externalVietQrRequests.push(req.url());
        return route.abort();
      }

      if (url.host === SUPABASE_HOST) {
        if (url.pathname.endsWith('/admin_members')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ role: 'owner', active: true, prize_draw_enabled: true }),
          });
        }
        if (url.pathname.endsWith('/user')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(AUTH_USER),
          });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }

      if (url.pathname === `/api/admin/events/${IDS.event}/portal` && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(portalPayload),
        });
      }

      if (url.pathname === `/api/admin/events/${IDS.event}/portal/registrations` && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(registrationsState),
        });
      }

      if (url.pathname === `/api/admin/forms/${IDS.survey}/confirm-payment` && req.method() === 'POST') {
        const body = req.postDataJSON() || {};
        confirmCalls.push(body);
        const row = registrationsState.registrations.find((r) => r.id === body.responseId);
        if (row) {
          row.paymentStatus = 'paid';
          row.paymentReference = body.paymentReference || null;
          row.paymentPayerName = body.paymentPayerName || null;
          row.paymentPayerBank = body.paymentPayerBank || null;
          row.paidAt = '2026-12-06T09:30:00.000Z';
          row.emailStatus = 'sent';
          row.emailSentAt = '2026-12-06T09:30:05.000Z';
          registrationsState.summary.paid = 2;
          registrationsState.summary.pendingPayment = 0;
          registrationsState.summary.revenue = 2400000;
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            alreadyPaid: false,
            responseId: body.responseId,
            paymentStatus: 'paid',
            paidAt: '2026-12-06T09:30:00.000Z',
            emailSent: true,
          }),
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/events/${IDS.event}/portal/registrations`, {
      waitUntil: 'networkidle',
    });
    await page.evaluate(() => document.fonts.ready);

    // Verify pending bank-transfer row shows "Xác nhận CK" button (and paid row does not)
    await page.getByText('BS. Nguyễn Văn An', { exact: true }).waitFor();
    const confirmRowBtns = page.getByRole('button', { name: 'Xác nhận CK', exact: true });
    assert.equal(
      await confirmRowBtns.count(),
      1,
      `${labelTag}: expected exactly 1 "Xác nhận CK" button on pending manual bank-transfer row`,
    );

    await assertNoHorizontalOverflow(page, `${labelTag} Portal Registrations (table)`);

    // Open confirmation dialog
    await confirmRowBtns.first().click();
    const dialog = page.getByRole('dialog', { name: 'Xác nhận chuyển khoản ngân hàng' });
    await dialog.waitFor();

    await dialog.getByLabel('Mã tham chiếu FT (tuỳ chọn)').fill('FT270123456789');
    await dialog.getByLabel('Tên tài khoản chuyển (tuỳ chọn)').fill('NGUYEN VAN AN');
    await dialog.getByLabel('Ngân hàng chuyển (tuỳ chọn)').fill('VietinBank');

    if (labelTag === 'desktop') {
      await saveShot(page, '05-portal-confirm-bank-transfer-desktop.png');
    }

    // Submit confirmation → calls POST /api/admin/forms/<surveyId>/confirm-payment → shows success toast
    await dialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
    await page
      .getByText('Đã xác nhận chuyển khoản & gửi email mã QR!', { exact: true })
      .waitFor({ timeout: 5000 });

    assert.equal(confirmCalls.length, 1, `${labelTag}: expected 1 POST /confirm-payment call`);
    assert.deepEqual(confirmCalls[0], {
      responseId: IDS.regPending,
      paymentReference: 'FT270123456789',
      paymentPayerName: 'NGUYEN VAN AN',
      paymentPayerBank: 'VietinBank',
    });

    // After refresh, Xác nhận CK button should disappear because row is now paid
    await page.waitForFunction(() => {
      const buttons = [...document.querySelectorAll('button')];
      return !buttons.some((b) => (b.textContent || '').trim() === 'Xác nhận CK');
    });

    await assertNoHorizontalOverflow(page, `${labelTag} Portal Registrations (after confirm)`);
    assertCleanRun(`Suite 3 Portal Registrations (${labelTag})`, errs, externalVietQrRequests);
    console.log(
      `✓ Suite 3 (${labelTag}): HSCC Portal "Xác nhận CK" dialog, POST /confirm-payment & success toast passed.`,
    );
  } finally {
    await context.close();
  }
}

(async () => {
  let serverProc = null;
  let browser = null;
  const shouldSpawn = process.env.DUP_PAY_E2E_SPAWN === '1';

  try {
    if (shouldSpawn) {
      serverProc = startTemporaryServer();
      await waitForServerReady(`${BASE}/`);
    }

    const launchOpts = { headless: true };
    if (process.env.PLAYWRIGHT_CHANNEL) {
      launchOpts.channel = process.env.PLAYWRIGHT_CHANNEL;
    }
    browser = await chromium.launch(launchOpts);

    const runs = [
      ['Suite 1 (desktop)', () => testPublicEntForm(browser, { width: 1440, height: 900 }, 'desktop')],
      ['Suite 2 (desktop)', () => testAdminFormEditor(browser, { width: 1440, height: 900 }, 'desktop')],
      ['Suite 3 (desktop)', () => testHsccPortalConfirmBankTransfer(browser, { width: 1440, height: 900 }, 'desktop')],
      ['Suite 1 (mobile)', () => testPublicEntForm(browser, { width: 390, height: 844 }, 'mobile')],
      ['Suite 2 (mobile)', () => testAdminFormEditor(browser, { width: 390, height: 844 }, 'mobile')],
      ['Suite 3 (mobile)', () => testHsccPortalConfirmBankTransfer(browser, { width: 390, height: 844 }, 'mobile')],
    ];
    const failures = [];
    for (const [name, fn] of runs) {
      try {
        await fn();
      } catch (err) {
        if (process.env.DUP_PAY_E2E_CONTINUE === '1') {
          failures.push({ name, err });
          console.error(`✗ ${name} FAILED:`, err?.message || err);
        } else {
          throw err;
        }
      }
    }
    if (failures.length > 0) {
      throw new Error(`${failures.length} run(s) failed: ${failures.map((f) => f.name).join(', ')}`);
    }

    console.log(
      `\nALL DUP-PAY & VIETQR E2E UI CHECKS PASSED (6/6 viewport runs across 3 suites).${
        SCREENSHOT_DIR ? ` Screenshots saved in: ${SCREENSHOT_DIR}` : ''
      }`,
    );
  } catch (error) {
    console.error('\nDUP-PAY & VIETQR E2E UI FAILED:', error);
    if (serverProc?.logs?.length) {
      console.error('Server logs (tail):\n', serverProc.logs.join('').slice(-2500));
    }
    process.exitCode = 1;
  } finally {
    await browser?.close();
    stopChildServer(serverProc?.child);
  }
})();
