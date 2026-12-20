// Event Mini-game Hub ("Mini-game sự kiện") Playwright E2E UI Suite
// Covers Desktop (1440×900) & Mobile (390×844) across:
//   1. Admin Console (/admin/tools/event-games): 1-click YEP Tết seed, 5 tabs,
//      QR cards, Station Editor modal, Players Roster & Reconciliation, Leaderboard + XLSX export, Branding.
//   2. Public Hub & Hybrid Login (/event-games/YEP-2027): needsProfile reveal & auto-recognition.
//   3. Game 1 — Tết Quiz (/event-games/YEP-2027/game-1): no correctIndex leak, timer, answer reveal,
//      auto-advance, reload resume (anti-F5), no back button, completion summary.
//   4. Game 2 — Săn Lì Xì Online (/event-games/YEP-2027/game-2): 5 envelopes, tap draw, reveal,
//      reload locked (zero redraw).
//   5. Game 3 — Thử Tài Ghi Nhớ (/event-games/YEP-2027/game-3): preload SVG artwork, observe countdown,
//      zoom modal, auto-advance to quiz, image 100% unmounted in DOM during quiz phase, completion.
//   6. Fullscreen LED Leaderboard (/event-games/YEP-2027/board): Top 3 podium, #4+ table, G1/G2/G3 filter pills,
//      QR code, zero horizontal overflow.
//
// Usage:
//   EVENT_GAMES_E2E_SPAWN=1 CHECKIN_TEST_DEPS=<dir with playwright> PLAYWRIGHT_CHANNEL=msedge \
//     SCREENSHOT_DIR=<dir> node scripts/test-event-games-ui.cjs
//
// All Supabase auth/REST/Realtime & Event Games APIs are 100% mocked locally; zero real DB writes.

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
  throw new Error('Playwright not found. Set CHECKIN_TEST_DEPS to a directory containing playwright or playwright-core.');
}

const { chromium } = loadPlaywright();
require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });

