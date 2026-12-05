// HSCC Per-Event Portal Dashboard, Simple Element Editor, Program Admin,
// Public HSCC Micro-Site & Custom-Domain Proxy E2E UI Suite.
//
// Usage:
//   Option A (against an already-running production server on port 3111):
//     CHECKIN_TEST_DEPS=<dir with playwright or playwright-core> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-hscc-portal-ui.cjs
//
//   Option B (self-hosted with mocked server-side Supabase PostgREST for /e/[slug] & custom-domain proxy):
//     HSCC_PORTAL_E2E_SPAWN=1 CHECKIN_TEST_DEPS=<dir> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-hscc-portal-ui.cjs
//
//   Or launch `next start -p 3111` externally with:
//     HSCC_PORTAL_MOCK_SERVER_HOOK=1 NODE_OPTIONS="--require ./scripts/test-hscc-portal-ui.cjs" npx next start -p 3111
//
// All Supabase auth/REST, admin HSCC portal APIs, PayOS and external requests are mocked.
// Zero real database writes or emails occur.

const IDS = {
  event1: '11111111-1111-4111-8111-111111111111',
  event2: '22222222-2222-4222-8222-222222222222',
  eventCreated: '11111111-1111-4111-8111-111111111199',
  survey1: '33333333-3333-4333-8333-333333333333',
  survey2: '33333333-3333-4333-8333-333333333344',
  qName: '44444444-4444-4444-8444-444444444401',
  qEmail: '44444444-4444-4444-8444-444444444402',
  qPhone: '44444444-4444-4444-8444-444444444403',
  qTier: '44444444-4444-4444-8444-444444444404',
  reg1: '55555555-5555-4555-8555-555555555501',
  reg2: '55555555-5555-4555-8555-555555555502',
  reg3: '55555555-5555-4555-8555-555555555503',
  sp1: '66666666-6666-4666-8666-666666666601',
  sp2: '66666666-6666-4666-8666-666666666602',
  sp3: '66666666-6666-4666-8666-666666666603',
  sp4: '66666666-6666-4666-8666-666666666604',
  sp5: '66666666-6666-4666-8666-666666666605',
  sp6: '66666666-6666-4666-8666-666666666606',
  grpPreconf: '77777777-7777-4777-8777-777777777701',
  grpPlenary: '77777777-7777-4777-8777-777777777702',
  grpTrack1a: '77777777-7777-4777-8777-777777777703',
  grpEposter: '77777777-7777-4777-8777-777777777704',
};

const EVENT_SLUG = 'hoi-nghi-hoi-suc-cap-cuu-2026';
const MAPPED_CUSTOM_HOST = 'hoithao.localhost';
const UNMAPPED_CUSTOM_HOST = 'unmapped.localhost';
const OVERVIEW_HALL_NAME = 'Chương trình tổng thể';

function buildHsccBotanicalConfig() {
  return {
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
      orgNameLine1: 'Liên Chi Hội Hồi sức Cấp cứu Quốc gia',
      orgNameLine2: 'Hội nghị Khoa học & Đào tạo CME 2026',
      leftLogoUrl: '',
      rightLogoUrl: '',
      programLabel: 'Chương trình',
      proceedingsLabel: 'Kỷ yếu',
      proceedingsUrl: 'https://example.test/ky-yeu-2026.pdf',
      registerLabel: 'Đăng ký',
    },
    hero: {
      imageUrl: '/hscc/images/invite-bg.jpg',
      eyebrow: 'HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN LẦN THỨ XII · CẤP CHỨNG CHỈ CME',
      titleLine1: 'HỘI NGHỊ KHOA HỌC HỒI SỨC CẤP CỨU 2026',
      titleLine2: 'CẬP NHẬT PHÁC ĐỒ LÂM SÀNG & CHỐNG ĐỘC TOÀN QUỐC',
      description:
        'Quy tụ các giáo sư, bác sĩ và điều dưỡng chuyên ngành hồi sức tích cực cập nhật tiến bộ lâm sàng, trao đổi ca bệnh khó và cấp 04 tiết đào tạo liên tục (CME).',
      dateLabel: '18 - 19/12/2026',
      startDate: '2026-12-18',
      endDate: '2026-12-19',
      venueName: 'Trung tâm Hội nghị Quốc tế',
      venueCity: 'TP. Hồ Chí Minh',
      venueAddress: '11 Lê Hồng Phong, Quận 1, TP. Hồ Chí Minh',
      showCountdown: true,
      countdownTargetIso: '2026-12-18T08:00:00+07:00',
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
      sectionSubtitle:
        'Điền thông tin đại biểu trực tuyến để giữ chỗ, thanh toán VietQR PayOS và nhận mã QR check-in tự động qua email.',
      ctaLabel: 'Đăng ký tham dự ngay',
      showInlineForm: false,
      hotline: '0901 234 567',
      email: 'banthuky@hoithao.vn',
    },
    sponsors: {
      heading: 'Đơn vị đồng hành & Tài trợ',
      bannerImageUrl: '/hscc/images/sponsors.png',
      items: [
        {
          id: 'sp_item_1',
          name: 'MedCare BioPharma',
          tier: 'Tài trợ Kim cương',
          logoUrl: '',
          websiteUrl: '',
        },
        {
          id: 'sp_item_2',
          name: 'VitaPulse Medical',
          tier: 'Tài trợ Vàng',
          logoUrl: '',
          websiteUrl: '',
        },
      ],
    },
    footer: {
      orgTitle: 'Hội nghị Khoa học Hồi sức Cấp cứu 2026',
      metaLine: '18 - 19/12/2026 · Trung tâm Hội nghị Quốc tế - TP. Hồ Chí Minh',
      contactLine: 'Liên hệ Ban Thư ký: banthuky@hoithao.vn · Hotline: 0901 234 567',
      copyright: '© 2026 Liên Chi Hội Hồi sức Cấp cứu Quốc gia',
    },
    seo: {
      shareTitle: 'Hội nghị Khoa học Hồi sức Cấp cứu 2026 — Chương trình & Đăng ký CME',
      shareDescription:
        'Xem chương trình tổng thể, tra cứu báo cáo viên và đăng ký tham dự trực tuyến kèm PayOS VietQR.',
      shareImageUrl: '/hscc/images/conference-hero.jpg',
      faviconUrl: '',
    },
    stats: {
      totalPosters: 12,
    },
  };
}

function buildProgramFixtureDbRows() {
  const speakersDb = [
    {
      id: IDS.sp1,
      event_id: IDS.event1,
      slug: 'pgs-ts-bs-nguyen-minh-tuan',
      name: 'PGS.TS.BS. Nguyễn Minh Tuấn',
      title: 'Chủ tịch Hội đồng Khoa học',
      hospital: 'Bệnh viện Đa khoa Trung ương',
      avatar_url: '',
      bio: 'Hơn 25 năm nghiên cứu và giảng dạy chuyên ngành hồi sức, cấp cứu và quản lý chất lượng lâm sàng.',
      show_on_landing: true,
      sort_order: 1,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: IDS.sp2,
      event_id: IDS.event1,
      slug: 'ts-bs-tran-thi-lan-anh',
      name: 'TS.BS. Trần Thị Lan Anh',
      title: 'Trưởng khoa Hồi sức Tích cực',
      hospital: 'Bệnh viện Đại học Y Dược',
      avatar_url: '',
      bio: 'Chuyên gia về kiểm soát nhiễm khuẩn bệnh viện, kháng sinh dự phòng và thở máy bảo vệ phổi.',
      show_on_landing: true,
      sort_order: 2,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: IDS.sp3,
      event_id: IDS.event1,
      slug: 'bs-ckii-le-quoc-huy',
      name: 'BS.CKII. Lê Quốc Huy',
      title: 'Phó Giám đốc Chuyên môn',
      hospital: 'Bệnh viện Nhân dân Thành phố',
      avatar_url: '',
      bio: 'Báo cáo viên chính về siêu âm tại giường (POCUS) và tối ưu hóa huyết động ở bệnh nhân nặng.',
      show_on_landing: true,
      sort_order: 3,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: IDS.sp4,
      event_id: IDS.event1,
      slug: 'ths-bs-pham-hoang-nam',
      name: 'ThS.BS. Phạm Hoàng Nam',
      title: 'Phó Trưởng khoa Cấp cứu',
      hospital: 'Trung tâm Y khoa Chuyên sâu',
      avatar_url: '',
      bio: 'Nghiên cứu sâu về quy trình cấp cứu đột quỵ, chấn thương nặng và hồi sinh tim phổi nâng cao.',
      show_on_landing: true,
      sort_order: 4,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: IDS.sp5,
      event_id: IDS.event1,
      slug: 'ts-bs-vo-thanh-thao',
      name: 'TS.BS. Võ Thanh Thảo',
      title: 'Giảng viên Cao cấp Bộ môn Nội',
      hospital: 'Trường Đại học Y khoa',
      avatar_url: '',
      bio: 'Điều phối nhiều chương trình đào tạo liên tục CME và hướng dẫn thực hành lâm sàng đa trung tâm.',
      show_on_landing: true,
      sort_order: 5,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: IDS.sp6,
      event_id: IDS.event1,
      slug: 'ths-dd-hoang-thu-ha',
      name: 'ThS.ĐD. Hoàng Thu Hà',
      title: 'Điều dưỡng Trưởng khối Lâm sàng',
      hospital: 'Bệnh viện Đa khoa Khu vực',
      avatar_url: '',
      bio: 'Chuyên gia về an toàn người bệnh, chăm sóc tích cực toàn diện và phòng ngừa biến chứng nằm viện.',
      show_on_landing: true,
      sort_order: 6,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    },
  ];

  const groupsDb = [
    {
      id: IDS.grpPreconf,
      event_id: IDS.event1,
      name: 'Tiền hội nghị: Thực hành lâm sàng nâng cao',
      session_date: '2026-12-18',
      hall_name: 'Tiền hội nghị',
      time: '13:30 - 17:00',
      chair_ids: [IDS.sp3, IDS.sp4],
      sort_order: 1,
    },
    {
      id: IDS.grpPlenary,
      event_id: IDS.event1,
      name: 'Phiên toàn thể: Cập nhật phác đồ 2026',
      session_date: '2026-12-19',
      hall_name: 'Phiên toàn thể',
      time: '08:00 - 10:15',
      chair_ids: [IDS.sp1, IDS.sp2],
      sort_order: 2,
    },
    {
      id: IDS.grpTrack1a,
      event_id: IDS.event1,
      name: 'Phiên 1A: Hồi sức tích cực & Nhiễm khuẩn nặng',
      session_date: '2026-12-19',
      hall_name: 'Hội trường 1',
      time: '10:30 - 12:00',
      chair_ids: [IDS.sp2, IDS.sp5],
      sort_order: 3,
    },
    {
      id: IDS.grpEposter,
      event_id: IDS.event1,
      name: 'Phiên E-Poster & Nghiên cứu trẻ',
      session_date: '2026-12-19',
      hall_name: 'Phiên E-Poster',
      time: '13:30 - 15:30',
      chair_ids: [IDS.sp1, IDS.sp6],
      sort_order: 4,
    },
  ];

  const sessionsDb = [
    // Overview table rows ("Chương trình tổng thể")
    {
      id: '88888888-8888-4888-8888-888888888801',
      event_id: IDS.event1,
      title: 'Đón tiếp đại biểu & Workshop Tiền hội nghị (Hội trường 1)',
      time: '13:30 - 17:00',
      session_date: '2026-12-18',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 1,
    },
    {
      id: '88888888-8888-4888-8888-888888888802',
      event_id: IDS.event1,
      title: 'Đón tiếp đại biểu & Lễ Khai mạc Hội nghị',
      time: '07:30 - 08:30',
      session_date: '2026-12-19',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 2,
    },
    {
      id: '88888888-8888-4888-8888-888888888803',
      event_id: IDS.event1,
      title: 'Phiên Toàn thể — Cập nhật khuyến cáo thực hành lâm sàng 2026',
      time: '08:30 - 10:15',
      session_date: '2026-12-19',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 3,
    },
    {
      id: '88888888-8888-4888-8888-888888888804',
      event_id: IDS.event1,
      title: 'Phiên 1A: Hồi sức & Nhiễm khuẩn (Hội trường 1)',
      time: '10:30 - 12:00',
      session_date: '2026-12-19',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 4,
    },
    {
      id: '88888888-8888-4888-8888-888888888805',
      event_id: IDS.event1,
      title: 'Phiên 1B: Cấp cứu & Điều dưỡng lâm sàng (Hội trường 2)',
      time: '10:30 - 12:00',
      session_date: '2026-12-19',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 5,
    },
    {
      id: '88888888-8888-4888-8888-888888888806',
      event_id: IDS.event1,
      title: 'Báo cáo E-Poster, Tổng kết & Bế mạc cấp chứng chỉ CME',
      time: '13:30 - 16:30',
      session_date: '2026-12-19',
      hall_name: OVERVIEW_HALL_NAME,
      speaker_id: null,
      group_id: null,
      poster_session: null,
      sort_order: 6,
    },

    // Detailed sessions inside groups
    {
      id: '88888888-8888-4888-8888-888888888807',
      event_id: IDS.event1,
      title: 'Siêu âm tại giường (POCUS) đánh giá huyết động nhanh tại khoa Cấp cứu',
      time: '13:30 - 15:00',
      session_date: '2026-12-18',
      hall_name: 'Tiền hội nghị',
      speaker_id: IDS.sp3,
      group_id: IDS.grpPreconf,
      poster_session: null,
      sort_order: 1,
    },
    {
      id: '88888888-8888-4888-8888-888888888808',
      event_id: IDS.event1,
      title: 'Thực hành ca lâm sàng: Xử trí suy hô hấp cấp & thông khí bảo vệ phổi',
      time: '15:15 - 17:00',
      session_date: '2026-12-18',
      hall_name: 'Tiền hội nghị',
      speaker_id: IDS.sp4,
      group_id: IDS.grpPreconf,
      poster_session: null,
      sort_order: 2,
    },
    {
      id: '88888888-8888-4888-8888-888888888809',
      event_id: IDS.event1,
      title: 'Phát biểu khai mạc & Định hướng phát triển chuyên ngành giai đoạn 2026–2030',
      time: '08:00 - 08:40',
      session_date: '2026-12-19',
      hall_name: 'Phiên toàn thể',
      speaker_id: IDS.sp1,
      group_id: IDS.grpPlenary,
      poster_session: null,
      sort_order: 1,
    },
    {
      id: '88888888-8888-4888-8888-888888888810',
      event_id: IDS.event1,
      title: 'Chiến lược tối ưu hóa kháng sinh theo PK/PD ở bệnh nhân sốc nhiễm khuẩn',
      time: '08:40 - 09:25',
      session_date: '2026-12-19',
      hall_name: 'Phiên toàn thể',
      speaker_id: IDS.sp2,
      group_id: IDS.grpPlenary,
      poster_session: null,
      sort_order: 2,
    },
    {
      id: '88888888-8888-4888-8888-888888888811',
      event_id: IDS.event1,
      title: 'Thảo luận chung & Giải lao tham quan gian hàng',
      time: '09:25 - 10:15',
      session_date: '2026-12-19',
      hall_name: 'Phiên toàn thể',
      speaker_id: null,
      group_id: IDS.grpPlenary,
      poster_session: null,
      sort_order: 3,
    },
    {
      id: '88888888-8888-4888-8888-888888888812',
      event_id: IDS.event1,
      title: 'Tiếp cận cá thể hóa trong điều trị suy đa tạng tại đơn vị ICU',
      time: '10:30 - 11:10',
      session_date: '2026-12-19',
      hall_name: 'Hội trường 1',
      speaker_id: IDS.sp5,
      group_id: IDS.grpTrack1a,
      poster_session: null,
      sort_order: 1,
    },
    {
      id: '88888888-8888-4888-8888-888888888813',
      event_id: IDS.event1,
      title: 'Quy trình phối hợp bác sĩ — điều dưỡng nhằm giảm viêm phổi thở máy',
      time: '11:10 - 11:50',
      session_date: '2026-12-19',
      hall_name: 'Hội trường 1',
      speaker_id: IDS.sp6,
      group_id: IDS.grpTrack1a,
      poster_session: null,
      sort_order: 2,
    },
    {
      id: '88888888-8888-4888-8888-888888888814',
      event_id: IDS.event1,
      title: 'Đánh giá hiệu quả bảng kiểm bàn giao người bệnh nặng tại khoa Cấp cứu',
      time: '13:30 - 14:20',
      session_date: '2026-12-19',
      hall_name: 'Phiên E-Poster',
      speaker_id: IDS.sp4,
      group_id: IDS.grpEposter,
      poster_session: 1,
      sort_order: 1,
    },
    {
      id: '88888888-8888-4888-8888-888888888815',
      event_id: IDS.event1,
      title: 'Cải tiến quy trình phòng ngừa loét tỳ đè trên bệnh nhân hồi sức dài ngày',
      time: '14:30 - 15:20',
      session_date: '2026-12-19',
      hall_name: 'Phiên E-Poster',
      speaker_id: IDS.sp6,
      group_id: IDS.grpEposter,
      poster_session: 2,
      sort_order: 2,
    },
  ];

  return { speakersDb, groupsDb, sessionsDb };
}