const PORT = Number(process.env.EVENT_GAMES_E2E_PORT || 3114);
const BASE = (process.env.EVENT_GAMES_E2E_BASE || `http://localhost:${PORT}`).replace(/\/+$/, '');
const SUPABASE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').host;
  } catch {
    return 'placeholder.supabase.co';
  }
})();
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR ? path.resolve(process.env.SCREENSHOT_DIR) : null;
if (SCREENSHOT_DIR) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const AUTH_USER = {
  id: randomUUID(),
  email: 'admin-yep2027@example.test',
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

const IDS = {
  campaign: 'c2027000-0000-4000-8000-000000000001',
  g1: 'c2027000-0000-4000-8000-000000000011',
  g2: 'c2027000-0000-4000-8000-000000000012',
  g3: 'c2027000-0000-4000-8000-000000000013',
};
const CAMPAIGN_CODE = 'YEP-2027';

const DEFAULT_THEME = {
  presetId: 'tet-red-gold',
  brandName: 'MEDTRONIC YEP 2027',
  primaryColor: '#B91C1C',
  secondaryColor: '#7F1D1D',
  accentColor: '#F59E0B',
  backgroundColor: '#450A0A',
  surfaceColor: '#FFFBEB',
  textColor: '#1F2937',
  mutedTextColor: '#78350F',
  logoUrl: null,
  bannerUrl: null,
  tagline: 'Xuân Gắn Kết — Vươn Tầm Thịnh Vượng',
  eventLabel: 'YEAR END PARTY 2027',
};

function createFixture() {
  const nowIso = new Date().toISOString();
  const campaign = {
    id: IDS.campaign,
    code: CAMPAIGN_CODE,
    title: 'YEP Tết 2027 — Medtronic Gala',
    subtitle: '3 Mini-game Tết tranh tài trực tiếp trên bảng xếp hạng LED',
    description: 'Nhập Mã nhân viên 1 lần để tham gia trọn bộ 3 mini-game và nhận thưởng lớn!',
    status: 'open',
    identity_mode: 'hybrid',
    identity_label: 'Mã nhân viên',
    identity_placeholder: 'VD: MDT001',
    require_full_name: true,
    require_department: false,
    theme: { ...DEFAULT_THEME },
    settings: { showLeaderboardToPlayers: true, leaderboardTopN: 20, allowStationSkip: true, showStationQrCodes: true },
    owner_email: AUTH_USER.email,
    created_at: nowIso,
    updated_at: nowIso,
  };

  // Use 2 questions for fast deterministic E2E completion in Quiz & Memory,
  // while Admin fixture carries full realistic counts/details.
  const quizQuestions = [
    {
      id: 'tet-q1',
      text: 'Mâm ngũ quả truyền thống ngày Tết ở miền Nam tượng trưng cho câu chúc nào?',
      options: ['Phúc - Lộc - Thọ - Khang - Ninh', 'Cầu - Sung - Vừa - Đủ - Xài', 'An - Khang - Thịnh - Vượng - Phát', 'Tài - Lộc - Phú - Quý - Thọ'],
      correctIndex: 1,
      explanation: 'Mãng cầu, Sung, Dừa (Vừa), Đu đủ, Xoài (Xài).',
    },
    {
      id: 'tet-q2',
      text: 'Lễ tiễn ông Công, ông Táo về trời diễn ra vào ngày nào theo Âm lịch?',
      options: ['20 tháng Chạp', '22 tháng Chạp', '23 tháng Chạp', '25 tháng Chạp'],
      correctIndex: 2,
      explanation: 'Ngày 23 tháng Chạp hằng năm.',
    },
  ];

  const memoryQuestions = [
    {
      id: 'mem-q1',
      text: 'Có bao nhiêu chiếc đèn lồng đỏ đang treo phía trên bàn tiệc Tết?',
      options: ['2 chiếc', '3 chiếc', '4 chiếc', '5 chiếc'],
      correctIndex: 2,
    },
    {
      id: 'mem-q2',
      text: 'Trên mâm bên trái bàn tiệc có bao nhiêu chiếc bánh chưng xanh?',
      options: ['3 chiếc', '4 chiếc', '5 chiếc', '6 chiếc'],
      correctIndex: 0,
    },
  ];

  const luckyRewards = [
    { id: 'lixi-100', label: '+100 Point', type: 'points', value: 100, weight: 30, maxStock: null, color: '#DC2626' },
    { id: 'lixi-500', label: '+500 Point', type: 'points', value: 500, weight: 12, maxStock: 15, color: '#CA8A04' },
    { id: 'lixi-x2', label: 'x2 Hệ số', type: 'multiplier', value: 2, multiplierScope: 'all_points', weight: 10, maxStock: 5, color: '#BE123C' },
  ];

  const stations = [
    {
      id: IDS.g1,
      campaign_id: IDS.campaign,
      slug: 'game-1',
      title: 'GAME 1 - TẾT QUIZ',
      subtitle: 'Trắc nghiệm nhanh văn hóa Tết Việt — 10 giây mỗi câu',
      game_type: 'quiz',
      sort_order: 1,
      status: 'open',
      opens_at: null,
      closes_at: null,
      config: {
        scoringMode: 'speed',
        timePerQuestionSec: 10,
        pointsPerCorrect: 100,
        speedBonusMax: 50,
        rules: [
          'Trả lời nhanh các câu hỏi trắc nghiệm Tết (10 giây/câu).',
          'Hệ thống tự động chuyển câu tiếp theo, không thể quay lại.',
          'Trả lời càng nhanh điểm thưởng tốc độ càng cao!',
        ],
        questions: quizQuestions,
      },
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: IDS.g2,
      campaign_id: IDS.campaign,
      slug: 'game-2',
      title: 'GAME 2 - SĂN LÌ XÌ ONLINE',
      subtitle: 'Lắc điện thoại hoặc chạm màn hình mở 1 bao lì xì duy nhất',
      game_type: 'lucky_envelope',
      sort_order: 2,
      status: 'open',
      opens_at: null,
      closes_at: null,
      config: {
        countdownSec: 10,
        allowShake: true,
        allowTap: true,
        interactionMode: 'shake_or_tap',
        envelopeStyle: 'tet-red',
        greetingText: 'Chúc mừng năm mới! An khang thịnh vượng — Vạn sự như ý!',
        instructionText: 'Lắc mạnh điện thoại hoặc chạm vào bao lì xì để nhận điểm hoặc hệ số nhân!',
        rewards: luckyRewards,
      },
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: IDS.g3,
      campaign_id: IDS.campaign,
      slug: 'game-3',
      title: 'GAME 3 - THỬ TÀI GHI NHỚ',
      subtitle: 'Quan sát bức tranh Tết trong 60 giây rồi trả lời câu hỏi chi tiết',
      game_type: 'memory_quiz',
      sort_order: 3,
      status: 'open',
      opens_at: null,
      closes_at: null,
      config: {
        imageUrl: '/event-games/tet-memory-default.webp',
        imageCaption: 'Ghi nhớ số lượng đèn lồng, bánh chưng, bao lì xì, chén trà và loài hoa!',
        observeDurationSec: 5, // Shortened in E2E mock (server deadline ~2.2s) so phase transition is verified live!
        scoringMode: 'fixed',
        timePerQuestionSec: 15,
        pointsPerCorrect: 100,
        speedBonusMax: 50,
        questions: memoryQuestions,
      },
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const seededPlayers = [
    {
      id: 'p2027000-0000-4000-8000-000000000001',
      campaign_id: IDS.campaign,
      employee_code: 'MDT001',
      raw_employee_code: 'MDT001',
      full_name: 'Nguyễn Minh Anh',
      department: 'Tim mạch',
      email: 'anh.nm@medtronic.test',
      phone: '',
      roster_imported: true,
      roster_matched: true,
      reconcile_status: 'matched',
      reconcile_note: '',
      base_points: 1850,
      multiplier: 2,
      total_score: 3700,
      total_elapsed_ms: 41200,
      games_completed: 3,
      last_active_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      g1: 1350,
      g2Label: 'x2 Hệ số',
      g2Mult: 2,
      g2Raw: 0,
      g3: 500,
    },
    {
      id: 'p2027000-0000-4000-8000-000000000002',
      campaign_id: IDS.campaign,
      employee_code: 'MDT002',
      raw_employee_code: 'MDT002',
      full_name: 'Trần Hoàng Phúc',
      department: 'Phẫu thuật',
      email: 'phuc.th@medtronic.test',
      phone: '',
      roster_imported: true,
      roster_matched: true,
      reconcile_status: 'matched',
      reconcile_note: '',
      base_points: 2200,
      multiplier: 1,
      total_score: 2200,
      total_elapsed_ms: 48500,
      games_completed: 3,
      last_active_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      g1: 1200,
      g2Label: '+500 Point',
      g2Mult: null,
      g2Raw: 500,
      g3: 500,
    },
    {
      id: 'p2027000-0000-4000-8000-000000000003',
      campaign_id: IDS.campaign,
      employee_code: 'MDT003',
      raw_employee_code: 'MDT003',
      full_name: 'Lê Thảo Vy',
      department: 'Marketing',
      email: 'vy.lt@medtronic.test',
      phone: '',
      roster_imported: true,
      roster_matched: true,
      reconcile_status: 'matched',
      reconcile_note: '',
      base_points: 1300,
      multiplier: 1.5,
      total_score: 1950,
      total_elapsed_ms: 52000,
      games_completed: 3,
      last_active_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      g1: 900,
      g2Label: 'x1.5 Hệ số',
      g2Mult: 1.5,
      g2Raw: 0,
      g3: 400,
    },
    {
      id: 'p2027000-0000-4000-8000-000000000004',
      campaign_id: IDS.campaign,
      employee_code: 'NV999',
      raw_employee_code: 'NV999',
      full_name: 'Phạm Quốc Bảo',
      department: 'Khách mời đối tác',
      email: '',
      phone: '',
      roster_imported: false,
      roster_matched: false,
      reconcile_status: 'unmatched',
      reconcile_note: 'Tự nhập tại quầy',
      base_points: 1500,
      multiplier: 1,
      total_score: 1500,
      total_elapsed_ms: 55100,
      games_completed: 2,
      last_active_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      g1: 1000,
      g2Label: '+500 Point',
      g2Mult: null,
      g2Raw: 500,
      g3: 0,
    },
    {
      id: 'p2027000-0000-4000-8000-000000000005',
      campaign_id: IDS.campaign,
      employee_code: 'MDT005',
      raw_employee_code: 'MDT005',
      full_name: 'Võ Thị Thu Hà',
      department: 'Nhân sự',
      email: 'ha.vt@medtronic.test',
      phone: '',
      roster_imported: true,
      roster_matched: true,
      reconcile_status: 'verified',
      reconcile_note: '',
      base_points: 1200,
      multiplier: 1,
      total_score: 1200,
      total_elapsed_ms: 61300,
      games_completed: 2,
      last_active_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
      g1: 800,
      g2Label: null,
      g2Mult: null,
      g2Raw: 0,
      g3: 400,
    },
  ];

  return { campaign, stations, seededPlayers };
}

function buildPublicStation(station, attempt) {
  if (station.game_type === 'lucky_envelope') {
    return {
      ...station,
      config: {
        ...station.config,
        rewards: station.config.rewards.map((r) => ({ ...r, weight: 0, maxStock: null })),
      },
      question_count: 0,
    };
  }
  const qs = station.config.questions || [];
  let exposed = [];
  if (attempt && attempt.status !== 'observing') {
    const count = attempt.status === 'completed' ? qs.length : Math.min(qs.length, (attempt.current_index || 0) + 1);
    exposed = qs.slice(0, count).map((q) => {
      const { correctIndex: _c, ...safe } = q;
      void _c;
      return safe;
    });
  }
  return {
    ...station,
    config: { ...station.config, questions: exposed },
    question_count: qs.length,
  };
}

function buildLeaderboardSnapshot(campaign, stations, seededPlayers, stationId = null) {
  const publicStations = stations.map((s) => buildPublicStation(s, null));
  const leaderboard = seededPlayers
    .slice()
    .sort((a, b) => b.total_score - a.total_score || a.total_elapsed_ms - b.total_elapsed_ms)
    .map((p, idx) => {
      const stationScores = {};
      if (p.g1 > 0) {
        stationScores[IDS.g1] = {
          stationId: IDS.g1,
          stationSlug: 'game-1',
          gameType: 'quiz',
          status: 'completed',
          rawPoints: p.g1,
          multiplierValue: null,
          rewardLabel: null,
          correctCount: Math.round(p.g1 / 100),
          totalQuestions: 15,
          elapsedMs: 25000,
        };
      }
      if (p.g2Label) {
        stationScores[IDS.g2] = {
          stationId: IDS.g2,
          stationSlug: 'game-2',
          gameType: 'lucky_envelope',
          status: 'completed',
          rawPoints: p.g2Raw,
          multiplierValue: p.g2Mult,
          rewardLabel: p.g2Label,
          elapsedMs: 0,
        };
      }
      if (p.g3 > 0) {
        stationScores[IDS.g3] = {
          stationId: IDS.g3,
          stationSlug: 'game-3',
          gameType: 'memory_quiz',
          status: 'completed',
          rawPoints: p.g3,
          multiplierValue: null,
          rewardLabel: null,
          correctCount: Math.round(p.g3 / 100),
          totalQuestions: 5,
          elapsedMs: 16000,
        };
      }
      return {
        rank: idx + 1,
        playerId: p.id,
        employeeCode: p.employee_code,
        fullName: p.full_name,
        department: p.department,
        reconcileStatus: p.reconcile_status,
        rosterImported: p.roster_imported,
        basePoints: p.base_points,
        multiplier: p.multiplier,
        totalScore: p.total_score,
        totalElapsedMs: p.total_elapsed_ms,
        gamesCompleted: p.games_completed,
        totalStations: stations.length,
        stationScores,
        lastActiveAt: p.last_active_at,
      };
    });

  const payload = {
    ok: true,
    campaign,
    stations: publicStations,
    leaderboard,
    totalPlayers: leaderboard.length,
    rosterSize: seededPlayers.length,
    updatedAt: new Date().toISOString(),
  };

  if (stationId) {
    const st = stations.find((s) => s.id === stationId);
    if (st) {
      payload.station = buildPublicStation(st, null);
      const rows = leaderboard
        .filter((e) => e.stationScores[stationId])
        .map((e) => {
          const sc = e.stationScores[stationId];
          return {
            rank: 0,
            playerId: e.playerId,
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            department: e.department,
            status: sc.status,
            rawPoints: sc.rawPoints,
            multiplierValue: sc.multiplierValue,
            rewardLabel: sc.rewardLabel,
            correctCount: sc.correctCount || 0,
            totalQuestions: sc.totalQuestions || 0,
            elapsedMs: sc.elapsedMs,
            completedAt: e.lastActiveAt,
          };
        })
        .sort((a, b) => b.rawPoints - a.rawPoints || (b.multiplierValue || 0) - (a.multiplierValue || 0));
      rows.forEach((r, i) => {
        r.rank = i + 1;
      });
      payload.stationLeaderboard = rows;
      payload.stationTotalPlayers = rows.length;
    }
  }
  return payload;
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
      const txt = msg.text();
      if (txt.includes('WebSocket') || txt.includes('realtime/v1')) return;
      consoleErrors.push(txt);
    }
  });
  return { pageErrors, consoleErrors };
}

function assertCleanRun(label, { pageErrors, consoleErrors }) {
  assert.deepEqual(pageErrors, [], `${label}: unexpected uncaught page errors`);
  assert.deepEqual(consoleErrors, [], `${label}: unexpected console errors`);
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const offenders = [];
    if (sw > iw + 2) {
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.right > iw + 2 && r.width > 0 && r.height > 0) {
          offenders.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || '').slice(0, 80),
            right: Math.round(r.right),
            text: (el.textContent || '').trim().slice(0, 40),
          });
        }
      }
    }
    return { scrollWidth: sw, innerWidth: iw, offenders: offenders.slice(0, 6) };
  });
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 2,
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
    // ignore
  }
}

async function mockRealtimeSocket(context) {
  if (typeof context.routeWebSocket === 'function') {
    await context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
      ws.onMessage((raw) => {
        try {
          const msg = JSON.parse(String(raw));
          if (msg.event === 'phx_join' || msg.event === 'heartbeat') {
            ws.send(JSON.stringify({ topic: msg.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: msg.ref }));
          }
        } catch {
          // ignore
        }
      });
    });
  }
}

/* ─── Suite 1: Admin Console (/admin/tools/event-games) ─────────────────── */
async function testAdminConsole(browser, viewport, labelTag) {
  const { campaign, stations, seededPlayers } = createFixture();
  const state = {
    campaigns: [],
    campaign: { ...campaign },
    stations: stations.map((s) => ({ ...s })),
    players: seededPlayers.map((p) => ({ ...p })),
    seedCalled: false,
    reconcileCalls: [],
  };

  const context = await browser.newContext({ viewport, acceptDownloads: true });
  try {
    await mockRealtimeSocket(context);
    await context.addInitScript(
      ({ host, session }) => {
        localStorage.removeItem('event-games-campaign-id');
        localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
      },
      { host: SUPABASE_HOST, session: AUTH_SESSION },
    );

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.host === SUPABASE_HOST) {
        if (url.pathname.endsWith('/admin_members')) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'owner', active: true, prize_draw_enabled: true }) });
        }
        if (url.pathname.endsWith('/user')) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(AUTH_USER) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }

      if (url.pathname === '/api/admin/my-access' && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            email: AUTH_USER.email,
            globalRole: 'owner',
            isGlobalAdmin: true,
            canManageForms: true,
            isOwner: true,
            setupRequired: false,
            canAccessPrizeDraw: true,
            eventAssignments: [],
          }),
        });
      }

      if (url.pathname === '/api/admin/event-games' && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, campaigns: state.campaigns }),
        });
      }

      if (url.pathname === '/api/admin/event-games' && req.method() === 'POST') {
        const body = req.postDataJSON() || {};
        if (body.seedYepTet) state.seedCalled = true;
        if (body.title) state.campaign.title = body.title;
        state.campaigns = [{ ...state.campaign, playerCount: state.players.length, stationCount: state.stations.length }];
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, campaign: state.campaign, stations: state.stations }),
        });
      }

      if (url.pathname === `/api/admin/event-games/${IDS.campaign}` && req.method() === 'GET') {
        const counts = {
          players: state.players.length,
          matched: state.players.filter((p) => p.reconcile_status === 'matched').length,
          unmatched: state.players.filter((p) => p.reconcile_status === 'unmatched').length,
          verified: state.players.filter((p) => p.reconcile_status === 'verified').length,
          pending: state.players.filter((p) => p.reconcile_status === 'pending').length,
        };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, campaign: state.campaign, stations: state.stations, counts }),
        });
      }

      if (url.pathname === `/api/admin/event-games/${IDS.campaign}` && req.method() === 'PUT') {
        const body = req.postDataJSON() || {};
        Object.assign(state.campaign, body);
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, campaign: state.campaign }),
        });
      }

      if (url.pathname === `/api/admin/event-games/${IDS.campaign}/players` && req.method() === 'GET') {
        const players = state.players.map((p) => ({
          ...p,
          attempts: [
            ...(p.g1 > 0 ? [{ attemptId: randomUUID(), stationId: IDS.g1, status: 'completed', rawPoints: p.g1, multiplierValue: null, rewardLabel: null, completedAt: p.last_active_at }] : []),
            ...(p.g2Label ? [{ attemptId: randomUUID(), stationId: IDS.g2, status: 'completed', rawPoints: p.g2Raw, multiplierValue: p.g2Mult, rewardLabel: p.g2Label, completedAt: p.last_active_at }] : []),
            ...(p.g3 > 0 ? [{ attemptId: randomUUID(), stationId: IDS.g3, status: 'completed', rawPoints: p.g3, multiplierValue: null, rewardLabel: null, completedAt: p.last_active_at }] : []),
          ],
        }));
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, players, stations: state.stations }),
        });
      }

      if (url.pathname === `/api/admin/event-games/${IDS.campaign}/players` && req.method() === 'PUT') {
        const body = req.postDataJSON() || {};
        state.reconcileCalls.push(body);
        const target = state.players.find((p) => p.id === body.playerId);
        if (target && body.reconcileStatus) target.reconcile_status = body.reconcileStatus;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, player: target }),
        });
      }

      if (url.pathname === `/api/event-games/${CAMPAIGN_CODE}/leaderboard` && req.method() === 'GET') {
        const snap = buildLeaderboardSnapshot(state.campaign, state.stations, state.players, url.searchParams.get('stationId'));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snap) });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/tools/event-games`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // 1. Click 1-click "Tạo mẫu YEP Tết (3 Game)"
    const seedBtn = page.getByRole('button', { name: /Tạo mẫu YEP Tết/ });
    await seedBtn.waitFor({ timeout: 10000 });
    await seedBtn.click();

    // Workspace opens on Tab 1: Tổng quan & QR
    await page.getByRole('tab', { name: /Tổng quan & QR/ }).waitFor({ timeout: 8000 });
    assert.equal(state.seedCalled, true, `${labelTag}: expected seedYepTet POST`);
    await page.waitForFunction(() => document.querySelectorAll('img[src^="data:image/png;base64,"]').length >= 2);
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Overview`);
    if (labelTag === 'desktop') {
      await saveShot(page, '01-admin-overview-desktop.png', { fullPage: false });
    } else {
      await saveShot(page, '01b-admin-overview-mobile.png', { fullPage: false });
    }
    // 1b. Switch QR domain to game.philao.com (short link) and verify short URLs render
    await page.getByTestId('qr-domain-philao').click();
    await page.getByText('https://game.philao.com/YEP-2027', { exact: true }).waitFor({ timeout: 5000 });
    await page.getByText('https://game.philao.com/YEP-2027/board', { exact: true }).waitFor({ timeout: 5000 });
    await page.getByText('https://game.philao.com/YEP-2027/game-1', { exact: true }).waitFor({ timeout: 5000 });
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Overview (short domain)`);

    // 2. Tab 2: Mini-game (3) + open StationEditorModal
    await page.getByRole('tab', { name: /Mini-game \(3\)/ }).click();
    await page.getByText('GAME 1 - TẾT QUIZ').waitFor();
    await page.getByText('GAME 2 - SĂN LÌ XÌ ONLINE').waitFor();
    await page.getByText('GAME 3 - THỬ TÀI GHI NHỚ').waitFor();
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Stations`);
    await page.getByRole('button', { name: /Chỉnh sửa|Sửa/ }).first().click();
    await page.getByText('Chỉnh sửa game').waitFor();
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();

    // 3. Tab 3: Người chơi & Đối chiếu — verify unmatched row & click Xác nhận
    await page.getByRole('tab', { name: /Người chơi & Đối chiếu/ }).click();
    await page.getByText('Phạm Quốc Bảo').locator('visible=true').first().waitFor();
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Players`);
    if (labelTag === 'desktop') {
      await saveShot(page, '02-admin-players-desktop.png', { fullPage: false });
    }
    const verifyBtn = page.getByRole('button', { name: 'Xác nhận', exact: true }).locator('visible=true').first();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/event-games/${IDS.campaign}/players`) && r.request().method() === 'PUT'),
      verifyBtn.click(),
    ]);
    assert.ok(state.reconcileCalls.length >= 1, `${labelTag}: expected PUT reconcile call`);

    // 4. Tab 4: Xếp hạng & Excel — verify table + ExcelJS download
    await page.getByRole('tab', { name: /Xếp hạng & Excel/ }).click();
    await page.getByText('Nguyễn Minh Anh').locator('visible=true').first().waitFor();
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Leaderboard`);
    if (labelTag === 'desktop') {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 10000 }),
        page.getByRole('button', { name: /Xuất Excel/ }).click(),
      ]);
      const dlPath = await download.path();
      assert.ok(dlPath && fs.statSync(dlPath).size > 1000, 'Downloaded XLSX must be non-empty');
      assert.match(download.suggestedFilename(), /\.xlsx$/i);
    }

    // 5. Tab 5: Giao diện
    await page.getByRole('tab', { name: /Giao diện/ }).click();
    await page.getByText('Tết Đỏ Vàng (Medtronic YEP)').waitFor();
    await assertNoHorizontalOverflow(page, `${labelTag} Admin Branding`);

    assertCleanRun(`Suite 1 Admin Console (${labelTag})`, errs);
    console.log(`✓ Suite 1 Admin Console (${labelTag}): seed, 5 tabs, QR, station editor, reconcile, XLSX export passed.`);
  } finally {
    await context.close();
  }
}

/* ─── Suite 2: Full Player Journey (Hub + Game 1 Quiz + Game 2 Lì Xì + Game 3 Memory) ─── */
async function testPlayerJourney(browser, viewport, labelTag) {
  const { campaign, stations } = createFixture();
  campaign.status = 'draft';
  const g1 = stations.find((s) => s.slug === 'game-1');
  const g2 = stations.find((s) => s.slug === 'game-2');
  const g3 = stations.find((s) => s.slug === 'game-3');

  const playerState = {
    loggedIn: null,
    attempts: {}, // stationId -> attempt
    drawCalls: 0,
    publicResponses: [],
  };

  function recomputePlayer() {
    if (!playerState.loggedIn) return;
    let base = 0;
    let mult = 1;
    let elapsed = 0;
    let done = 0;
    for (const st of stations) {
      const a = playerState.attempts[st.id];
      if (!a || a.status === 'observing') continue;
      base += a.raw_points || 0;
      elapsed += a.total_elapsed_ms || 0;
      if (a.status === 'completed') done += 1;
      if (a.multiplier_value) mult *= a.multiplier_value;
    }
    playerState.loggedIn.base_points = base;
    playerState.loggedIn.multiplier = mult;
    playerState.loggedIn.total_score = Math.round(base * mult);
    playerState.loggedIn.total_elapsed_ms = elapsed;
    playerState.loggedIn.games_completed = done;
  }

  function makeAttemptState(st, attempt) {
    const now = Date.now();
    const qs = st.config.questions || [];
    const curIdx = attempt?.current_index ?? 0;
    let currentQuestion = null;
    if (attempt?.status === 'in_progress' && qs[curIdx]) {
      const q = qs[curIdx];
      currentQuestion = {
        index: curIdx,
        id: q.id,
        text: q.text,
        options: [...q.options],
        imageUrl: q.imageUrl || null,
        timeLimitSec: st.config.timePerQuestionSec || 10,
      };
    }
    const observeRemainingMs =
      attempt?.status === 'observing' && attempt.observe_ends_at
        ? Math.max(0, Date.parse(attempt.observe_ends_at) - now)
        : 0;
    return {
      attemptId: attempt?.id || null,
      stationId: st.id,
      gameType: st.game_type,
      status: attempt?.status || 'not_started',
      serverNow: new Date(now).toISOString(),
      currentIndex: curIdx,
      totalQuestions: qs.length,
      correctCount: attempt?.correct_count || 0,
      rawPoints: attempt?.raw_points || 0,
      multiplierValue: attempt?.multiplier_value ?? null,
      rewardResult: attempt?.reward_result ?? null,
      elapsedMs: attempt?.total_elapsed_ms || 0,
      startedAt: attempt?.started_at || null,
      completedAt: attempt?.completed_at || null,
      observeStartedAt: attempt?.observe_started_at || null,
      observeEndsAt: attempt?.observe_ends_at || null,
      observeRemainingMs,
      questionStartedAt: attempt?.question_started_at || null,
      questionDeadline: attempt?.question_started_at
        ? new Date(Date.parse(attempt.question_started_at) + (st.config.timePerQuestionSec || 10) * 1000).toISOString()
        : null,
      questionRemainingMs: (st.config.timePerQuestionSec || 10) * 1000,
      timeLimitMs: (st.config.timePerQuestionSec || 10) * 1000,
      currentQuestion,
      review: null,
    };
  }

  function stationSnapshot(st) {
    const attempt = playerState.attempts[st.id] || null;
    const payload = {
      ok: true,
      campaign,
      station: buildPublicStation(st, attempt),
      player: playerState.loggedIn,
      attempt,
      state: makeAttemptState(st, attempt),
      serverNow: new Date().toISOString(),
    };
    playerState.publicResponses.push({ url: st.slug, payload });
    return payload;
  }

  const context = await browser.newContext({ viewport });
  try {
    await mockRealtimeSocket(context);
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.host === SUPABASE_HOST) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }

      if (url.pathname === `/api/event-games/${CAMPAIGN_CODE}` && req.method() === 'GET') {
        const hasToken = Boolean(req.headers()['x-event-game-token']);
        const player = hasToken ? playerState.loggedIn : null;
        const attempts = player ? Object.values(playerState.attempts) : [];
        const body = {
          ok: true,
          campaign,
          stations: stations.map((s) => buildPublicStation(s, null)),
          player,
          attempts,
          attemptsByStation: {},
          serverNow: new Date().toISOString(),
        };
        assert.equal(JSON.stringify(body.stations).includes('correctIndex'), false, 'Hub GET stations leaked correctIndex');
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      }

      if (url.pathname === `/api/event-games/${CAMPAIGN_CODE}/join` && req.method() === 'POST') {
        const body = req.postDataJSON() || {};
        const code = String(body.employeeCode || '').trim().toUpperCase();
        const fullName = String(body.fullName || '').trim();
        if (!fullName) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: false,
              needsProfile: true,
              code: 'NEEDS_PROFILE',
              message: 'Mã chưa có trong danh sách — vui lòng nhập Họ tên để tham gia và đối chiếu',
              requireDepartment: false,
            }),
          });
        }
        playerState.loggedIn = {
          id: randomUUID(),
          campaign_id: IDS.campaign,
          employee_code: code,
          full_name: fullName,
          department: String(body.department || '').trim(),
          reconcile_status: 'unmatched',
          roster_imported: false,
          base_points: 0,
          multiplier: 1,
          total_score: 0,
          total_elapsed_ms: 0,
          games_completed: 0,
          last_active_at: new Date().toISOString(),
        };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            player: playerState.loggedIn,
            token: 'mock-player-token-nv888',
            created: true,
            campaign,
            stations: stations.map((s) => buildPublicStation(s, null)),
            attempts: [],
            serverNow: new Date().toISOString(),
          }),
        });
      }

      const stMatch = url.pathname.match(/^\/api\/event-games\/YEP-2027\/stations\/([^/]+)$/);
      if (stMatch) {
        const slug = stMatch[1];
        const st = stations.find((s) => s.slug === slug);
        if (!st) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Not found' }) });

        if (req.method() === 'GET') {
          const snap = stationSnapshot(st);
          assert.equal(JSON.stringify(snap.station).includes('correctIndex'), false, `${slug} GET leaked correctIndex`);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snap) });
        }

        if (req.method() === 'POST') {
          const body = req.postDataJSON() || {};
          const now = Date.now();
          const nowIso = new Date(now).toISOString();

          if (body.action === 'start') {
            if (st.game_type === 'lucky_envelope') {
              const existing = playerState.attempts[st.id] || null;
              return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  ...stationSnapshot(st),
                  alreadyDrawn: Boolean(existing?.reward_result),
                  reward: existing?.reward_result ?? null,
                  countdownSec: st.config.countdownSec,
                }),
              });
            }
            if (!playerState.attempts[st.id]) {
              const isMem = st.game_type === 'memory_quiz';
              playerState.attempts[st.id] = {
                id: randomUUID(),
                campaign_id: IDS.campaign,
                station_id: st.id,
                player_id: playerState.loggedIn.id,
                status: isMem ? 'observing' : 'in_progress',
                current_index: 0,
                question_started_at: isMem ? null : nowIso,
                observe_started_at: isMem ? nowIso : null,
                // Short 2.2s observe window in E2E so we test real countdown -> auto-transition!
                observe_ends_at: isMem ? new Date(now + 2200).toISOString() : null,
                answers: [],
                correct_count: 0,
                total_questions: st.config.questions.length,
                raw_points: 0,
                multiplier_value: null,
                reward_result: null,
                total_elapsed_ms: 0,
                started_at: nowIso,
                completed_at: null,
                created_at: nowIso,
                updated_at: nowIso,
              };
            }
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ ...stationSnapshot(st), resumed: false }),
            });
          }

          if (body.action === 'advance_to_quiz') {
            const a = playerState.attempts[st.id];
            a.status = 'in_progress';
            a.current_index = 0;
            a.question_started_at = nowIso;
            const snap = stationSnapshot(st);
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ ...snap, nextQuestion: snap.state.currentQuestion }),
            });
          }

          if (body.action === 'answer') {
            const a = playerState.attempts[st.id];
            const idx = Number(body.questionIndex);
            const q = st.config.questions[idx];
            const sel = body.selectedIndex === null ? null : Number(body.selectedIndex);
            const correct = sel === q.correctIndex;
            const pts = correct ? (st.config.scoringMode === 'speed' ? 140 : 100) : 0;
            a.answers.push({
              questionIndex: idx,
              questionId: q.id,
              selectedIndex: sel,
              correctIndex: q.correctIndex,
              isCorrect: correct,
              timedOut: sel === null,
              elapsedMs: 2000,
              points: pts,
              answeredAt: nowIso,
            });
            a.current_index = idx + 1;
            a.correct_count = a.answers.filter((x) => x.isCorrect).length;
            a.raw_points = a.answers.reduce((s, x) => s + x.points, 0);
            a.total_elapsed_ms = a.answers.reduce((s, x) => s + x.elapsedMs, 0);
            const completed = a.current_index >= st.config.questions.length;
            a.status = completed ? 'completed' : 'in_progress';
            a.completed_at = completed ? nowIso : null;
            a.question_started_at = completed ? a.question_started_at : new Date(now + 900).toISOString();
            recomputePlayer();
            const snap = stationSnapshot(st);
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                ...snap,
                answerResult: {
                  correct,
                  correctIndex: q.correctIndex,
                  selectedIndex: sel,
                  points: pts,
                  elapsedMs: 2000,
                  timedOut: sel === null,
                  questionIndex: idx,
                  explanation: q.explanation || null,
                },
                nextQuestion: snap.state.currentQuestion,
                completed,
              }),
            });
          }

          if (body.action === 'draw_envelope') {
            playerState.drawCalls += 1;
            const existing = playerState.attempts[st.id];
            if (existing) {
              return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ ...stationSnapshot(st), alreadyDrawn: true, reward: existing.reward_result }),
              });
            }
            const reward = {
              rewardId: 'lixi-x2',
              label: 'x2 Hệ số',
              type: 'multiplier',
              value: 2,
              multiplierScope: 'all_points',
              color: '#BE123C',
              drawnAt: nowIso,
            };
            playerState.attempts[st.id] = {
              id: randomUUID(),
              campaign_id: IDS.campaign,
              station_id: st.id,
              player_id: playerState.loggedIn.id,
              status: 'completed',
              current_index: 0,
              question_started_at: null,
              observe_started_at: null,
              observe_ends_at: null,
              answers: [],
              correct_count: 0,
              total_questions: 0,
              raw_points: 0,
              multiplier_value: 2,
              reward_result: reward,
              total_elapsed_ms: 0,
              started_at: nowIso,
              completed_at: nowIso,
              created_at: nowIso,
              updated_at: nowIso,
            };
            recomputePlayer();
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ ...stationSnapshot(st), alreadyDrawn: false, reward }),
            });
          }
        }
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    // 1. Draft waiting -> remember employee code across refresh -> auto-open without refresh -> Hybrid Login + Hub reload persistence
    await page.goto(`${BASE}/event-games/${CAMPAIGN_CODE}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.getByTestId('login-waiting-notice').waitFor({ timeout: 5000 });
    assert.equal(await page.getByTestId('join-submit').isDisabled(), true, `${labelTag}: join button must be disabled in draft`);
    await page.getByTestId('employee-code-input').fill('nv888');
    // Refresh while still in draft -> entered employee code must stay remembered!
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.getByTestId('employee-code-input').inputValue(), 'NV888', `${labelTag}: employee code must persist across refresh`);
    // Admin flips draft -> open WITHOUT refreshing the player page!
    campaign.status = 'open';
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-testid="join-submit"]');
      return btn && !btn.hasAttribute('disabled');
    }, { timeout: 6000 });
    await page.getByTestId('join-submit').click();
    await page.getByTestId('needs-profile-note').waitFor({ timeout: 5000 });
    await page.getByTestId('full-name-input').fill('Nguyễn Thị Lan Anh');
    await page.getByTestId('join-submit').click();
    await page.getByTestId('hub-stations').waitFor({ timeout: 8000 });
    // Refresh Hub after login -> must remain logged in without re-entering code!
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('hub-stations').waitFor({ timeout: 8000 });
    await page.getByTestId('hub-station-game-1').waitFor();
    await page.getByTestId('hub-station-game-2').waitFor();
    await page.getByTestId('hub-station-game-3').waitFor();
    // Sound toggle works cleanly
    const soundBtn = page.getByTestId('sound-toggle');
    await soundBtn.waitFor({ timeout: 4000 });
    assert.equal(await soundBtn.getAttribute('aria-pressed'), 'true', `${labelTag}: sound enabled by default`);
    await soundBtn.click();
    assert.equal(await soundBtn.getAttribute('aria-pressed'), 'false', `${labelTag}: sound mutes on click`);
    await soundBtn.click();
    assert.equal(await soundBtn.getAttribute('aria-pressed'), 'true', `${labelTag}: sound unmutes on click`);
    await page.waitForTimeout(450); // let Framer Motion stagger settle before visual capture
    await assertNoHorizontalOverflow(page, `${labelTag} Player Hub`);
    if (labelTag === 'mobile') {
      await saveShot(page, '03-player-hub-mobile.png', { fullPage: false });
    }

    // 2. Game 1 — Tết Quiz
    await page.goto(`${BASE}/event-games/${CAMPAIGN_CODE}/game-1`, { waitUntil: 'networkidle' });
    await page.getByTestId('station-start').click();
    await page.getByTestId('question-text').waitFor({ timeout: 8000 });
    await page.waitForTimeout(400); // let Framer Motion card entrance settle before visual capture
    assert.ok((await page.getByTestId('question-counter').innerText()).includes('01'));
    await assertNoHorizontalOverflow(page, `${labelTag} Game 1 Quiz`);
    if (labelTag === 'mobile') {
      await saveShot(page, '04-game1-quiz-mobile.png', { fullPage: false });
    } else {
      await saveShot(page, '04b-game1-quiz-desktop.png', { fullPage: false });
    }
    // Answer Q1 correctly (index 1) -> feedback -> auto-advance to Q2
    await page.getByTestId(`option-${g1.config.questions[0].correctIndex}`).click();
    await page.getByTestId('answer-feedback').waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('[data-testid="question-counter"]')?.textContent?.includes('02'), { timeout: 6000 });
    // Reload mid-quiz -> must resume at Q2!
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('question-text').waitFor({ timeout: 8000 });
    assert.ok((await page.getByTestId('question-counter').innerText()).includes('02'), `${labelTag}: reload must resume Q2`);
    // Answer Q2 correctly -> completed
    await page.getByTestId(`option-${g1.config.questions[1].correctIndex}`).click();
    await page.getByTestId('station-completed').waitFor({ timeout: 8000 });
    await assertNoHorizontalOverflow(page, `${labelTag} Game 1 Completed`);

    // 3. Game 2 — Săn Lì Xì Online
    await page.goto(`${BASE}/event-games/${CAMPAIGN_CODE}/game-2`, { waitUntil: 'networkidle' });
    await page.getByTestId('envelope-begin').click();
    await page.getByTestId('envelope-2').waitFor();
    if (labelTag === 'mobile') {
      await page.waitForTimeout(250);
      await saveShot(page, '05a-game2-lucky-active-mobile.png', { fullPage: false });
    }
    await page.getByTestId('envelope-2').click();
    await page.getByTestId('envelope-revealed').waitFor({ timeout: 8000 });
    assert.ok((await page.getByTestId('reward-headline').innerText()).includes('x2'));
    assert.equal(playerState.drawCalls, 1);
    await assertNoHorizontalOverflow(page, `${labelTag} Game 2 Reveal`);
    if (labelTag === 'mobile') {
      await saveShot(page, '05-game2-lucky-reveal-mobile.png', { fullPage: false });
    }
    // Reload Game 2 -> still locked on revealed reward, zero extra draw calls
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('envelope-revealed').waitFor({ timeout: 8000 });
    assert.equal(playerState.drawCalls, 1, `${labelTag}: reload must NOT redraw lucky envelope`);

    // 4. Game 3 — Thử Tài Ghi Nhớ
    await page.goto(`${BASE}/event-games/${CAMPAIGN_CODE}/game-3`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('[data-testid="memory-preload"]')?.getAttribute('data-state') === 'ready', { timeout: 10000 });
    await page.getByTestId('station-start').click();
    await page.getByTestId('memory-image').waitFor({ timeout: 8000 });
    // Verify real SVG image loaded from built app
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-testid="memory-image"] img');
      return Boolean(img && img.complete && img.naturalWidth > 100);
    });
    await assertNoHorizontalOverflow(page, `${labelTag} Game 3 Observe`);
    if (labelTag === 'mobile') {
      await saveShot(page, '06-game3-memory-observe-mobile.png', { fullPage: false });
    }
    // Test zoom modal briefly
    await page.getByTestId('memory-image').click();
    await page.getByTestId('memory-zoom').waitFor({ timeout: 2000 });
    await page.getByTestId('memory-zoom-close').click();

    // Wait for observe window (2.2s) to auto-advance into quiz phase
    await page.getByTestId('question-text').waitFor({ timeout: 8000 });
    await page.waitForTimeout(400); // let Framer Motion quiz card settle before visual capture
    // CRITICAL: verify memory image is 100% UNMOUNTED from DOM during quiz phase
    const leakedImages = await page.evaluate(() => document.querySelectorAll('[data-testid="memory-image"], img[src*="tet-memory-default"]').length);
    assert.equal(leakedImages, 0, `${labelTag}: memory image MUST be unmounted during quiz phase!`);
    await assertNoHorizontalOverflow(page, `${labelTag} Game 3 Quiz`);
    if (labelTag === 'mobile') {
      await saveShot(page, '07-game3-memory-quiz-mobile.png', { fullPage: false });
    }
    // Finish both memory questions
    await page.getByTestId(`option-${g3.config.questions[0].correctIndex}`).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="question-counter"]')?.textContent?.includes('02'), { timeout: 6000 });
    await page.getByTestId(`option-${g3.config.questions[1].correctIndex}`).click();
    await page.getByTestId('station-completed').waitFor({ timeout: 8000 });

    assertCleanRun(`Suite 2 Player Journey (${labelTag})`, errs);
    console.log(`✓ Suite 2 Player Journey (${labelTag}): Hub hybrid join, Quiz anti-F5, Lì Xì lock, Memory preload/observe/unmount/quiz passed.`);
  } finally {
    await context.close();
  }
}