function buildHydratedProgramModels() {
  const { speakersDb, groupsDb, sessionsDb } = buildProgramFixtureDbRows();
  const speakers = speakersDb.map((r) => ({
    id: r.id,
    eventId: r.event_id,
    slug: r.slug,
    name: r.name,
    title: r.title,
    hospital: r.hospital,
    avatarUrl: r.avatar_url,
    bio: r.bio,
    showOnLanding: r.show_on_landing,
    sortOrder: r.sort_order,
  }));
  const spById = new Map(speakers.map((s) => [s.id, s]));
  const sessionGroups = groupsDb.map((g) => ({
    id: g.id,
    eventId: g.event_id,
    name: g.name,
    sessionDate: g.session_date,
    hallName: g.hall_name,
    time: g.time,
    chairIds: g.chair_ids,
    sortOrder: g.sort_order,
    chairs: g.chair_ids.map((cid) => spById.get(cid)).filter(Boolean),
  }));
  const sessions = sessionsDb.map((s) => ({
    id: s.id,
    eventId: s.event_id,
    title: s.title,
    time: s.time,
    sessionDate: s.session_date,
    hallName: s.hall_name,
    speakerId: s.speaker_id,
    groupId: s.group_id,
    posterSession: s.poster_session,
    sortOrder: s.sort_order,
    speaker: s.speaker_id ? spById.get(s.speaker_id) ?? null : null,
  }));
  return { speakers, sessionGroups, sessions };
}

function buildPrimarySurveyBundle() {
  const survey = {
    id: IDS.survey1,
    quiz_id: '',
    prize_campaign_id: null,
    form_type: 'registration',
    position: 0,
    title: 'Đăng ký Hội nghị Khoa học Hồi sức Cấp cứu 2026',
    is_anonymous: true,
    thank_you_message: 'Cảm ơn Quý đại biểu đã đăng ký tham dự!',
    banner_url: null,
    accent_color: '#0b6b35',
    redirect_url: null,
    redirect_delay: 5,
    payment_config: {
      enabled: true,
      pricingMode: 'by_choice',
      amount: 500000,
      tierQuestionId: IDS.qTier,
      tierAmounts: { '0': 500000, '1': 900000, '2': 1500000 },
      tierNames: {
        '0': 'Đại biểu Hội nghị',
        '1': 'Hội nghị + Chứng chỉ CME',
        '2': 'Trọn gói VIP + Gala Dinner',
      },
      itemName: 'Lệ phí Hội nghị HSCC 2026',
      description: 'PHI HSCC 2026',
      expiresInMinutes: 60,
    },
    vip_checkin_enabled: false,
    is_closed: false,
    close_at: null,
    created_at: '2026-10-01T08:00:00.000Z',
    checkin_theme: null,
  };

  const questions = [
    {
      id: IDS.qName,
      survey_id: IDS.survey1,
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
      id: IDS.qEmail,
      survey_id: IDS.survey1,
      position: 1,
      text: 'Email nhận mã QR',
      type: 'text',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qPhone,
      survey_id: IDS.survey1,
      position: 2,
      text: 'Số điện thoại',
      type: 'phone',
      options: null,
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
    {
      id: IDS.qTier,
      survey_id: IDS.survey1,
      position: 3,
      text: 'Hạng vé tham dự',
      type: 'choice',
      options: [
        'Đại biểu Hội nghị',
        'Hội nghị + Chứng chỉ CME',
        'Trọn gói VIP + Gala Dinner',
      ],
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
  ];

  return { survey, questions };
}

// ─── Optional Server-Side Mock Hook (when loaded by temporary `next start`) ───
if (process.env.HSCC_PORTAL_MOCK_SERVER_HOOK === '1') {
  const realFetch = globalThis.fetch.bind(globalThis);
  const { survey, questions } = buildPrimarySurveyBundle();
  const { speakersDb, groupsDb, sessionsDb } = buildProgramFixtureDbRows();
  const hsccConfig = buildHsccBotanicalConfig();

  const publicEventRow = {
    id: IDS.event1,
    name: 'Hội nghị Khoa học Hồi sức Cấp cứu 2026',
    description: hsccConfig.hero.description,
    event_date: '2026-12-18',
    event_end_date: '2026-12-19',
    venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP. Hồ Chí Minh',
    slug: EVENT_SLUG,
    custom_domain: MAPPED_CUSTOM_HOST,
    portal_mode: 'hscc',
    landing_enabled: true,
    landing_status: 'published',
    hscc_config: hsccConfig,
    hscc_published_config: hsccConfig,
    primary_survey_id: IDS.survey1,
    landing_published_at: '2026-12-01T09:00:00.000Z',
    landing_updated_at: '2026-12-01T09:00:00.000Z',
  };

  function matchEq(row, key, rawFilter) {
    if (!rawFilter || !rawFilter.startsWith('eq.')) return true;
    const expected = rawFilter.slice(3);
    const actual = row[key];
    if (expected === 'true') return actual === true;
    if (expected === 'false') return actual === false;
    return String(actual ?? '').toLowerCase() === expected.toLowerCase();
  }

  function makePostgrestResponse(rows, acceptHeader) {
    const wantsObject = String(acceptHeader || '').includes('application/vnd.pgrst.object+json');
    if (wantsObject) {
      if (rows.length === 1) {
        return new Response(JSON.stringify(rows[0]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          code: 'PGRST116',
          details: `The result contains ${rows.length} rows`,
          hint: null,
          message: 'JSON object requested, multiple (or no) rows returned',
        }),
        { status: 406, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify(rows), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}`,
      },
    });
  }

  globalThis.fetch = async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input?.url || '';
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return realFetch(input, init);
    }

    if (parsed.pathname.includes('/rest/v1/')) {
      const headers = new Headers(
        init?.headers ??
          (typeof input === 'object' && input && 'headers' in input ? input.headers : undefined),
      );
      const accept = headers.get('accept') || '';

      if (parsed.pathname.endsWith('/rest/v1/events')) {
        const rows = [publicEventRow].filter(
          (row) =>
            matchEq(row, 'slug', parsed.searchParams.get('slug')) &&
            matchEq(row, 'custom_domain', parsed.searchParams.get('custom_domain')) &&
            matchEq(row, 'id', parsed.searchParams.get('id')) &&
            matchEq(row, 'landing_enabled', parsed.searchParams.get('landing_enabled')) &&
            matchEq(row, 'landing_status', parsed.searchParams.get('landing_status')),
        );
        return makePostgrestResponse(rows, accept);
      }

      if (parsed.pathname.endsWith('/rest/v1/event_speakers')) {
        const rows = speakersDb.filter((row) =>
          matchEq(row, 'event_id', parsed.searchParams.get('event_id')),
        );
        return makePostgrestResponse(rows, accept);
      }

      if (parsed.pathname.endsWith('/rest/v1/event_session_groups')) {
        const rows = groupsDb.filter((row) =>
          matchEq(row, 'event_id', parsed.searchParams.get('event_id')),
        );
        return makePostgrestResponse(rows, accept);
      }

      if (parsed.pathname.endsWith('/rest/v1/event_sessions')) {
        const rows = sessionsDb.filter((row) =>
          matchEq(row, 'event_id', parsed.searchParams.get('event_id')),
        );
        return makePostgrestResponse(rows, accept);
      }

      if (parsed.pathname.endsWith('/rest/v1/surveys')) {
        const rows = [survey].filter((row) => matchEq(row, 'id', parsed.searchParams.get('id')));
        return makePostgrestResponse(rows, accept);
      }

      if (parsed.pathname.endsWith('/rest/v1/survey_questions')) {
        const rows = questions.filter((row) =>
          matchEq(row, 'survey_id', parsed.searchParams.get('survey_id')),
        );
        return makePostgrestResponse(rows, accept);
      }
    }

    return realFetch(input, init);
  };

  return;
}

// ─── Playwright E2E Runner ────────────────────────────────────────────────────
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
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

const PORT = Number(process.env.HSCC_PORTAL_E2E_PORT || 3111);
const BASE = (process.env.HSCC_PORTAL_E2E_BASE || `http://localhost:${PORT}`).replace(/\/+$/, '');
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

const AUTH_USER = {
  id: randomUUID(),
  email: 'organizer@example.test',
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

function rgbTupleLuminance(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return null;
  const [r, g, b] = rgb.slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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

function assertCleanRun(label, { pageErrors, consoleErrors }) {
  assert.deepEqual(pageErrors, [], `${label}: unexpected uncaught page errors`);
  assert.deepEqual(consoleErrors, [], `${label}: unexpected console errors`);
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
            cls: String(el.className || '').slice(0, 120),
            right: Math.round(r.right),
            width: Math.round(r.width),
            text: (el.textContent || '').trim().slice(0, 60),
          });
        }
      }
      offenders.sort((a, b) => b.right - a.right);
    }
    return { scrollWidth: sw, innerWidth: iw, offenders: offenders.slice(0, 6) };
  });
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}) offenders=${JSON.stringify(metrics.offenders)}`,
  );
}

function isLocalAppOrigin(url) {
  const host = url.hostname.toLowerCase();
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const expectedPort = String(new URL(BASE).port || (BASE.startsWith('https:') ? '443' : '80'));
  return (
    port === expectedPort &&
    (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost'))
  );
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
      HSCC_PORTAL_MOCK_SERVER_HOOK: '1',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || 'e2e-mock-service-role-key',
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''}--require ./scripts/test-hscc-portal-ui.cjs`,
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

function buildMockPortalState(overrides = {}) {
  const { survey } = buildPrimarySurveyBundle();
  const { speakers, sessionGroups, sessions } = buildHydratedProgramModels();
  const draftConfig = buildHsccBotanicalConfig();
  const publishedConfig = overrides.publishedConfig !== undefined
    ? overrides.publishedConfig
    : structuredClone(draftConfig);

  const event = {
    id: IDS.event1,
    name: 'Hội nghị Khoa học Hồi sức Cấp cứu 2026',
    description: draftConfig.hero.description,
    event_date: '2026-12-18',
    event_end_date: '2026-12-19',
    venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP. Hồ Chí Minh',
    slug: EVENT_SLUG,
    custom_domain: overrides.custom_domain !== undefined ? overrides.custom_domain : 'hoithao.philao.vn',
    portal_mode: 'hscc',
    landing_enabled: true,
    landing_status: overrides.landing_status ?? 'published',
    primary_survey_id: IDS.survey1,
    form_ids: [IDS.survey1],
    landing_published_at: '2026-12-01T09:00:00.000Z',
    landing_updated_at: '2026-12-04T09:00:00.000Z',
  };

  const recentRegistrations = [
    {
      id: IDS.reg1,
      name: 'TS.BS. Nguyễn Minh Châu',
      role: 'Trưởng khoa Nội tổng quát',
      hospital: 'Bệnh viện Đa khoa Trung ương',
      email: 'chau.nguyen@hospital.test',
      submittedAt: '2026-12-04T08:15:00.000Z',
      paymentStatus: 'paid',
      paymentAmount: 900000,
      checkedIn: true,
    },
    {
      id: IDS.reg2,
      name: 'BS.CKI. Trần Quốc Bảo',
      role: 'Bác sĩ Cấp cứu',
      hospital: 'Bệnh viện Nhân dân Thành phố',
      email: 'bao.tran@hospital.test',
      submittedAt: '2026-12-04T07:40:00.000Z',
      paymentStatus: 'pending',
      paymentAmount: 900000,
      checkedIn: false,
    },
    {
      id: IDS.reg3,
      name: 'ThS.ĐD. Lê Thanh Mai',
      role: 'Điều dưỡng trưởng',
      hospital: 'Bệnh viện Đại học Y Dược',
      email: 'mai.le@hospital.test',
      submittedAt: '2026-12-03T16:20:00.000Z',
      paymentStatus: 'free',
      paymentAmount: null,
      checkedIn: false,
    },
  ];

  const surveys = [
    {
      id: IDS.survey1,
      title: survey.title,
      formType: 'registration',
      isClosed: false,
      closeAt: null,
      paymentEnabled: true,
      paymentAmount: 500000,
      paymentItemName: 'Lệ phí Hội nghị HSCC 2026',
      pricingMode: 'by_choice',
      tierQuestionId: IDS.qTier,
    },
  ];

  return {
    event,
    draftConfig,
    publishedConfig,
    speakers,
    sessionGroups,
    sessions,
    recentRegistrations,
    surveys,
    toPayload() {
      const hasUnpublishedChanges =
        this.event.landing_status !== 'published' ||
        !this.publishedConfig ||
        JSON.stringify(this.draftConfig) !== JSON.stringify(this.publishedConfig);
      return {
        ok: true,
        event: { ...this.event },
        draftConfig: structuredClone(this.draftConfig),
        publishedConfig: this.publishedConfig ? structuredClone(this.publishedConfig) : null,
        hasUnpublishedChanges,
        previewToken: '1999999999.mock-preview-sig',
        previewUrl: `${BASE}/e/${this.event.slug}?preview=1999999999.mock-preview-sig`,
        publicUrl: this.event.custom_domain
          ? `https://${this.event.custom_domain}`
          : `${BASE}/e/${this.event.slug}`,
        stats: {
          totalSpeakers: this.speakers.length,
          landingSpeakers: this.speakers.filter((s) => s.showOnLanding).length,
          totalSessionGroups: this.sessionGroups.length,
          totalSessions: this.sessions.length,
          totalPosters: this.draftConfig.stats.totalPosters,
          totalRegistrations: 142,
          totalCheckins: 118,
          checkinRate: 83,
          paidCount: 88,
          pendingPayments: 6,
          revenue: 79200000,
        },
        recentRegistrations: this.recentRegistrations,
        speakers: this.speakers,
        sessionGroups: this.sessionGroups,
        sessions: this.sessions,
        primarySurveySummary: this.surveys[0],
        surveys: this.surveys,
      };
    },
  };
}

async function assertDarkSidebarContrast(page, label) {
  const sidebarCheck = await page.evaluate(() => {
    const toRgb = (cssColor) => {
      if (!cssColor) return null;
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#000000';
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3]];
    };
    const aside = document.querySelector('[data-lp-root="true"] > aside');
    if (!aside) return { found: false };
    const rect = aside.getBoundingClientRect();
    const bg = getComputedStyle(aside).backgroundColor;
    const titleEl = aside.querySelector('p');
    const titleColor = titleEl ? getComputedStyle(titleEl).color : '';
    const backLink = aside.querySelector('a[href="/admin/events"]');
    const backColor = backLink ? getComputedStyle(backLink).color : '';
    const navLinks = [...aside.querySelectorAll('nav[aria-label="Điều hướng Portal Sự kiện"] > a')];
    const inactiveLink = navLinks.find((a) => a.getAttribute('aria-current') !== 'page');
    const inactiveColor = inactiveLink ? getComputedStyle(inactiveLink).color : '';

    // Probe .text-white inside [data-lp-root] to guarantee globals.css does not clobber to #0b2436
    const probe = document.createElement('span');
    probe.className = 'text-white';
    probe.textContent = 'probe';
    aside.appendChild(probe);
    const probeColor = getComputedStyle(probe).color;
    const probeRgb = toRgb(probeColor);
    probe.remove();

    return {
      found: true,
      x: Math.round(rect.x),
      width: Math.round(rect.width),
      bg,
      bgRgb: toRgb(bg),
      titleColor,
      titleRgb: toRgb(titleColor),
      backColor,
      backRgb: toRgb(backColor),
      inactiveColor,
      inactiveRgb: toRgb(inactiveColor),
      probeColor,
      probeRgb,
      navCount: navLinks.length,
    };
  });

  assert.equal(sidebarCheck.found, true, `${label}: dark HSCC sidebar <aside> not found`);
  assert.equal(sidebarCheck.x, 0, `${label}: dark sidebar must start flush at x=0 (AdminShell collapsed), got x=${sidebarCheck.x}`);
  assert.equal(sidebarCheck.width, 280, `${label}: dark sidebar should be 280px wide, got ${sidebarCheck.width}`);
  assert.equal(sidebarCheck.navCount, 7, `${label}: expected 7 HSCC nav tabs in sidebar, got ${sidebarCheck.navCount}`);

  const bgLum = rgbTupleLuminance(sidebarCheck.bgRgb);
  const titleLum = rgbTupleLuminance(sidebarCheck.titleRgb);
  const backLum = rgbTupleLuminance(sidebarCheck.backRgb);
  const inactiveLum = rgbTupleLuminance(sidebarCheck.inactiveRgb);

  assert.ok(bgLum !== null && bgLum < 0.05, `${label}: sidebar background must be dark bg-slate-900, got ${sidebarCheck.bg} (${sidebarCheck.bgRgb})`);
  assert.ok(titleLum !== null && titleLum > 0.7, `${label}: sidebar event title must be crisp white, got ${sidebarCheck.titleColor} (${sidebarCheck.titleRgb})`);
  assert.ok(backLum !== null && backLum > 0.7, `${label}: sidebar back link must be crisp white, got ${sidebarCheck.backColor} (${sidebarCheck.backRgb})`);
  assert.ok(inactiveLum !== null && inactiveLum > 0.55, `${label}: inactive sidebar nav links must be light/readable (not dark blue!), got ${sidebarCheck.inactiveColor} (${sidebarCheck.inactiveRgb})`);
  assert.deepEqual(
    sidebarCheck.probeRgb?.slice(0, 3),
    [255, 255, 255],
    `${label}: globals.css must NOT clobber .text-white inside [data-lp-root], got ${sidebarCheck.probeColor} (${sidebarCheck.probeRgb})`,
  );
}