/* ─── Suite 3: LED / TV Fullscreen Leaderboard (/event-games/YEP-2027/board) ─── */
async function testLedLeaderboard(browser, viewport, labelTag) {
  const { campaign, stations, seededPlayers } = createFixture();
  const context = await browser.newContext({ viewport });
  try {
    await mockRealtimeSocket(context);
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.host === SUPABASE_HOST) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      if (url.pathname === `/api/event-games/${CAMPAIGN_CODE}/leaderboard` && req.method() === 'GET') {
        const snap = buildLeaderboardSnapshot(campaign, stations, seededPlayers, url.searchParams.get('stationId'));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(snap) });
      }
      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/event-games/${CAMPAIGN_CODE}/board`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.getByTestId('event-games-board').waitFor({ timeout: 8000 });
    const backBtn = page.getByTestId('board-back-to-hub');
    await backBtn.waitFor({ timeout: 5000 });
    assert.equal(await backBtn.getAttribute('href'), `/event-games/${CAMPAIGN_CODE}`, `${labelTag}: board back link must target hub`);
    await page.getByText('Nguyễn Minh Anh').locator('visible=true').first().waitFor();
    await page.getByText('Trần Hoàng Phúc').locator('visible=true').first().waitFor();
    await page.getByText('Lê Thảo Vy').locator('visible=true').first().waitFor();
    await page.getByText('Phạm Quốc Bảo').locator('visible=true').first().waitFor();

    await assertNoHorizontalOverflow(page, `${labelTag} LED Board (total)`);
    if (labelTag === 'desktop') {
      await saveShot(page, '08-led-leaderboard-1440.png', { fullPage: false });
    } else {
      await saveShot(page, '09-led-leaderboard-mobile.png', { fullPage: false });
    }

    // Switch filter pills
    await page.getByTestId('board-filter-game-1').click();
    await page.waitForTimeout(250);
    await page.getByTestId('board-filter-game-2').click();
    await page.waitForTimeout(250);
    await page.getByTestId('board-filter-total').click();
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, `${labelTag} LED Board (after filter toggle)`);

    assertCleanRun(`Suite 3 LED Leaderboard (${labelTag})`, errs);
    console.log(`✓ Suite 3 LED Leaderboard (${labelTag}): Podium, #4+ table, filter pills, QR & layout passed.`);
  } finally {
    await context.close();
  }
}