// ─── Suite 1: Events Hub (/admin/events) ──────────────────────────────────────
async function testSuite1EventsHub(browser) {
  const { survey } = buildPrimarySurveyBundle();
  const eventsState = [
    {
      id: IDS.event1,
      name: 'Hội nghị Khoa học Hồi sức Cấp cứu 2026',
      description: 'Cập nhật phác đồ điều trị lâm sàng, cấp 04 tiết CME và báo cáo E-Poster.',
      event_date: '2026-12-18',
      event_end_date: '2026-12-19',
      venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP. Hồ Chí Minh',
      form_ids: [IDS.survey1],
      primary_survey_id: IDS.survey1,
      slug: EVENT_SLUG,
      custom_domain: 'hoithao.philao.vn',
      portal_mode: 'hscc',
      landing_enabled: true,
      landing_status: 'published',
      landing_url: `/e/${EVENT_SLUG}`,
      from_name: 'Ban Tổ chức Hội nghị HSCC',
      from_email: 'banthuky@hoithao.vn',
      reply_to: null,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-12-01T08:00:00.000Z',
    },
    {
      id: IDS.event2,
      name: 'Workshop Thực hành Siêu âm Tại giường POCUS 2026',
      description: 'Đào tạo thực hành chuyên sâu cho bác sĩ cấp cứu.',
      event_date: '2026-12-28',
      event_end_date: null,
      venue_name: 'Khách sạn Rex, TP.HCM',
      form_ids: [],
      primary_survey_id: null,
      slug: 'workshop-pocus-2026',
      custom_domain: null,
      portal_mode: 'hscc',
      landing_enabled: true,
      landing_status: 'draft',
      landing_url: '/e/workshop-pocus-2026',
      from_name: null,
      from_email: null,
      reply_to: null,
      created_at: '2026-11-15T08:00:00.000Z',
      updated_at: '2026-12-02T08:00:00.000Z',
    },
  ];
  const createdPayloads = [];

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(({ host, session }) => {
      localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
    }, { host: SUPABASE_HOST, session: AUTH_SESSION });

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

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
            body: JSON.stringify([survey]),
          });
        }
        if (url.pathname.endsWith('/survey_responses')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
              { survey_id: IDS.survey1, checked_in: true, session_checkins: null },
              { survey_id: IDS.survey1, checked_in: false, session_checkins: null },
            ]),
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

      if (url.pathname === '/api/admin/dashboard/summary') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            forms: [
              {
                id: IDS.survey1,
                containerId: IDS.survey1,
                title: survey.title,
                formType: 'registration',
                createdAt: '2026-10-01T08:00:00.000Z',
                responseCount: 142,
                checkinCount: 118,
                questionCount: 4,
                vipCheckinEnabled: true,
                accentColor: '#0b6b35',
              },
            ],
          }),
        });
      }

      if (url.pathname === '/api/admin/events') {
        if (req.method() === 'GET') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ ok: true, events: eventsState }),
          });
        }
        if (req.method() === 'POST') {
          const payload = req.postDataJSON();
          createdPayloads.push(payload);
          const slug = 'hoi-nghi-tim-mach-can-thiep-2026';
          const created = {
            id: IDS.eventCreated,
            name: payload.name,
            description: payload.description ?? null,
            event_date: payload.event_date ?? null,
            event_end_date: payload.event_end_date ?? null,
            venue_name: payload.venue_name ?? null,
            form_ids: [IDS.survey2],
            primary_survey_id: IDS.survey2,
            slug,
            custom_domain: null,
            portal_mode: 'hscc',
            landing_enabled: true,
            landing_status: payload.publish_immediately ? 'published' : 'draft',
            landing_url: `/e/${slug}`,
            from_name: null,
            from_email: null,
            reply_to: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          eventsState.unshift(created);
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: true,
              id: created.id,
              slug: created.slug,
              primary_survey_id: created.primary_survey_id,
              landing_status: created.landing_status,
              landing_url: created.landing_url,
            }),
          });
        }
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/events`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // Verify HSCC Events Hub header, 4 HSCC theme palette swatches, seed_hscc_sample checked
    await page.getByRole('heading', { name: 'Sự kiện & Website Hội nghị', exact: true }).waitFor();
    await page.getByRole('button', { name: /Thảo mộc Y khoa \(HSCC\)/ }).waitFor();
    await page.getByRole('button', { name: /Học thuật Xanh Dương/ }).waitFor();
    await page.getByRole('button', { name: /Đỏ Đô Hội Nghị/ }).waitFor();
    await page.getByRole('button', { name: /Ngọc Lam Lâm Sàng/ }).waitFor();

    const seedCheckbox = page.getByLabel('Nạp sẵn diễn giả & lịch trình mẫu HSCC');
    assert.equal(await seedCheckbox.isChecked(), true, 'seed_hscc_sample checkbox should be checked by default');

    // Verify event cards have "Mở Dashboard Sự kiện" & "Chỉnh sửa Element"
    await page.getByText('Hội nghị Khoa học Hồi sức Cấp cứu 2026', { exact: true }).waitFor();
    await page.getByText('hoithao.philao.vn', { exact: true }).waitFor();
    const dashboardLinks = page.getByRole('link', { name: 'Mở Dashboard Sự kiện' });
    const designLinks = page.getByRole('link', { name: 'Chỉnh sửa Element' });
    assert.equal(await dashboardLinks.count(), 2);
    assert.equal(await designLinks.count(), 2);
    assert.equal(await dashboardLinks.first().getAttribute('href'), `/admin/events/${IDS.event1}/portal`);
    assert.equal(await designLinks.first().getAttribute('href'), `/admin/events/${IDS.event1}/portal/design`);

    await assertNoHorizontalOverflow(page, 'Suite 1 Events Hub desktop');
    await saveShot(page, '08-admin-events-hub-desktop.png');

    // Create a new HSCC event with royal-navy palette & seed_hscc_sample=true
    await page
      .getByPlaceholder('VD: Hội nghị Khoa học Hồi sức Cấp cứu Thường niên 2026')
      .fill('Hội nghị Tim mạch Can thiệp Toàn quốc 2026');
    await page
      .getByPlaceholder('VD: Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM')
      .fill('Trung tâm Hội nghị Quốc gia, Hà Nội');
    await page.getByRole('button', { name: /Học thuật Xanh Dương/ }).click();
    await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();

    await page
      .getByText(/Đã tạo sự kiện “Hội nghị Tim mạch Can thiệp Toàn quốc 2026”/)
      .first()
      .waitFor();
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].portal_mode, 'hscc');
    assert.equal(createdPayloads[0].hscc_theme_preset, 'royal-navy');
    assert.equal(createdPayloads[0].seed_hscc_sample, true);
    assert.equal(createdPayloads[0].auto_create_form, true);

    const newBannerDashboardLink = page.locator(`a[href="/admin/events/${IDS.eventCreated}/portal"]`).first();
    const newBannerDesignLink = page.locator(`a[href="/admin/events/${IDS.eventCreated}/portal/design"]`).first();
    await newBannerDashboardLink.waitFor();
    await newBannerDesignLink.waitFor();

    // Mobile overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Suite 1 Events Hub mobile');

    assertCleanRun('Suite 1 — Events Hub', errs);
    console.log(
      '✓ Suite 1 passed: Events Hub /admin/events (4 HSCC palettes, seed_hscc_sample, Mở Dashboard Sự kiện & Chỉnh sửa Element, create flow, 0 errors, 0 overflow)',
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 2: Per-Event HSCC Dashboard & Overview (/admin/events/[id]/portal) ─
async function testSuite2PortalOverview(browser) {
  const state = buildMockPortalState();

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(({ host, session }) => {
      localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
    }, { host: SUPABASE_HOST, session: AUTH_SESSION });

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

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

      if (url.pathname === `/api/admin/events/${IDS.event1}/portal` && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(state.toPayload()),
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/events/${IDS.event1}/portal`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // 1. AdminShell collapsed (zero global admin nav links)
    assert.equal(await page.getByRole('link', { name: 'Quản lý form', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Phân quyền', exact: true }).count(), 0);

    // 2. Dark HSCC sidebar flush at x=0 with crisp light/white text & all 7 tabs
    await assertDarkSidebarContrast(page, 'Suite 2 Portal Overview');

    const desktopNav = page.locator('aside nav[aria-label="Điều hướng Portal Sự kiện"]');
    for (const tabLabel of [
      'Tổng quan',
      'Giao diện & Element',
      'Quản lý Diễn giả',
      'Quản lý Phiên',
      'Quản lý Lịch trình',
      'Quản lý Đăng ký',
      'Biểu mẫu & PayOS',
    ]) {
      await desktopNav.getByRole('link', { name: new RegExp(tabLabel) }).waitFor();
    }

    // 3. KPI cards, Live URL / hoithao.* card, Recent Registrations, Back link
    await page.getByText('Doanh thu PayOS', { exact: true }).waitFor();
    await page.getByText('Đã Check-in', { exact: true }).waitFor();
    await page.getByText('ePoster', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Địa chỉ Website & Tên miền riêng' }).waitFor();
    await page.getByText('https://hoithao.philao.vn', { exact: true }).first().waitFor();
    await page.getByText(new RegExp(`/e/${EVENT_SLUG}`)).first().waitFor();
    await page.getByRole('heading', { name: 'Đăng ký gần đây' }).waitFor();
    await page.getByText('TS.BS. Nguyễn Minh Châu', { exact: true }).waitFor();
    const backLink = page.locator('aside a[href="/admin/events"]');
    assert.ok((await backLink.textContent()).includes('Quay về I-solution Manager'));

    await assertNoHorizontalOverflow(page, 'Suite 2 Portal Overview desktop');
    await saveShot(page, '01-portal-overview-desktop.png');

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Suite 2 Portal Overview mobile');

    assertCleanRun('Suite 2 — Per-Event HSCC Dashboard & Overview', errs);
    console.log(
      '✓ Suite 2 passed: Portal Overview (/admin/events/[id]/portal) — collapsed AdminShell, dark sidebar contrast OK, 7 nav tabs, 6 KPIs, hoithao.*, Đăng ký gần đây, 0 errors, 0 overflow',
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 3: Simple Element Editor (/admin/events/[id]/portal/design) ────────
async function testSuite3DesignEditor(browser) {
  const { survey, questions } = buildPrimarySurveyBundle();
  const state = buildMockPortalState({
    landing_status: 'draft',
    publishedConfig: null,
    custom_domain: null,
  });
  const patchPayloads = [];
  const verifyPayloads = [];

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(({ host, session }) => {
      localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
    }, { host: SUPABASE_HOST, session: AUTH_SESSION });

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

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

      if (url.pathname === `/api/admin/events/${IDS.event1}/portal`) {
        if (req.method() === 'GET') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(state.toPayload()),
          });
        }
        if (req.method() === 'PATCH') {
          const body = req.postDataJSON();
          patchPayloads.push(body);
          const nextStamp = new Date(Date.now() + patchPayloads.length * 1000).toISOString();
          state.event.landing_updated_at = nextStamp;
          if (body.config) state.draftConfig = body.config;
          if (body.slug !== undefined) state.event.slug = body.slug;
          if (body.custom_domain !== undefined) state.event.custom_domain = body.custom_domain;
          if (body.action === 'publish') {
            state.event.landing_status = 'published';
            state.event.landing_published_at = nextStamp;
            state.publishedConfig = structuredClone(state.draftConfig);
          }
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(state.toPayload()),
          });
        }
      }

      if (url.pathname === `/api/admin/events/${IDS.event1}/landing/verify-domain`) {
        const body = req.postDataJSON();
        verifyPayloads.push(body);
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            domain: body.domain,
            isApex: false,
            dnsValid: true,
            sslReady: true,
            published: state.event.landing_status === 'published',
            message: `DNS cho ${body.domain} đã trỏ hợp lệ về Vercel.`,
            records: { cname: ['cname.vercel-dns.com'], a: [], error: null },
            expected: {
              type: 'CNAME',
              host: 'hoithao',
              value: 'cname.vercel-dns.com',
              cname: 'cname.vercel-dns.com',
              a: '76.76.21.21',
            },
            vercel: {
              checked: true,
              configured: true,
              verified: true,
              note: 'Tên miền đã được cấu hình sẵn sàng SSL trên Vercel.',
            },
          }),
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/events/${IDS.event1}/portal/design`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await assertDarkSidebarContrast(page, 'Suite 3 Design Editor');

    // Verify 5 element groups + live HsccPublicSite preview
    const groupTablist = page.getByRole('tablist', { name: 'Nhóm phần tử giao diện' });
    for (const label of [
      'Thanh điều hướng',
      'Hero đầu trang',
      'Thời gian & Địa điểm',
      'Mục & Tài trợ',
      'Màu, Zalo & Domain',
    ]) {
      await groupTablist.getByRole('tab', { name: label }).waitFor();
    }
    const previewRoot = page.locator('[data-hscc-site="true"]');
    await previewRoot.waitFor();

    // 1. Click-to-Edit: switch away to Navbar first, then click Hero crimson H1 on right preview!
    await groupTablist.getByRole('tab', { name: 'Thanh điều hướng' }).click();
    assert.equal(
      await groupTablist.getByRole('tab', { name: 'Thanh điều hướng' }).getAttribute('aria-selected'),
      'true',
    );

    const previewHeroH1 = previewRoot.locator('[data-hscc-editable="hero-title"]');
    await previewHeroH1.scrollIntoViewIfNeeded();
    await previewHeroH1.click();
    await page.waitForTimeout(180);

    assert.equal(
      await groupTablist.getByRole('tab', { name: 'Hero đầu trang' }).getAttribute('aria-selected'),
      'true',
      'Clicking Hero H1 in preview must activate hero group tab',
    );

    const titleLine1Input = page.getByLabel('Dòng 1 (Nổi bật lớn)');
    await titleLine1Input.waitFor();
    const isFocused = await titleLine1Input.evaluate((el) => document.activeElement === el);
    assert.equal(isFocused, true, 'Clicking Hero H1 in preview must focus Dòng 1 title input');

    const updatedTitle = 'HỘI NGHỊ HỒI SỨC CẤP CỨU QUỐC GIA 2026 — CHUYÊN ĐỀ CME';
    await titleLine1Input.fill(updatedTitle);
    await page.waitForFunction(
      (expected) => {
        const h1 = document.querySelector('[data-hscc-site="true"] [data-hscc-editable="hero-title"]');
        return Boolean(h1 && h1.textContent && h1.textContent.includes(expected));
      },
      updatedTitle,
    );

    // Capture crisp full-window 1440x900 Design Editor screenshot showing 2-pane split + active Hero Click-to-Edit
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(180);
    await assertNoHorizontalOverflow(page, 'Suite 3 Design Editor desktop');
    await saveShot(page, '02-portal-design-editor-desktop.png');

    // 2. Switch HSCC Color Palette (royal-navy -> botanical-green) & verify CSS tokens update live!
    await groupTablist.getByRole('tab', { name: 'Màu, Zalo & Domain' }).click();
    await page.getByRole('button', { name: /Học thuật Xanh Dương/ }).click();
    await page.waitForTimeout(150);
    const royalTheme = await previewRoot.evaluate((el) => ({
      pageBg: el.style.getPropertyValue('--hscc-page-bg').trim().toLowerCase(),
      primary: el.style.getPropertyValue('--hscc-primary').trim().toLowerCase(),
    }));
    assert.equal(royalTheme.pageBg, '#edf4fc', `Expected royal-navy --hscc-page-bg=#edf4fc, got ${royalTheme.pageBg}`);
    assert.equal(royalTheme.primary, '#163a70', `Expected royal-navy --hscc-primary=#163a70, got ${royalTheme.primary}`);

    await page.getByRole('button', { name: /Thảo mộc Y khoa \(HSCC\)/ }).click();
    await page.waitForTimeout(150);
    const botanicalTheme = await previewRoot.evaluate((el) => ({
      pageBg: el.style.getPropertyValue('--hscc-page-bg').trim().toLowerCase(),
      primary: el.style.getPropertyValue('--hscc-primary').trim().toLowerCase(),
    }));
    assert.equal(botanicalTheme.pageBg, '#eef8df');
    assert.equal(botanicalTheme.primary, '#0b6b35');

    // 3. Zalo Share Preview Card + hoithao.philao.vn DNS Guide + Verify Domain action
    await page.getByText('Xem trước thẻ chia sẻ Zalo', { exact: true }).waitFor();
    const domainInput = page.locator('#hscc-domain-input');
    await domainInput.scrollIntoViewIfNeeded();
    await domainInput.fill('hoithao.philao.vn');
    await page.getByText('cname.vercel-dns.com', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'hoithao', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Kiểm tra DNS ngay' }).click();
    await page
      .getByText('DNS cho hoithao.philao.vn đã trỏ hợp lệ về Vercel.', { exact: true })
      .first()
      .waitFor();
    assert.equal(verifyPayloads.length, 1);
    assert.equal(verifyPayloads[0].domain, 'hoithao.philao.vn');
    assert.ok(
      patchPayloads.some((p) => p.custom_domain === 'hoithao.philao.vn' && p.action === 'save_draft'),
      'Verify domain should save unsaved custom_domain via PATCH /portal first',
    );

    // 4. Explicit Save Draft + Publish -> assert exact PATCH /api/admin/events/[id]/portal payloads
    await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    await page.waitForFunction(() => true);
    await page.waitForTimeout(300);

    const draftPatches = patchPayloads.filter((p) => p.action === 'save_draft');
    assert.ok(draftPatches.length >= 2, 'Expected save_draft PATCH calls (domain save + explicit Lưu nháp)');
    const latestDraftPatch = draftPatches[draftPatches.length - 1];
    assert.equal(latestDraftPatch.config.hero.titleLine1, updatedTitle);
    assert.equal(latestDraftPatch.config.themePreset, 'botanical-green');
    assert.ok(latestDraftPatch.expected_updated_at, 'save_draft PATCH must include expected_updated_at');

    await page.getByRole('button', { name: 'Xuất bản', exact: true }).click();
    await page.getByText('Đang xuất bản', { exact: true }).first().waitFor();
    const publishPatches = patchPayloads.filter((p) => p.action === 'publish');
    assert.equal(publishPatches.length, 1, 'Expected exactly 1 publish PATCH');
    assert.equal(publishPatches[0].config.hero.titleLine1, updatedTitle);
    assert.ok(publishPatches[0].expected_updated_at, 'publish PATCH must include expected_updated_at');

    // 5. Mobile (390px) Preview Toggle inside 1440x900 Desktop PortalDesignEditor
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);

    // Clear any active highlight from earlier steps so initial mobile preview is clean,
    // then switch preview device toggle to Mobile (390px).
    const previewToggleGroup = page.getByRole('group', { name: 'Chế độ xem trước màn hình' });
    await previewToggleGroup.getByRole('button', { name: 'Mobile', exact: true }).click();
    await page.waitForFunction(() => {
      const site = document.querySelector('[data-hscc-site="true"]');
      if (!site) return false;
      const w = site.getBoundingClientRect().width;
      return w >= 350 && w <= 395;
    });
    await page.waitForTimeout(280);

    // 5a. Assert 390px container width, zero horizontal clipping, navbar hiding Kỷ yếu / + Logo phải, zero navbar collisions, crisp cqi hero title
    const mobileTopAudit = await page.evaluate(() => {
      const site = document.querySelector('[data-hscc-site="true"]');
      const scrollBox = site?.parentElement;
      const frameBox = scrollBox?.parentElement;
      if (!site || !scrollBox || !frameBox) return { found: false };

      scrollBox.scrollTop = 0;

      const header = site.querySelector('header');
      const headerRect = header ? header.getBoundingClientRect() : null;
      const allHeaderEls = header ? [...header.querySelectorAll('a, button, span, div')] : [];
      const kyYeuEl = allHeaderEls.find(
        (el) =>
          (el.tagName === 'A' || el.tagName === 'SPAN') &&
          (el.textContent || '').trim() === 'Kỷ yếu',
      );
      const rightLogoEl = allHeaderEls.find(
        (el) =>
          el.matches('[data-hscc-editable="navbar-logos"]') &&
          (el.textContent || '').trim() === '+ Logo phải',
      );
      const orgEl = header?.querySelector('[data-hscc-editable="navbar-org"]') || null;

      const isHidden = (el) => {
        if (!el) return true;
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || r.height === 0;
      };

      const logoLink = header?.querySelector('a[aria-label="Trang chủ hội nghị"]') || null;
      const programLink = allHeaderEls.find(
        (el) => el.tagName === 'A' && (el.textContent || '').trim() === 'Chương trình',
      );
      const registerLink = allHeaderEls.find(
        (el) =>
          (el.tagName === 'A' || el.tagName === 'SPAN') &&
          (el.textContent || '').trim() === 'Đăng ký' &&
          el.closest('nav'),
      );
      const menuBtn = header?.querySelector('button[aria-label="Mở menu điều hướng"]') || null;

      const topBarItems = [
        { name: 'leftLogo', el: logoLink },
        { name: 'program', el: programLink },
        { name: 'register', el: registerLink },
        { name: 'menuBtn', el: menuBtn },
      ].map(({ name, el }) => {
        if (!el) return { name, visible: false, rect: null };
        const r = el.getBoundingClientRect();
        return {
          name,
          visible: !isHidden(el),
          rect: {
            left: Math.round(r.left * 10) / 10,
            right: Math.round(r.right * 10) / 10,
            top: Math.round(r.top * 10) / 10,
            bottom: Math.round(r.bottom * 10) / 10,
            width: Math.round(r.width * 10) / 10,
            height: Math.round(r.height * 10) / 10,
          },
        };
      });

      const h1 = site.querySelector('[data-hscc-editable="hero-title"]');
      const h1FontSize = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0;

      return {
        found: true,
        frameWidth: Math.round(frameBox.getBoundingClientRect().width * 10) / 10,
        siteWidth: Math.round(site.getBoundingClientRect().width * 10) / 10,
        siteScrollWidth: site.scrollWidth,
        siteClientWidth: site.clientWidth,
        scrollBoxScrollWidth: scrollBox.scrollWidth,
        scrollBoxClientWidth: scrollBox.clientWidth,
        kyYeuFound: Boolean(kyYeuEl),
        kyYeuHidden: isHidden(kyYeuEl),
        rightLogoFound: Boolean(rightLogoEl),
        rightLogoHidden: isHidden(rightLogoEl),
        orgFound: Boolean(orgEl),
        orgHidden: isHidden(orgEl),
        headerRect: headerRect
          ? {
              left: Math.round(headerRect.left * 10) / 10,
              right: Math.round(headerRect.right * 10) / 10,
              top: Math.round(headerRect.top * 10) / 10,
              bottom: Math.round(headerRect.bottom * 10) / 10,
              height: Math.round(headerRect.height * 10) / 10,
            }
          : null,
        topBarItems,
        h1FontSize: Math.round(h1FontSize * 10) / 10,
      };
    });

    assert.equal(mobileTopAudit.found, true, 'Mobile preview container not found');
    assert.ok(
      mobileTopAudit.frameWidth >= 380 && mobileTopAudit.frameWidth <= 396,
      `Mobile preview outer frame should be ~390px wide, got ${mobileTopAudit.frameWidth}px`,
    );
    assert.ok(
      mobileTopAudit.siteScrollWidth <= mobileTopAudit.siteClientWidth + 1,
      `Mobile preview [data-hscc-site] has horizontal clipping: scrollWidth=${mobileTopAudit.siteScrollWidth} > clientWidth=${mobileTopAudit.siteClientWidth}`,
    );
    assert.ok(
      mobileTopAudit.scrollBoxScrollWidth <= mobileTopAudit.scrollBoxClientWidth + 1,
      `Mobile preview scrollBox has horizontal clipping: scrollWidth=${mobileTopAudit.scrollBoxScrollWidth} > clientWidth=${mobileTopAudit.scrollBoxClientWidth}`,
    );
    assert.equal(mobileTopAudit.kyYeuFound, true, '390px preview should contain Kỷ yếu element in DOM');
    assert.equal(mobileTopAudit.kyYeuHidden, true, '390px preview HsccNavbar must hide Kỷ yếu pill');
    assert.equal(mobileTopAudit.rightLogoFound, true, '390px preview should contain + Logo phải element in DOM');
    assert.equal(mobileTopAudit.rightLogoHidden, true, '390px preview HsccNavbar must hide + Logo phải placeholder');
    assert.equal(mobileTopAudit.orgFound, true, '390px preview should contain navbar-org element in DOM');
    assert.equal(mobileTopAudit.orgHidden, true, '390px preview HsccNavbar must hide 2-line org text');

    for (const item of mobileTopAudit.topBarItems) {
      assert.equal(item.visible, true, `390px preview navbar item "${item.name}" must be visible`);
      assert.ok(
        item.rect.left >= mobileTopAudit.headerRect.left - 1 &&
          item.rect.right <= mobileTopAudit.headerRect.right + 1,
        `390px preview navbar item "${item.name}" clipped outside header: ${JSON.stringify(item.rect)} vs header=${JSON.stringify(mobileTopAudit.headerRect)}`,
      );
    }
    for (let i = 1; i < mobileTopAudit.topBarItems.length; i += 1) {
      const prev = mobileTopAudit.topBarItems[i - 1];
      const curr = mobileTopAudit.topBarItems[i];
      assert.ok(
        prev.rect.right <= curr.rect.left + 1,
        `390px preview navbar items collide: ${prev.name} right=${prev.rect.right} > ${curr.name} left=${curr.rect.left}`,
      );
    }
    assert.ok(
      mobileTopAudit.h1FontSize >= 18 && mobileTopAudit.h1FontSize <= 26,
      `390px preview Hero H1 should scale via cqi to compact mobile size (18-26px), got ${mobileTopAudit.h1FontSize}px`,
    );

    await page.waitForTimeout(150);
    await saveShot(page, '02b-portal-design-mobile-hero.png');

    // 5b. Scroll 390px preview to #speakers (HsccSpeakersGrid): single-column stack + square avatars + sticky navbar
    const speakersAudit = await page.evaluate(() => {
      const site = document.querySelector('[data-hscc-site="true"]');
      const scrollBox = site?.parentElement;
      const header = site?.querySelector('header');
      const sec = site?.querySelector('#speakers');
      if (!site || !scrollBox || !header || !sec) return { found: false };

      const boxRect = scrollBox.getBoundingClientRect();
      const secRectBefore = sec.getBoundingClientRect();
      const headerH = header.getBoundingClientRect().height;
      scrollBox.scrollTop += secRectBefore.top - boxRect.top - headerH;

      const headerRectAfter = header.getBoundingClientRect();
      const cards = [...sec.querySelectorAll('.grid > div, .grid > a')];
      const cardMetrics = cards.map((card) => {
        const r = card.getBoundingClientRect();
        const avatar = card.firstElementChild;
        const ar = avatar ? avatar.getBoundingClientRect() : null;
        return {
          left: Math.round(r.left * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          bottom: Math.round(r.bottom * 10) / 10,
          width: Math.round(r.width * 10) / 10,
          height: Math.round(r.height * 10) / 10,
          avatar: ar
            ? {
                width: Math.round(ar.width * 10) / 10,
                height: Math.round(ar.height * 10) / 10,
              }
            : null,
        };
      });

      return {
        found: true,
        cardCount: cards.length,
        cardMetrics,
        stickyTopDelta: Math.abs(headerRectAfter.top - scrollBox.getBoundingClientRect().top),
        siteScrollWidth: site.scrollWidth,
        siteClientWidth: site.clientWidth,
        scrollBoxScrollWidth: scrollBox.scrollWidth,
        scrollBoxClientWidth: scrollBox.clientWidth,
      };
    });

    assert.equal(speakersAudit.found, true, '390px preview #speakers section not found');
    assert.equal(speakersAudit.cardCount, 6, `Expected 6 speaker cards in 390px preview, got ${speakersAudit.cardCount}`);
    assert.ok(
      speakersAudit.stickyTopDelta <= 2,
      `Sticky navbar must remain pinned at top of 390px preview while scrolled to #speakers, delta=${speakersAudit.stickyTopDelta}px`,
    );
    assert.ok(
      speakersAudit.siteScrollWidth <= speakersAudit.siteClientWidth + 1 &&
        speakersAudit.scrollBoxScrollWidth <= speakersAudit.scrollBoxClientWidth + 1,
      `390px preview #speakers overflowed horizontally: ${JSON.stringify(speakersAudit)}`,
    );
    for (let i = 0; i < speakersAudit.cardMetrics.length; i += 1) {
      const card = speakersAudit.cardMetrics[i];
      assert.ok(
        card.width >= 280,
        `390px preview speaker card #${i} must span single column (>=280px), got ${card.width}px`,
      );
      if (i > 0) {
        const prev = speakersAudit.cardMetrics[i - 1];
        assert.ok(
          card.top >= prev.bottom - 1,
          `390px preview speaker card #${i} must stack vertically below card #${i - 1} (top=${card.top} vs prev.bottom=${prev.bottom})`,
        );
      }
      assert.ok(card.avatar, `390px preview speaker card #${i} missing avatar element`);
      assert.ok(
        Math.abs(card.avatar.width - card.avatar.height) <= 2,
        `390px preview speaker #${i} avatar must be square (diff <= 2px), got ${card.avatar.width}x${card.avatar.height}`,
      );
      assert.ok(
        card.avatar.width >= 72 && card.avatar.width <= 92,
        `390px preview speaker #${i} avatar should be compact ~80px square, got ${card.avatar.width}x${card.avatar.height}`,
      );
    }

    await page.waitForTimeout(150);
    await saveShot(page, '02c-portal-design-mobile-speakers.png');

    // 5c. Scroll 390px preview to #dang-ky (HsccRegistrationSection): wide single-column heading & CTA
    const regAudit = await page.evaluate(() => {
      const site = document.querySelector('[data-hscc-site="true"]');
      const scrollBox = site?.parentElement;
      const header = site?.querySelector('header');
      const sec = site?.querySelector('#dang-ky');
      if (!site || !scrollBox || !header || !sec) return { found: false };

      const boxRect = scrollBox.getBoundingClientRect();
      const secRectBefore = sec.getBoundingClientRect();
      const headerH = header.getBoundingClientRect().height;
      scrollBox.scrollTop += secRectBefore.top - boxRect.top - headerH;

      const h2 = sec.querySelector('h2');
      const cta = [...sec.querySelectorAll('a, span')].find((el) =>
        (el.textContent || '').includes('Đăng ký tham dự ngay'),
      );
      const h2Rect = h2 ? h2.getBoundingClientRect() : null;
      const ctaRect = cta ? cta.getBoundingClientRect() : null;

      return {
        found: true,
        h2Text: h2 ? (h2.textContent || '').trim() : '',
        h2Rect: h2Rect
          ? {
              width: Math.round(h2Rect.width * 10) / 10,
              height: Math.round(h2Rect.height * 10) / 10,
              bottom: Math.round(h2Rect.bottom * 10) / 10,
            }
          : null,
        ctaRect: ctaRect
          ? {
              width: Math.round(ctaRect.width * 10) / 10,
              top: Math.round(ctaRect.top * 10) / 10,
            }
          : null,
        siteScrollWidth: site.scrollWidth,
        siteClientWidth: site.clientWidth,
        scrollBoxScrollWidth: scrollBox.scrollWidth,
        scrollBoxClientWidth: scrollBox.clientWidth,
      };
    });

    assert.equal(regAudit.found, true, '390px preview #dang-ky section not found');
    assert.ok(regAudit.h2Rect, '390px preview #dang-ky heading not found');
    assert.ok(
      regAudit.h2Rect.width >= 240,
      `390px preview #dang-ky heading must span wide single column (>=240px), got ${regAudit.h2Rect.width}px ("${regAudit.h2Text}")`,
    );
    assert.ok(
      regAudit.h2Rect.height <= 120,
      `390px preview #dang-ky heading should not wrap into narrow 1-word-per-line column, got height=${regAudit.h2Rect.height}px`,
    );
    assert.ok(
      regAudit.ctaRect && regAudit.ctaRect.width >= 240 && regAudit.ctaRect.top > regAudit.h2Rect.bottom,
      `390px preview #dang-ky CTA should be full-width below heading, got cta=${JSON.stringify(regAudit.ctaRect)} vs h2=${JSON.stringify(regAudit.h2Rect)}`,
    );
    assert.ok(
      regAudit.siteScrollWidth <= regAudit.siteClientWidth + 1 &&
        regAudit.scrollBoxScrollWidth <= regAudit.scrollBoxClientWidth + 1,
      `390px preview #dang-ky overflowed horizontally: ${JSON.stringify(regAudit)}`,
    );

    await page.waitForTimeout(150);
    await saveShot(page, '02d-portal-design-mobile-registration.png');

    // Switch preview back to Desktop and verify it expands cleanly
    await previewToggleGroup.getByRole('button', { name: 'Desktop', exact: true }).click();
    await page.waitForFunction(() => {
      const site = document.querySelector('[data-hscc-site="true"]');
      return Boolean(site && site.getBoundingClientRect().width > 500);
    });

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Suite 3 Design Editor mobile');

    assertCleanRun('Suite 3 — Simple Element Editor', errs);
    console.log(
      `✓ Suite 3 passed: Simple Element Editor (/portal/design) — Click-to-Edit Hero H1 focus+live update, royal-navy↔botanical-green switch, Zalo card, DNS guide+verify, save_draft=${draftPatches.length}, publish=1, 390px Mobile Preview (navbar/speakers 1-col+square avatars/registration wide heading), 0 errors`,
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 4: Program & Registrations Dashboard Modules ───────────────────────
async function testSuite4DashboardModules(browser) {
  const { survey, questions } = buildPrimarySurveyBundle();
  const state = buildMockPortalState();
  const speakerTogglePayloads = [];
  const reconcilePayloads = [];
  let csvRequested = false;

  const mockRegistrationsPayload = {
    ok: true,
    surveyId: IDS.survey1,
    surveyTitle: survey.title,
    isClosed: false,
    paymentEnabled: true,
    questions: questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      options: q.options,
      isHallSelector: q.is_hall_selector,
    })),
    registrations: [
      {
        id: IDS.reg1,
        displayName: 'TS.BS. Nguyễn Minh Châu',
        role: 'Trưởng khoa Nội tổng quát',
        hospital: 'Bệnh viện Đa khoa Trung ương',
        phone: '0901234567',
        email: 'chau.nguyen@hospital.test',
        hall: 'Hội trường 1',
        submittedAt: '2026-12-04T08:15:00.000Z',
        checkedIn: true,
        checkedInAt: '2026-12-18T07:50:00.000Z',
        paymentStatus: 'paid',
        paymentAmount: 900000,
        paymentOrderCode: 261204001,
        paymentReference: 'FT263389120456',
        paymentPayerName: 'NGUYEN MINH CHAU',
        paymentPayerBank: 'Vietcombank',
        paymentPayerAccount: '0071001234567',
        paymentTransactionDateTime: '2026-12-04 15:16:45',
        paidAt: '2026-12-04T08:17:00.000Z',
        emailStatus: 'sent',
        emailSentAt: '2026-12-04T08:18:00.000Z',
        answers: {
          [IDS.qName]: 'TS.BS. Nguyễn Minh Châu',
          [IDS.qEmail]: 'chau.nguyen@hospital.test',
          [IDS.qPhone]: '0901234567',
          [IDS.qTier]: 'Hội nghị + Chứng chỉ CME',
        },
      },
      {
        id: IDS.reg2,
        displayName: 'BS.CKI. Trần Quốc Bảo',
        role: 'Bác sĩ Cấp cứu',
        hospital: 'Bệnh viện Nhân dân Thành phố',
        phone: '0912345678',
        email: 'bao.tran@hospital.test',
        hall: null,
        submittedAt: '2026-12-04T07:40:00.000Z',
        checkedIn: false,
        checkedInAt: null,
        paymentStatus: 'pending',
        paymentAmount: 900000,
        paymentOrderCode: 261204002,
        paymentReference: null,
        paymentPayerName: null,
        paymentPayerBank: null,
        paymentPayerAccount: null,
        paymentTransactionDateTime: null,
        paidAt: null,
        emailStatus: null,
        emailSentAt: null,
        answers: {
          [IDS.qName]: 'BS.CKI. Trần Quốc Bảo',
          [IDS.qEmail]: 'bao.tran@hospital.test',
          [IDS.qPhone]: '0912345678',
          [IDS.qTier]: 'Hội nghị + Chứng chỉ CME',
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
      revenue: 900000,
    },
  };

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(({ host, session }) => {
      localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify(session));
    }, { host: SUPABASE_HOST, session: AUTH_SESSION });

    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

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

      if (url.pathname === `/api/admin/events/${IDS.event1}/portal` && req.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(state.toPayload()),
        });
      }

      if (url.pathname === `/api/admin/events/${IDS.event1}/portal/speakers` && req.method() === 'PATCH') {
        const body = req.postDataJSON();
        speakerTogglePayloads.push(body);
        const found = state.speakers.find((s) => s.id === body.id);
        if (found && body.show_on_landing !== undefined) {
          found.showOnLanding = Boolean(body.show_on_landing);
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, speaker: found }),
        });
      }

      if (
        url.pathname === `/api/admin/events/${IDS.event1}/portal/registrations/reconcile` &&
        req.method() === 'POST'
      ) {
        const body = req.postDataJSON() || {};
        reconcilePayloads.push(body);
        if (body.responseId) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: true,
              scanned: 1,
              transitionedToPaid: 0,
              backfilledPayerInfo: 1,
              updatedStatus: 0,
              unchanged: 0,
              failedCount: 0,
            }),
          });
        }
        const pendingReg = mockRegistrationsPayload.registrations.find((r) => r.id === IDS.reg2);
        let transitioned = 0;
        if (pendingReg && pendingReg.paymentStatus === 'pending') {
          pendingReg.paymentStatus = 'paid';
          pendingReg.paymentReference = 'FT263389998877';
          pendingReg.paymentPayerName = 'TRAN THI THU HA';
          pendingReg.paymentPayerBank = 'Techcombank';
          pendingReg.paymentPayerAccount = '19038889990011';
          pendingReg.paymentTransactionDateTime = '2026-12-04 15:45:10';
          pendingReg.paidAt = '2026-12-04T08:45:15.000Z';
          mockRegistrationsPayload.summary.paid = 2;
          mockRegistrationsPayload.summary.pendingPayment = 0;
          mockRegistrationsPayload.summary.paidWithPayerInfo = 2;
          mockRegistrationsPayload.summary.revenue = 1800000;
          transitioned = 1;
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            scanned: 1,
            transitionedToPaid: transitioned,
            backfilledPayerInfo: 0,
            updatedStatus: 0,
            unchanged: transitioned ? 0 : 1,
            failedCount: 0,
          }),
        });
      }

      if (url.pathname === `/api/admin/events/${IDS.event1}/portal/registrations` && req.method() === 'GET') {
        if (url.searchParams.get('format') === 'csv') {
          csvRequested = true;
          return route.fulfill({
            status: 200,
            headers: {
              'content-type': 'text/csv; charset=utf-8',
              'content-disposition': `attachment; filename="dang-ky-${EVENT_SLUG}.csv"`,
            },
            body: '\uFEFFSTT,Ho ten,Email\n1,"TS.BS. Nguyễn Minh Châu",chau.nguyen@hospital.test\n',
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockRegistrationsPayload),
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    // 1. Speakers (/portal/speakers)
    await page.goto(`${BASE}/admin/events/${IDS.event1}/portal/speakers`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await assertDarkSidebarContrast(page, 'Suite 4 Speakers');
    await page.getByRole('heading', { name: 'Quản lý Báo cáo viên', exact: true }).waitFor();
    await page.getByText('PGS.TS.BS. Nguyễn Minh Tuấn', { exact: true }).waitFor();

    const firstSpeakerSwitch = page.getByRole('switch', {
      name: /PGS\.TS\.BS\. Nguyễn Minh Tuấn/,
    });
    assert.equal(await firstSpeakerSwitch.getAttribute('aria-checked'), 'true');
    await firstSpeakerSwitch.click();
    await page.waitForFunction(() => {
      const btn = document.querySelector('button[role="switch"][aria-label*="Nguyễn Minh Tuấn"]');
      return btn?.getAttribute('aria-checked') === 'false';
    });
    assert.equal(speakerTogglePayloads.length, 1);
    assert.equal(speakerTogglePayloads[0].id, IDS.sp1);
    assert.equal(speakerTogglePayloads[0].show_on_landing, false);
    // Restore switch back on
    await firstSpeakerSwitch.click();
    await assertNoHorizontalOverflow(page, 'Suite 4 Speakers desktop');

    // 2. Session Groups (/portal/session-groups) via sidebar tab click
    const desktopNav = page.locator('aside nav[aria-label="Điều hướng Portal Sự kiện"]');
    await desktopNav.getByRole('link', { name: /Quản lý Phiên/ }).click();
    await page.waitForURL(`**/admin/events/${IDS.event1}/portal/session-groups`);
    await page.getByRole('heading', { name: 'Quản lý Phiên', level: 2 }).waitFor();
    await page.getByText('Phiên toàn thể: Cập nhật phác đồ 2026', { exact: true }).waitFor();
    await assertDarkSidebarContrast(page, 'Suite 4 Session Groups');
    await assertNoHorizontalOverflow(page, 'Suite 4 Session Groups desktop');

    // 3. Schedule (/portal/schedule) via sidebar tab click
    await desktopNav.getByRole('link', { name: /Quản lý Lịch trình/ }).click();
    await page.waitForURL(`**/admin/events/${IDS.event1}/portal/schedule`);
    await page.getByRole('heading', { name: 'Quản lý Lịch trình', level: 2 }).waitFor();
    const hallFilterBar = page.getByRole('group', { name: 'Lọc theo hội trường' });
    const overviewPill = hallFilterBar.getByRole('button', { name: /Chương trình tổng thể/ });
    await overviewPill.waitFor();
    await overviewPill.click();
    const overviewRows = await page.locator('tbody tr').count();
    assert.equal(overviewRows, 6, `Expected 6 overview rows when filtering Chương trình tổng thể, got ${overviewRows}`);
    await hallFilterBar.getByRole('button', { name: /^Tất cả/ }).click();
    assert.equal(await page.locator('tbody tr').count(), 15, 'Expected all 15 sessions after clicking Tất cả');
    const addScheduleBtnClip = await page
      .getByRole('button', { name: /Thêm báo cáo \/ mục mới/ })
      .evaluate((el) => ({ scrollH: el.scrollHeight, clientH: el.clientHeight }));
    assert.ok(
      addScheduleBtnClip.scrollH <= addScheduleBtnClip.clientH + 2,
      `+ Thêm báo cáo / mục mới button must not clip vertically: ${JSON.stringify(addScheduleBtnClip)}`,
    );
    await assertNoHorizontalOverflow(page, 'Suite 4 Schedule desktop');
    await saveShot(page, '09-portal-schedule-desktop.png');

    // 4. Registrations (/portal/registrations) via sidebar tab click
    await desktopNav.getByRole('link', { name: /Quản lý Đăng ký/ }).click();
    await page.waitForURL(`**/admin/events/${IDS.event1}/portal/registrations`);
    await page.getByRole('heading', { name: 'Danh sách Đại biểu Đăng ký' }).waitFor();
    await page.getByText('TS.BS. Nguyễn Minh Châu', { exact: true }).waitFor();
    await page.getByText('BS.CKI. Trần Quốc Bảo', { exact: true }).waitFor();

    // Verify search placeholder + payer name / FT reference / pending order code in table
    await page
      .getByPlaceholder('Tìm tên, email, mã đơn PayOS, mã FT, tên TK chuyển...')
      .waitFor();
    await page.getByText('NGUYEN MINH CHAU', { exact: true }).waitFor();
    await page.getByText('FT: FT263389120456', { exact: true }).waitFor();
    await page.getByText('Đơn #261204002', { exact: true }).waitFor();
    await assertNoHorizontalOverflow(page, 'Suite 4 Registrations desktop (pre-reconcile)');

    // Assert ZERO delete buttons anywhere in the registrations table/page!
    const deleteBtns = await page.locator('tbody button').evaluateAll((els) =>
      els
        .map((el) => `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.textContent || ''}`)
        .filter((txt) => /xóa|delete|remove/i.test(txt)),
    );
    assert.deepEqual(deleteBtns, [], `Registrations table must have ZERO delete buttons, found: ${JSON.stringify(deleteBtns)}`);

    // Bulk PayOS reconciliation button calls POST /portal/registrations/reconcile & refreshes table
    const reconcileBtn = page.getByRole('button', { name: 'Đối soát PayOS', exact: true });
    await reconcileBtn.waitFor();
    await reconcileBtn.click();
    await page.getByText('TRAN THI THU HA', { exact: true }).waitFor();
    await page.getByText('FT: FT263389998877', { exact: true }).waitFor();
    assert.equal(reconcilePayloads.length, 1, 'Clicking Đối soát PayOS must call POST /portal/registrations/reconcile once');
    assert.equal(reconcilePayloads[0].responseId, undefined, 'Bulk reconcile payload must omit responseId');
    await assertNoHorizontalOverflow(page, 'Suite 4 Registrations desktop (post-reconcile)');

    // Open Detail Modal for matching-name paid attendee -> verify PayOS bank statement reconciliation card
    await page.getByRole('button', { name: 'Xem chi tiết TS.BS. Nguyễn Minh Châu' }).click();
    const reg1Dialog = page.getByRole('dialog', { name: 'Chi tiết đăng ký TS.BS. Nguyễn Minh Châu' });
    await reg1Dialog.waitFor();
    await reg1Dialog.getByRole('heading', { name: 'Đối chiếu sao kê ngân hàng (PayOS)' }).waitFor();
    await reg1Dialog.getByText('NGUYEN MINH CHAU', { exact: true }).waitFor();
    await reg1Dialog.getByText('Vietcombank', { exact: true }).waitFor();
    await reg1Dialog.getByText('0071001234567', { exact: true }).waitFor();
    await reg1Dialog.getByText('FT263389120456', { exact: true }).waitFor();
    await reg1Dialog.getByText('CME-261204001', { exact: true }).waitFor();
    assert.equal(
      await reg1Dialog.getByText('Chuyển khoản hộ / khác tên đăng ký').count(),
      0,
      'Matching attendee/payer name (ignoring academic prefixes) must not trigger proxy transfer warning',
    );
    const modalDeleteBtns = await reg1Dialog.locator('button').evaluateAll((els) =>
      els
        .map((el) => `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.textContent || ''}`)
        .filter((txt) => /xóa|delete|remove/i.test(txt)),
    );
    assert.deepEqual(modalDeleteBtns, [], `Detail modal must have ZERO delete buttons, found: ${JSON.stringify(modalDeleteBtns)}`);

    // Per-row reconcile inside Detail Modal sends { responseId }
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/api/admin/events/${IDS.event1}/portal/registrations/reconcile`) &&
          res.request().method() === 'POST',
      ),
      reg1Dialog.getByRole('button', { name: 'Đối soát lại từ PayOS' }).click(),
    ]);
    assert.equal(reconcilePayloads.length, 2, 'Clicking Đối soát lại từ PayOS must call reconcile endpoint');
    assert.equal(reconcilePayloads[1].responseId, IDS.reg1, 'Per-row reconcile must pass responseId');
    await reg1Dialog.getByRole('button', { name: 'Đóng', exact: true }).first().click();
    await reg1Dialog.waitFor({ state: 'detached' });

    // Open Detail Modal for proxy-transfer attendee -> verify proxy amber note + bank fields
    await page.getByRole('button', { name: 'Xem chi tiết BS.CKI. Trần Quốc Bảo' }).click();
    const reg2Dialog = page.getByRole('dialog', { name: 'Chi tiết đăng ký BS.CKI. Trần Quốc Bảo' });
    await reg2Dialog.waitFor();
    await reg2Dialog.getByText('Chuyển khoản hộ / khác tên đăng ký', { exact: true }).waitFor();
    await reg2Dialog.getByText('TRAN THI THU HA', { exact: true }).waitFor();
    await reg2Dialog.getByText('Techcombank', { exact: true }).waitFor();
    await reg2Dialog.getByText('19038889990011', { exact: true }).waitFor();
    await reg2Dialog.getByText('FT263389998877', { exact: true }).waitFor();
    await reg2Dialog.getByText('CME-261204002', { exact: true }).waitFor();
    await reg2Dialog.getByRole('button', { name: 'Đóng', exact: true }).first().click();
    await reg2Dialog.waitFor({ state: 'detached' });

    // Verify CSV download button triggers ?format=csv
    const csvBtn = page.getByRole('button', { name: 'Xuất Excel (CSV)' });
    await csvBtn.click();
    await page.waitForTimeout(300);
    assert.equal(csvRequested, true, 'Clicking Xuất Excel (CSV) must call /portal/registrations?format=csv');
    await assertNoHorizontalOverflow(page, 'Suite 4 Registrations desktop');
    await saveShot(page, '10-portal-registrations-desktop.png');

    // 5. Registration Fields & PayOS (/portal/registration-fields) via sidebar tab click
    await desktopNav.getByRole('link', { name: /Biểu mẫu & PayOS/ }).click();
    await page.waitForURL(`**/admin/events/${IDS.event1}/portal/registration-fields`);
    await page.getByText('Thu phí thanh toán PayOS (VietQR)', { exact: true }).waitFor();
    await page.getByRole('button', { name: /Nhiều mức phí theo hạng vé/ }).waitFor();
    await page.getByText('900.000đ', { exact: true }).waitFor();
    await page.getByText('1.500.000đ', { exact: true }).waitFor();
    await page.getByText('Họ và tên', { exact: true }).waitFor();
    await page.getByText('Hạng vé tham dự', { exact: true }).first().waitFor();
    await assertDarkSidebarContrast(page, 'Suite 4 Registration Fields');
    await assertNoHorizontalOverflow(page, 'Suite 4 Registration Fields desktop');

    // Mobile check on Registration Fields
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Suite 4 Registration Fields mobile');

    assertCleanRun('Suite 4 — Program & Registrations Dashboard Modules', errs);
    console.log(
      '✓ Suite 4 passed: Program & Registrations Dashboard Modules (/speakers toggle, /session-groups, /schedule Chương trình tổng thể pill, /registrations PayOS reconcile + bank statement modal + CSV & 0 delete buttons, /registration-fields PayOS tiered, 0 errors, 0 overflow)',
    );
  } finally {
    await context.close();
  }
}

// ─── Suite 5: Public HSCC Micro-Site + Custom Subdomain via src/proxy.ts ─────
async function testSuite5PublicMicroSiteAndProxy(browser) {
  const payosRequests = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.pathname === '/api/payos/create-payment' && req.method() === 'POST') {
        const body = req.postDataJSON();
        payosRequests.push(body);
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            responseId: IDS.reg2,
            checkoutUrl: 'https://pay.payos.vn/web/mock-hscc-order',
            paymentRequired: true,
          }),
        });
      }

      if (url.hostname === 'pay.payos.vn') {
        return route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html lang="vi"><body><h1>Mock PayOS Checkout HSCC</h1><p>Đơn hàng thử nghiệm thành công.</p></body></html>',
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    // ─── 5A. Public HSCC Micro-Site (/e/[slug]) ──────────────────────────────
    const publicRes = await page.goto(`${BASE}/e/${EVENT_SLUG}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      publicRes?.status(),
      200,
      `Expected HTTP 200 on /e/${EVENT_SLUG}. Ensure server runs with HSCC_PORTAL_MOCK_SERVER_HOOK=1 (or HSCC_PORTAL_E2E_SPAWN=1).`,
    );

    await page.locator('[data-hscc-site="true"]').waitFor();

    // Audit HSCC Botanical-Medical Visual Fidelity!
    const styleAudit = await page.evaluate(() => {
      const toRgb = (cssColor) => {
        if (!cssColor) return null;
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#000000';
        ctx.fillStyle = cssColor;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      };
      const root = document.querySelector('[data-hscc-site="true"]');
      const header = root?.querySelector('header');
      const h1 = root?.querySelector('h1');
      const footer = root?.querySelector('footer');
      const dotRow = [...document.querySelectorAll('span')].filter((s) =>
        ['bg-[#f57c20]', 'bg-[#f8b84e]', 'bg-[#f1d680]'].some((cls) => s.classList.contains(cls)),
      );
      const loadedFonts = [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family.replace(/['"]/g, ''));

      return {
        pageBg: root ? getComputedStyle(root).backgroundColor : '',
        pageBgRgb: toRgb(root ? getComputedStyle(root).backgroundColor : ''),
        headerBg: header ? getComputedStyle(header).backgroundColor : '',
        headerBgRgb: toRgb(header ? getComputedStyle(header).backgroundColor : ''),
        headerPos: header ? getComputedStyle(header).position : '',
        h1Color: h1 ? getComputedStyle(h1).color : '',
        h1ColorRgb: toRgb(h1 ? getComputedStyle(h1).color : ''),
        h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
        footerBg: footer ? getComputedStyle(footer).backgroundColor : '',
        footerBgRgb: toRgb(footer ? getComputedStyle(footer).backgroundColor : ''),
        footerColor: footer ? getComputedStyle(footer).color : '',
        footerColorRgb: toRgb(footer ? getComputedStyle(footer).color : ''),
        goldDotsCount: dotRow.length,
        loadedFonts: [...new Set(loadedFonts)],
      };
    });

    assert.deepEqual(styleAudit.pageBgRgb?.slice(0, 3), [238, 248, 223], `Expected #eef8df pageBg, got ${styleAudit.pageBg} (${styleAudit.pageBgRgb})`);
    assert.equal(styleAudit.headerPos, 'sticky', 'Navbar must be sticky');
    assert.ok(
      styleAudit.headerBgRgb &&
        Math.abs(styleAudit.headerBgRgb[0] - 142) <= 12 &&
        Math.abs(styleAudit.headerBgRgb[1] - 202) <= 12 &&
        Math.abs(styleAudit.headerBgRgb[2] - 125) <= 12,
      `Expected #8eca7d sticky navbar bg, got ${styleAudit.headerBg} (${styleAudit.headerBgRgb})`,
    );
    assert.deepEqual(styleAudit.h1ColorRgb?.slice(0, 3), [239, 32, 41], `Expected #ef2029 crimson H1, got ${styleAudit.h1Color} (${styleAudit.h1ColorRgb})`);
    assert.ok(
      /samsung interface/i.test(styleAudit.h1Font),
      `Expected Samsung InterFace font on Hero H1, got ${styleAudit.h1Font}`,
    );
    assert.ok(
      styleAudit.loadedFonts.some((f) => /samsung interface/i.test(f)),
      `Expected Samsung InterFace @font-face to load cleanly, loaded: ${JSON.stringify(styleAudit.loadedFonts)}`,
    );
    assert.equal(styleAudit.goldDotsCount, 3, 'Expected signature 3-dot gold divider in Hero');
    assert.deepEqual(styleAudit.footerBgRgb?.slice(0, 3), [11, 107, 53], `Expected #0b6b35 footer bg, got ${styleAudit.footerBg} (${styleAudit.footerBgRgb})`);
    assert.deepEqual(styleAudit.footerColorRgb?.slice(0, 3), [255, 255, 255], `Expected white footer text, got ${styleAudit.footerColor} (${styleAudit.footerColorRgb})`);

    await assertNoHorizontalOverflow(page, 'Suite 5A Public HSCC Hero desktop');
    await saveShot(page, '03-public-hscc-hero-desktop.png');

    // HsccGlobalSearch: accent-insensitive Vietnamese search finds speaker + chair
    const searchInput = page.locator('#hscc-speaker-search');
    await searchInput.scrollIntoViewIfNeeded();
    await searchInput.fill('tran thi lan anh');
    await page.getByText('TS.BS. Trần Thị Lan Anh', { exact: true }).first().waitFor();
    await page.getByText('Báo cáo viên', { exact: true }).first().waitFor();
    await page.getByText(/Chủ tọa: Phiên toàn thể/, { exact: false }).first().waitFor();
    await searchInput.fill('');

    // HsccOverviewTables: multi-track parallel green cells (#a8d18c)
    const overviewSection = page.locator('#program-overview');
    await overviewSection.scrollIntoViewIfNeeded();
    await overviewSection.getByRole('heading', { name: 'Chương trình tổng thể' }).waitFor();
    const greenCellCount = await overviewSection.evaluate((sec) => {
      const cells = [...sec.querySelectorAll('div')].filter(
        (d) => getComputedStyle(d).backgroundColor === 'rgb(168, 209, 140)',
      );
      return cells.length;
    });
    assert.equal(greenCellCount, 2, `Expected 2 parallel green overview cells (#a8d18c) for 10:30-12:00 slot, got ${greenCellCount}`);

    // HsccScheduleTabs: switch conference dates + WAI-ARIA session tabs
    const scheduleSection = page.locator('#schedule');
    await scheduleSection.scrollIntoViewIfNeeded();
    await scheduleSection.getByRole('heading', { name: 'Chương trình chi tiết hội nghị' }).waitFor();
    const dateGroup = scheduleSection.getByRole('group', { name: 'Chọn ngày hội nghị' });
    // Day 1 (18/12/2026) is initially active -> switch to Day 2 (19/12/2026)
    await dateGroup.getByRole('button', { name: /19\/12\/2026/ }).click();
    await scheduleSection.getByRole('tab', { name: /Phiên toàn thể/ }).waitFor();
    await scheduleSection.getByText('Phát biểu khai mạc & Định hướng phát triển chuyên ngành giai đoạn 2026–2030').waitFor();

    // Capture crisp full-window 1440x900 Program + Schedule Tabs screenshot!
    await overviewSection.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 240));
    await page.waitForTimeout(220);
    await saveShot(page, '04-public-hscc-program-desktop.png');

    // Switch to Phiên 1A and Phiên E-Poster tabs
    await scheduleSection.getByRole('tab', { name: /Phiên 1A/ }).click();
    await scheduleSection.getByText('Tiếp cận cá thể hóa trong điều trị suy đa tạng tại đơn vị ICU').waitFor();
    await scheduleSection.getByRole('tab', { name: /Phiên E-Poster/ }).click();
    await scheduleSection.getByText('Phiên poster 1', { exact: true }).waitFor();
    await scheduleSection.getByText('Phiên poster 2', { exact: true }).waitFor();

    // HsccSpeakersGrid, Registration CTA section, Sponsors section, Footer
    const speakersSec = page.locator('#speakers');
    await speakersSec.scrollIntoViewIfNeeded();
    assert.equal(await speakersSec.locator('a[href*="/speaker/"]').count(), 6, 'Expected 6 visible speaker cards');
    await page.locator('#dang-ky').scrollIntoViewIfNeeded();
    await page.locator('#sponsors').scrollIntoViewIfNeeded();
    await page.locator('#sponsors').getByText('MedCare BioPharma', { exact: true }).waitFor();

    // Mobile viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(220);
    await assertNoHorizontalOverflow(page, 'Suite 5A Public HSCC mobile');
    await saveShot(page, '05-public-hscc-mobile.png');

    // Also inspect Public HSCC mobile #speakers & #dang-ky layout
    await page.locator('#speakers').scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    const pubMobileSpeakers = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#speakers .grid > a')];
      return cards.map((c) => {
        const r = c.getBoundingClientRect();
        const ar = c.firstElementChild?.getBoundingClientRect();
        return {
          width: Math.round(r.width),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          avatarW: ar ? Math.round(ar.width) : 0,
          avatarH: ar ? Math.round(ar.height) : 0,
        };
      });
    });
    assert.equal(pubMobileSpeakers.length, 6, 'Public mobile should render 6 speaker cards');
    for (let i = 0; i < pubMobileSpeakers.length; i += 1) {
      assert.ok(pubMobileSpeakers[i].width >= 300, `Public mobile speaker #${i} should be full-width single column, got ${pubMobileSpeakers[i].width}px`);
      assert.ok(Math.abs(pubMobileSpeakers[i].avatarW - pubMobileSpeakers[i].avatarH) <= 2, `Public mobile speaker #${i} avatar must be square, got ${pubMobileSpeakers[i].avatarW}x${pubMobileSpeakers[i].avatarH}`);
      if (i > 0) {
        assert.ok(pubMobileSpeakers[i].top >= pubMobileSpeakers[i - 1].bottom - 1, `Public mobile speaker #${i} must stack vertically`);
      }
    }
    await saveShot(page, '05b-public-hscc-mobile-speakers.png');

    await page.locator('#dang-ky').scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    const pubMobileRegH2 = await page.locator('#dang-ky h2').boundingBox();
    assert.ok(pubMobileRegH2 && pubMobileRegH2.width >= 260, `Public mobile #dang-ky heading must be wide single column, got ${JSON.stringify(pubMobileRegH2)}`);
    await saveShot(page, '05c-public-hscc-mobile-registration.png');

    await page.setViewportSize({ width: 1440, height: 900 });

    // ─── 5B. Speaker Profile (/e/[slug]/speaker/[speakerId]) ─────────────────
    const spRes = await page.goto(`${BASE}/e/${EVENT_SLUG}/speaker/pgs-ts-bs-nguyen-minh-tuan`, {
      waitUntil: 'networkidle',
    });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(spRes?.status(), 200, 'Speaker profile should return HTTP 200');
    const spH1 = page.locator('h1');
    assert.ok((await spH1.textContent()).includes('Nguyễn Minh Tuấn'));
    const spH1Color = await spH1.evaluate((el) => getComputedStyle(el).color);
    assert.equal(spH1Color, 'rgb(239, 32, 41)', `Speaker profile H1 should be crimson #ef2029, got ${spH1Color}`);
    await page.getByText('NT', { exact: true }).first().waitFor();
    await page.getByRole('heading', { name: 'Phiên chủ tọa', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Báo cáo', exact: true }).waitFor();
    await page.getByText('Phiên toàn thể: Cập nhật phác đồ 2026', { exact: true }).waitFor();
    await page.getByText('Phát biểu khai mạc & Định hướng phát triển chuyên ngành giai đoạn 2026–2030').waitFor();
    await assertNoHorizontalOverflow(page, 'Suite 5B Speaker Profile desktop');
    await saveShot(page, '06-public-speaker-profile-desktop.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Suite 5B Speaker Profile mobile');
    await page.setViewportSize({ width: 1440, height: 900 });

    // ─── 5C. HSCC Embedded Registration + PayOS (/e/[slug]/dang-ky) ──────────
    const regRes = await page.goto(`${BASE}/e/${EVENT_SLUG}/dang-ky`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(regRes?.status(), 200, '/e/[slug]/dang-ky should return HTTP 200');
    await page.getByRole('heading', { name: 'Đăng ký tham dự hội nghị' }).waitFor();
    await assertNoHorizontalOverflow(page, 'Suite 5C Registration Page desktop');

    // Fill embedded registration form + choose CME tier (900.000đ) + submit to PayOS
    const mainReg = page.locator('#main-content');
    const textInputs = mainReg.locator('input[type="text"]');
    await textInputs.nth(0).fill('BS Nguyễn Thị Hồng Nhung');
    await textInputs.nth(1).fill('nhung.bs@hospital.test');
    await mainReg.locator('input[type="tel"]').fill('0912345678');
    await mainReg.getByRole('button', { name: /Hội nghị \+ Chứng chỉ CME/ }).click();
    await mainReg.getByText(/900\.000/).first().waitFor();

    await saveShot(page, '07-public-dang-ky-desktop.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Suite 5C Registration Page mobile');
    await page.setViewportSize({ width: 1440, height: 900 });

    await Promise.all([
      page.waitForURL('https://pay.payos.vn/web/mock-hscc-order', { timeout: 10_000 }),
      mainReg.getByRole('button', { name: 'Tiếp tục thanh toán' }).click(),
    ]);
    assert.equal(payosRequests.length, 1, 'Expected 1 POST /api/payos/create-payment from /e/[slug]/dang-ky');
    assert.equal(payosRequests[0].surveyId, IDS.survey1);
    assert.equal(payosRequests[0].eventSlug, EVENT_SLUG);
    assert.equal(payosRequests[0].email, 'nhung.bs@hospital.test');
    assert.equal(payosRequests[0].answers[IDS.qTier], 1);

    // ─── 5D. Custom Subdomain Routing via src/proxy.ts ───────────────────────
    // 1. Unmapped subdomain -> /e/domain-not-found
    const unmappedRes = await page.goto(`http://${UNMAPPED_CUSTOM_HOST}:${PORT}/`, {
      waitUntil: 'networkidle',
    });
    assert.equal(unmappedRes?.status(), 200, 'Unmapped subdomain should rewrite cleanly to /e/domain-not-found');
    await page.getByRole('heading', { name: 'Trang sự kiện chưa được xuất bản' }).waitFor();
    assert.equal(await page.locator('#home-root').count(), 0, 'Unmapped subdomain must never render platform homepage');

    // 2. Mapped subdomain root: http://hoithao.localhost:3111/
    // Also watch static /hscc/* asset responses to verify proxy doesn't hijack .otf/.jpg/.png!
    const hsccAssetResponses = [];
    const onAssetRes = (res) => {
      if (res.url().includes('/hscc/')) {
        hsccAssetResponses.push({
          url: res.url(),
          status: res.status(),
          contentType: res.headers()['content-type'] || '',
        });
      }
    };
    page.on('response', onAssetRes);
    const mappedRootRes = await page.goto(`http://${MAPPED_CUSTOM_HOST}:${PORT}/`, {
      waitUntil: 'networkidle',
    });
    await page.evaluate(() => document.fonts.ready);
    page.off('response', onAssetRes);

    assert.equal(mappedRootRes?.status(), 200, 'Mapped subdomain root should return 200');
    await page.locator('[data-hscc-site="true"] h1').waitFor();
    assert.equal(
      await page.locator('link[rel="canonical"]').getAttribute('href'),
      `https://${MAPPED_CUSTOM_HOST}`,
    );
    for (const asset of hsccAssetResponses) {
      assert.equal(
        asset.status,
        200,
        `Custom domain HSCC asset must return 200: ${asset.url} -> ${asset.status}`,
      );
      assert.equal(
        asset.contentType.includes('text/html'),
        false,
        `Custom domain HSCC asset must NOT be hijacked by proxy to HTML: ${asset.url} (${asset.contentType})`,
      );
    }

    // 3. Mapped subdomain /dang-ky
    const mappedRegRes = await page.goto(`http://${MAPPED_CUSTOM_HOST}:${PORT}/dang-ky`, {
      waitUntil: 'networkidle',
    });
    assert.equal(mappedRegRes?.status(), 200, 'Mapped subdomain /dang-ky should return 200');
    await page.getByRole('heading', { name: 'Đăng ký tham dự hội nghị' }).waitFor();
    assert.equal(
      await page.locator('link[rel="canonical"]').getAttribute('href'),
      `https://${MAPPED_CUSTOM_HOST}/dang-ky`,
    );

    // 4. Mapped subdomain /speaker/<slug>
    const mappedSpRes = await page.goto(
      `http://${MAPPED_CUSTOM_HOST}:${PORT}/speaker/pgs-ts-bs-nguyen-minh-tuan`,
      { waitUntil: 'networkidle' },
    );
    assert.equal(mappedSpRes?.status(), 200, 'Mapped subdomain /speaker/<slug> should return 200');
    await page.getByRole('heading', { name: 'Phiên chủ tọa', exact: true }).waitFor();
    assert.equal(
      await page.locator('link[rel="canonical"]').getAttribute('href'),
      `https://${MAPPED_CUSTOM_HOST}/speaker/pgs-ts-bs-nguyen-minh-tuan`,
    );

    // 5. Custom domain /admin isolation
    const adminIsolationRes = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: PORT,
          path: '/admin',
          method: 'GET',
          headers: { Host: `${MAPPED_CUSTOM_HOST}:${PORT}` },
        },
        (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode || 0, body }));
        },
      );
      req.on('error', reject);
      req.end();
    });
    const isolatedCleanly =
      adminIsolationRes.status === 307 ||
      (adminIsolationRes.status === 200 &&
        adminIsolationRes.body.includes('Trang sự kiện chưa được xuất bản'));
    assert.ok(isolatedCleanly, `Custom domain /admin must be isolated, got ${adminIsolationRes.status}`);

    assertCleanRun('Suite 5 — Public HSCC Micro-Site & Custom Subdomain Proxy', errs);
    console.log(
      '✓ Suite 5 passed: Public HSCC Micro-Site (/e/[slug], /speaker/[id], /dang-ky + PayOS) & src/proxy.ts (hoithao.localhost /, /dang-ky, /speaker/<slug>, unmapped -> domain-not-found, /admin isolation, 0 errors, 0 overflow)',
    );
  } finally {
    await context.close();
  }
}

// ─── Main Entrypoint ──────────────────────────────────────────────────────────
(async () => {
  let serverProc = null;
  let browser = null;
  const shouldSpawn = process.env.HSCC_PORTAL_E2E_SPAWN === '1';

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

    const suites = [
      ['Suite 1', testSuite1EventsHub],
      ['Suite 2', testSuite2PortalOverview],
      ['Suite 3', testSuite3DesignEditor],
      ['Suite 4', testSuite4DashboardModules],
      ['Suite 5', testSuite5PublicMicroSiteAndProxy],
    ];
    const failures = [];
    for (const [name, fn] of suites) {
      try {
        await fn(browser);
      } catch (err) {
        if (process.env.HSCC_PORTAL_E2E_CONTINUE === '1') {
          failures.push({ name, err });
          console.error(`✗ ${name} FAILED:`, err?.message || err);
        } else {
          throw err;
        }
      }
    }
    if (failures.length > 0) {
      throw new Error(`${failures.length} suite(s) failed: ${failures.map((f) => f.name).join(', ')}`);
    }

    console.log(
      `\nALL HSCC PORTAL E2E UI CHECKS PASSED (5/5 suites).${
        SCREENSHOT_DIR ? ` Screenshots saved in: ${SCREENSHOT_DIR}` : ''
      }`,
    );
  } catch (error) {
    console.error('\nHSCC PORTAL E2E UI FAILED:', error);
    if (serverProc?.logs?.length) {
      console.error('Server logs (tail):\n', serverProc.logs.join('').slice(-2500));
    }
    process.exitCode = 1;
  } finally {
    await browser?.close();
    stopChildServer(serverProc?.child);
  }
})();