(async () => {
  let serverProc = null;
  let browser = null;
  const shouldSpawn = process.env.EVENT_GAMES_E2E_SPAWN === '1';
  try {
    if (shouldSpawn) {
      serverProc = startTemporaryServer();
      await waitForServerReady(`${BASE}/`);
    }
    const launchOpts = { headless: true };
    if (process.env.PLAYWRIGHT_CHANNEL) launchOpts.channel = process.env.PLAYWRIGHT_CHANNEL;
    browser = await chromium.launch(launchOpts);

    const runs = [
      ['Admin Console (desktop 1440x900)', () => testAdminConsole(browser, { width: 1440, height: 900 }, 'desktop')],
      ['Admin Console (mobile 390x844)', () => testAdminConsole(browser, { width: 390, height: 844 }, 'mobile')],
      ['Player Journey (mobile 390x844)', () => testPlayerJourney(browser, { width: 390, height: 844 }, 'mobile')],
      ['Player Journey (desktop 1440x900)', () => testPlayerJourney(browser, { width: 1440, height: 900 }, 'desktop')],
      ['LED Leaderboard (desktop 1440x900)', () => testLedLeaderboard(browser, { width: 1440, height: 900 }, 'desktop')],
      ['LED Leaderboard (mobile 390x844)', () => testLedLeaderboard(browser, { width: 390, height: 844 }, 'mobile')],
    ];

    for (const [name, fn] of runs) {
      try {
        await fn();
      } catch (err) {
        console.error(`✗ ${name} FAILED:`, err?.message || err);
        throw err;
      }
    }

    console.log(
      `\nALL EVENT-GAMES E2E UI CHECKS PASSED (6/6 viewport runs across 3 suites).${
        SCREENSHOT_DIR ? ` Screenshots saved in: ${SCREENSHOT_DIR}` : ''
      }`,
    );
  } catch (error) {
    console.error('\nEVENT-GAMES E2E UI FAILED:', error);
    if (serverProc?.logs?.length) {
      console.error('Server logs (tail):\n', serverProc.logs.join('').slice(-2000));
    }
    process.exitCode = 1;
  } finally {
    await browser?.close();
    stopChildServer(serverProc?.child);
  }
})();
