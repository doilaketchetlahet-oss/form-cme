// Event Landing Page Builder, Public Landing, Custom-Domain Proxy & Check-in Pass E2E UI Suite.
//
// Usage:
//   Option A (against an already-running production server on port 3110):
//     CHECKIN_TEST_DEPS=<dir with playwright or playwright-core> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-event-landing-ui.cjs
//
//   Option B (self-hosted with mocked server-side Supabase PostgREST for /e/[slug] & custom-domain proxy):
//     EVENT_LANDING_E2E_SPAWN=1 CHECKIN_TEST_DEPS=<dir> PLAYWRIGHT_CHANNEL=msedge \
//       SCREENSHOT_DIR=<dir> node scripts/test-event-landing-ui.cjs
//
//   Or launch `next start -p 3110` externally with:
//     EVENT_LANDING_MOCK_SERVER_HOOK=1 NODE_OPTIONS="--require ./scripts/test-event-landing-ui.cjs" npx next start -p 3110
//
// All Supabase auth/REST, admin event-landing APIs, PayOS, check-in pass and map embeds are mocked.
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
  passPaid: '55555555-5555-4555-8555-555555555501',
  passPending: '55555555-5555-4555-8555-555555555502',
};

const EVENT_SLUG = 'hoi-nghi-da-lieu-2026';
const MAPPED_CUSTOM_HOST = 'hoithao.localhost';
const UNMAPPED_CUSTOM_HOST = 'unmapped.localhost';

function buildConferenceLandingConfig(surveyId = IDS.survey1) {
  const defaultStyle = {
    backgroundType: 'inherit',
    paddingY: 'lg',
    containerWidth: 'default',
    align: 'left',
    animation: 'none',
    textTone: 'auto',
    overlayOpacity: 55,
  };

  return {
    version: 1,
    presetId: 'medical-cme',
    theme: {
      mode: 'light',
      colors: {
        primary: '#0F4C5C',
        primaryFg: '#FFFFFF',
        accent: '#B45309',
        accentFg: '#FFFFFF',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        surfaceAlt: '#EFF6FA',
        text: '#0F172A',
        muted: '#475569',
        border: '#DCE7F0',
      },
      fontPairing: 'jakarta-vietnam',
      radius: 'md',
      density: 'comfortable',
      buttonStyle: 'solid',
      animationsEnabled: false,
    },
    navbar: {
      enabled: true,
      sticky: true,
      transparentOnHero: false,
      brandName: 'Hội nghị Da liễu Quốc gia 2026',
      logoUrl: null,
      secondaryLogoUrl: null,
      autoSyncNav: true,
      customLinks: [],
      showCta: true,
      ctaLabel: 'Đăng ký ngay',
      ctaHref: '#dang-ky',
    },
    seo: {
      title: 'Hội nghị Khoa học Da liễu Quốc gia 2026 — Đăng ký & CME',
      description: 'Cập nhật tiến bộ lâm sàng, cấp 04 tiết CME chính quy, thanh toán PayOS tự động và QR check-in.',
      ogImageUrl: null,
      faviconUrl: null,
      keywords: 'hội nghị da liễu, CME, đăng ký, PayOS',
    },
    customCss: '',
    sections: [
      {
        id: 'sec_hero_main',
        type: 'hero',
        anchor: 'gioi-thieu-chung',
        navLabel: '',
        visible: true,
        style: {
          ...defaultStyle,
          backgroundType: 'primary',
          gradientFrom: '#0F4C5C',
          gradientTo: '#0B3240',
          textTone: 'light',
          paddingY: 'xl',
          containerWidth: 'wide',
        },
        data: {
          variant: 'split',
          badge: 'HỘI NGHỊ KHOA HỌC · CẤP CHỨNG CHỈ CME',
          headline: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
          subheadline: 'Quy tụ chuyên gia đầu ngành cập nhật phác đồ điều trị thẩm mỹ nội khoa, sinh học phân tử và cấp 04 tiết đào tạo liên tục (CME).',
          eventDateLabel: '18/12/2026 – 19/12/2026',
          eventTimeLabel: '08:00 – 17:30 (GMT+7)',
          venueLabel: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP. Hồ Chí Minh',
          showCountdown: true,
          countdownTargetIso: '2026-12-18T08:00:00+07:00',
          primaryCta: { label: 'Đăng ký tham dự ngay', href: '#dang-ky' },
          secondaryCta: { label: 'Xem chương trình', href: '#chuong-trinh' },
          mediaType: 'card',
          mediaUrl: null,
          mediaAlt: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
          videoPosterUrl: null,
          highlightChips: ['Cấp 04 tiết CME', 'Thanh toán VietQR / PayOS', 'QR Check-in tự động'],
        },
      },
      {
        id: 'sec_highlights_main',
        type: 'highlights',
        anchor: 'diem-nhan',
        navLabel: 'Điểm nhấn',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'surface' },
        data: {
          variant: 'stats_and_cards',
          eyebrow: 'TỔNG QUAN QUY MÔ',
          heading: 'Điểm nhấn không thể bỏ lỡ tại hội nghị',
          subheading: 'Chương trình khoa học chọn lọc, quy tụ báo cáo viên uy tín và trải nghiệm check-in hiện đại.',
          stats: [
            { id: 'stat_1', value: '600', suffix: '+', label: 'Đại biểu y khoa' },
            { id: 'stat_2', value: '24', suffix: '+', label: 'Báo cáo viên đầu ngành' },
            { id: 'stat_3', value: '04', suffix: ' tiết', label: 'Chứng chỉ đào tạo CME' },
            { id: 'stat_4', value: '02', suffix: ' ngày', label: 'Phiên toàn thể & Gala' },
          ],
          features: [
            {
              id: 'feat_1',
              icon: 'stethoscope',
              title: 'Cập nhật phác đồ & ca lâm sàng',
              description: 'Phân tích hướng dẫn điều trị quốc tế và kinh nghiệm xử trí ca khó tại Việt Nam.',
            },
            {
              id: 'feat_2',
              icon: 'graduation-cap',
              title: 'Chứng chỉ CME chính quy',
              description: 'Đại biểu tham dự đủ thời lượng được thẩm định và cấp giấy chứng nhận theo quy định.',
            },
            {
              id: 'feat_3',
              icon: 'qr-code',
              title: 'Check-in QR & Thanh toán PayOS',
              description: 'Đối soát VietQR tự động, nhận thẻ QR tức thì qua email và đón tiếp nhanh tại hội trường.',
            },
          ],
          columns: 3,
        },
      },
      {
        id: 'sec_about_main',
        type: 'about',
        anchor: 'gioi-thieu',
        navLabel: 'Giới thiệu',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'surfaceAlt' },
        data: {
          variant: 'editorial_callout',
          eyebrow: 'VỀ HỘI NGHỊ',
          heading: 'Diễn đàn học thuật kết nối cộng đồng Da liễu Việt Nam',
          paragraphs: [
            'Hội nghị Khoa học Da liễu Quốc gia 2026 là sự kiện trọng điểm quy tụ các giáo sư, bác sĩ chuyên khoa và chuyên gia nghiên cứu lâm sàng trên toàn quốc.',
            'Chương trình tập trung vào liệu pháp sinh học, ứng dụng laser thế hệ mới và chuẩn hóa quy trình chăm sóc bệnh nhân mạn tính.',
          ],
          bullets: [
            'Phiên toàn thể với báo cáo định hướng từ Hội đồng Chuyên môn Quốc gia',
            'Thảo luận tương tác ca lâm sàng thực tế cùng ban phản biện',
            'Khu triển lãm thiết bị y tế và dược mỹ phẩm đạt chuẩn quốc tế',
            'Đêm tiệc Gala Dinner tri ân và kết nối các bệnh viện đối tác',
          ],
          imageUrl: null,
          imageCaption: 'Trung tâm Hội nghị Quốc tế TP.HCM',
          callout: {
            enabled: true,
            badge: 'ĐIỀU KIỆN CẤP CME',
            title: 'Quy định cấp Giấy chứng nhận Đào tạo liên tục',
            body: 'Áp dụng cho Bác sĩ, Dược sĩ và Điều dưỡng hoàn tất đăng ký, thanh toán lệ phí và điểm danh QR đủ các phiên khoa học.',
          },
          cta: { label: 'Đăng ký giữ chỗ', href: '#dang-ky' },
        },
      },
      {
        id: 'sec_agenda_main',
        type: 'agenda',
        anchor: 'chuong-trinh',
        navLabel: 'Chương trình',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'inherit' },
        data: {
          variant: 'timeline',
          eyebrow: 'LỊCH TRÌNH KHOA HỌC',
          heading: 'Chương trình Hội nghị 02 Ngày',
          subheading: 'Chuyển giữa Ngày 1 và Ngày 2 để xem chi tiết khung giờ và hội trường.',
          brochurePdfUrl: null,
          days: [
            {
              id: 'day_1',
              label: 'Ngày 1 · Toàn thể & Khai mạc',
              dateLabel: '18/12/2026',
              tracks: ['Hội trường A', 'Hội trường B'],
              items: [
                {
                  id: 'ag_d1_1',
                  startTime: '07:30',
                  endTime: '08:30',
                  title: 'Đón tiếp đại biểu & Check-in QR sảnh chính',
                  hall: 'Sảnh chính',
                  track: 'Hội trường A',
                  description: 'Quét mã QR nhận thẻ đeo, kỷ yếu hội nghị và dùng trà sáng.',
                  tag: 'registration',
                },
                {
                  id: 'ag_d1_2',
                  startTime: '08:30',
                  endTime: '11:30',
                  title: 'Phiên Toàn thể: Bước tiến mới trong điều trị bệnh da miễn dịch',
                  hall: 'Hội trường A',
                  track: 'Hội trường A',
                  speakerNames: 'GS.TS.BS Nguyễn Minh Quân',
                  description: 'Cập nhật dữ liệu lâm sàng đa trung tâm và khuyến cáo quốc tế năm 2026.',
                  tag: 'keynote',
                },
              ],
            },
            {
              id: 'day_2',
              label: 'Ngày 2 · Workshop & Gala Dinner',
              dateLabel: '19/12/2026',
              tracks: ['Hội trường B', 'Grand Ballroom'],
              items: [
                {
                  id: 'ag_d2_1',
                  startTime: '09:00',
                  endTime: '11:30',
                  title: 'Workshop thực hành Laser & Thẩm mỹ nội khoa an toàn',
                  hall: 'Hội trường B',
                  track: 'Hội trường B',
                  speakerNames: 'PGS.TS.BS Trần Thị Lan Anh',
                  description: 'Phân tích biến chứng và quy trình xử trí trực tiếp trên mô hình lâm sàng.',
                  tag: 'session',
                },
                {
                  id: 'ag_d2_2',
                  startTime: '18:30',
                  endTime: '21:30',
                  title: 'Đêm tiệc Gala Dinner & Trao giải Báo cáo xuất sắc',
                  hall: 'Grand Ballroom',
                  track: 'Grand Ballroom',
                  description: 'Giao lưu kết nối đại biểu và vinh danh các công trình tiêu biểu.',
                  tag: 'gala',
                },
              ],
            },
          ],
        },
      },
      {
        id: 'sec_speakers_main',
        type: 'speakers',
        anchor: 'dien-gia',
        navLabel: 'Diễn giả',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'surfaceAlt' },
        data: {
          variant: 'grid',
          eyebrow: 'BAN CHỦ TỌA & BÁO CÁO VIÊN',
          heading: 'Đội ngũ Chuyên gia & Diễn giả',
          subheading: 'Nhấn “Xem tiểu sử” để tìm hiểu lý lịch học thuật và chuyên đề báo cáo.',
          columns: 3,
          showBioModal: true,
          items: [
            {
              id: 'spk_1',
              name: 'Nguyễn Minh Quân',
              academicTitle: 'GS.TS.BS',
              role: 'Chủ tọa phiên Toàn thể',
              organization: 'Bệnh viện Đại học Y Dược TP.HCM',
              topic: 'Liệu pháp sinh học thế hệ mới trong bệnh da mạn tính',
              bio: 'Hơn 25 năm nghiên cứu, giảng dạy và chủ biên nhiều tài liệu hướng dẫn điều trị da liễu cấp quốc gia.',
              avatarUrl: null,
              featured: true,
            },
            {
              id: 'spk_2',
              name: 'Trần Thị Lan Anh',
              academicTitle: 'PGS.TS.BS',
              role: 'Báo cáo viên chính',
              organization: 'Hội Da liễu Việt Nam',
              topic: 'Chuẩn hóa an toàn trong thủ thuật Laser thẩm mỹ',
              bio: 'Tác giả của hơn 60 công bố khoa học quốc tế và là báo cáo viên mời tại nhiều hội nghị khu vực.',
              avatarUrl: null,
              featured: false,
            },
            {
              id: 'spk_3',
              name: 'Lê Hoàng Nam',
              academicTitle: 'TS.BS.CKII',
              role: 'Báo cáo viên chuyên đề',
              organization: 'Bệnh viện Da liễu Trung ương',
              topic: 'Xử trí ca lâm sàng phức tạp kháng trị',
              bio: 'Chuyên gia đầu ngành phụ trách đào tạo thực hành và cố vấn chuyên môn cho các bệnh viện tuyến tỉnh.',
              avatarUrl: null,
              featured: false,
            },
          ],
        },
      },
      {
        id: 'sec_tickets_main',
        type: 'tickets',
        anchor: 'goi-phi',
        navLabel: 'Phí tham dự',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'inherit', align: 'center' },
        data: {
          variant: 'cards',
          eyebrow: 'LỆ PHÍ THAM DỰ',
          heading: 'Chọn gói đăng ký phù hợp',
          subheading: 'Chọn hạng vé để tự động điền sẵn trong biểu mẫu đăng ký và thanh toán PayOS bên dưới.',
          currency: 'VNĐ',
          footnote: 'Hỗ trợ thanh toán tự động 24/7 qua PayOS (VietQR). Mã QR check-in gửi về email ngay sau xác nhận.',
          tiers: [
            {
              id: 'tier_standard',
              name: 'Đại biểu Hội nghị',
              badge: 'Tiêu chuẩn',
              priceLabel: '500.000đ',
              originalPriceLabel: '700.000đ',
              description: 'Tham dự đầy đủ các phiên báo cáo khoa học trong 2 ngày.',
              features: [
                'Tham dự tất cả phiên khoa học',
                'Bộ kỷ yếu & tài liệu hội nghị',
                'Teabreak & ăn trưa tiêu chuẩn',
                'Thẻ QR check-in tự động qua email',
              ],
              highlighted: false,
              soldOut: false,
              ctaLabel: 'Chọn gói Tiêu chuẩn',
              actionType: 'scroll_registration',
              targetSurveyId: null,
              prefillQuestionId: IDS.qTier,
              prefillOptionValue: 'Đại biểu Hội nghị',
              externalUrl: null,
            },
            {
              id: 'tier_cme',
              name: 'Hội nghị + Chứng chỉ CME',
              badge: 'Khuyên dùng',
              priceLabel: '900.000đ',
              originalPriceLabel: '1.200.000đ',
              description: 'Trọn gói tham dự khoa học kèm hồ sơ thẩm định và cấp 04 tiết CME.',
              features: [
                'Tất cả quyền lợi gói Đại biểu Hội nghị',
                'Hồ sơ & cấp chứng chỉ CME chính quy',
                'Ưu tiên chỗ ngồi khu vực trung tâm',
                'Hỗ trợ xuất hóa đơn VAT điện tử',
              ],
              highlighted: true,
              soldOut: false,
              ctaLabel: 'Đăng ký gói CME',
              actionType: 'scroll_registration',
              targetSurveyId: null,
              prefillQuestionId: IDS.qTier,
              prefillOptionValue: 'Hội nghị + Chứng chỉ CME',
              externalUrl: null,
            },
            {
              id: 'tier_vip',
              name: 'Trọn gói VIP + Gala Dinner',
              badge: 'Giới hạn',
              priceLabel: '1.500.000đ',
              originalPriceLabel: '',
              description: 'Bao gồm phiên khoa học, chứng chỉ CME và đêm tiệc Gala Dinner.',
              features: [
                'Tất cả quyền lợi gói Hội nghị + CME',
                'Vé mời tham dự Gala Dinner kết nối',
                'Làn đón tiếp VIP & Face Check-in',
                'Chứng nhận bản cứng & ảnh lưu niệm',
              ],
              highlighted: false,
              soldOut: false,
              ctaLabel: 'Đăng ký gói VIP',
              actionType: 'scroll_registration',
              targetSurveyId: null,
              prefillQuestionId: IDS.qTier,
              prefillOptionValue: 'Trọn gói VIP + Gala Dinner',
              externalUrl: null,
            },
          ],
        },
      },
      {
        id: 'sec_registration_main',
        type: 'registration',
        anchor: 'dang-ky',
        navLabel: 'Đăng ký',
        visible: true,
        style: {
          ...defaultStyle,
          backgroundType: 'surfaceAlt',
          paddingY: 'xl',
          containerWidth: 'wide',
        },
        data: {
          variant: 'split',
          eyebrow: 'ĐĂNG KÝ TRỰC TUYẾN',
          heading: 'Hoàn tất đăng ký & nhận mã QR Check-in',
          subheading: 'Điền thông tin đại biểu dưới đây để tạo đơn thanh toán VietQR PayOS và nhận thẻ check-in tự động.',
          surveyId,
          hideFormHeader: true,
          trustBadges: [
            'Xác nhận tức thì kèm mã QR Check-in qua Email',
            'Thanh toán đối soát tự động 24/7 qua PayOS',
            'Bảo mật thông tin đại biểu & xuất hóa đơn VAT',
          ],
          paymentNote: 'Sau khi gửi đăng ký, hệ thống sẽ chuyển sang cổng VietQR PayOS. Khi chuyển khoản xong, mã QR check-in sẽ kích hoạt ngay.',
          supportHotline: '0901 234 567',
          supportEmail: 'banthuky@hoithao.vn',
          supportZaloUrl: null,
          modalButtonLabel: 'Mở biểu mẫu đăng ký',
        },
      },
      {
        id: 'sec_venue_main',
        type: 'venue',
        anchor: 'dia-diem',
        navLabel: 'Địa điểm',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'inherit' },
        data: {
          variant: 'split_map',
          eyebrow: 'ĐỊA ĐIỂM TỔ CHỨC',
          heading: 'Thông tin Hội trường & Di chuyển',
          venueName: 'Trung tâm Hội nghị Quốc tế TP.HCM',
          address: '11 Lê Hồng Phong, Quận 1, TP. Hồ Chí Minh',
          dateTimeSummary: '18/12/2026 – 19/12/2026 · 08:00 – 17:30',
          mapsEmbedUrl: null,
          directionsUrl: 'https://maps.google.com/?q=Trung+tam+Hoi+nghi+Quoc+te+TPHCM',
          travelNotes: [
            {
              id: 'note_1',
              icon: 'car',
              title: 'Bãi đỗ xe & Đón trả khách',
              detail: 'Hầm gửi xe ô tô và xe máy ngay trong khuôn viên trung tâm hội nghị.',
            },
            {
              id: 'note_2',
              icon: 'qr-code',
              title: 'Check-in nhanh tại sảnh',
              detail: 'Quý đại biểu mở mã QR trong email xác nhận để quét tại quầy đón tiếp.',
            },
          ],
          galleryUrls: [],
        },
      },
      {
        id: 'sec_sponsors_main',
        type: 'sponsors',
        anchor: 'tai-tro',
        navLabel: 'Tài trợ',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'surface', align: 'center' },
        data: {
          variant: 'tiered',
          eyebrow: 'ĐỒNG HÀNH CÙNG HỘI NGHỊ',
          heading: 'Đơn vị Tài trợ & Đối tác',
          subheading: 'Trân trọng cảm ơn sự đồng hành của các bệnh viện, hiệp hội và doanh nghiệp y tế.',
          grayscale: false,
          tiers: [
            {
              id: 'stier_diamond',
              tierName: 'Nhà Tài trợ Kim Cương',
              size: 'lg',
              items: [
                { id: 'sp_1', name: 'MedPharma Vietnam', logoUrl: null, websiteUrl: null },
                { id: 'sp_2', name: 'DermaCare Labs', logoUrl: null, websiteUrl: null },
              ],
            },
            {
              id: 'stier_gold',
              tierName: 'Nhà Tài trợ Vàng',
              size: 'md',
              items: [
                { id: 'sp_3', name: 'BioClinic Systems', logoUrl: null, websiteUrl: null },
                { id: 'sp_4', name: 'I-solution Medical', logoUrl: null, websiteUrl: null },
              ],
            },
          ],
        },
      },
      {
        id: 'sec_faq_main',
        type: 'faq',
        anchor: 'hoi-dap',
        navLabel: 'Hỏi đáp',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'surfaceAlt', containerWidth: 'narrow' },
        data: {
          variant: 'accordion',
          eyebrow: 'GIẢI ĐÁP THẮC MẮC',
          heading: 'Câu hỏi thường gặp',
          subheading: 'Những thông tin cần biết về đăng ký, thanh toán PayOS và chứng chỉ CME.',
          items: [
            {
              id: 'faq_1',
              question: 'Sau khi thanh toán PayOS, tôi nhận mã QR check-in bằng cách nào?',
              answer: 'Hệ thống tự động đối soát trong vài giây và gửi email kèm mã QR check-in cá nhân ngay sau khi thanh toán thành công.',
            },
            {
              id: 'faq_2',
              question: 'Điều kiện để được cấp chứng chỉ đào tạo liên tục (CME) là gì?',
              answer: 'Đại biểu chọn gói có CME, điền chính xác học vị/đơn vị công tác và quét QR điểm danh đủ thời lượng các phiên khoa học.',
            },
            {
              id: 'faq_3',
              question: 'Ban Tổ chức có hỗ trợ xuất hóa đơn VAT cho bệnh viện không?',
              answer: 'Có. Quý đại biểu gửi thông tin mã số thuế và email nhận hóa đơn điện tử về Ban Thư ký sau khi hoàn tất lệ phí.',
            },
          ],
        },
      },
      {
        id: 'sec_footer_main',
        type: 'footer',
        anchor: 'lien-he',
        navLabel: '',
        visible: true,
        style: { ...defaultStyle, backgroundType: 'dark', textTone: 'light' },
        data: {
          variant: 'columns',
          organizerName: 'Hội Da liễu Việt Nam — Ban Tổ chức 2026',
          organizerDescription: 'Nền tảng đăng ký trực tuyến, thanh toán PayOS và check-in QR trọn gói.',
          logoUrl: null,
          contactEmail: 'banthuky@hoithao.vn',
          contactPhone: '0901 234 567',
          contactAddress: '11 Lê Hồng Phong, Quận 1, TP. Hồ Chí Minh',
          zaloUrl: null,
          facebookUrl: null,
          websiteUrl: null,
          quickLinks: [
            { id: 'ql_1', label: 'Giới thiệu', href: '#gioi-thieu' },
            { id: 'ql_2', label: 'Chương trình', href: '#chuong-trinh' },
            { id: 'ql_3', label: 'Diễn giả', href: '#dien-gia' },
            { id: 'ql_4', label: 'Đăng ký tham dự', href: '#dang-ky' },
          ],
          copyright: '© 2026 Hội Da liễu Việt Nam. Bảo lưu mọi quyền.',
          showPoweredBy: true,
        },
      },
    ],
  };
}

function buildPrimarySurveyBundle() {
  const survey = {
    id: IDS.survey1,
    quiz_id: '',
    prize_campaign_id: null,
    form_type: 'registration',
    position: 0,
    title: 'Đăng ký Hội nghị Khoa học Da liễu Quốc gia 2026',
    is_anonymous: true,
    thank_you_message: 'Cảm ơn Quý đại biểu đã đăng ký tham dự!',
    banner_url: null,
    accent_color: '#0F4C5C',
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
      itemName: 'Lệ phí Hội nghị Da liễu 2026',
      description: 'Phi hoi nghi Da lieu 2026',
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
      options: ['Đại biểu Hội nghị', 'Hội nghị + Chứng chỉ CME', 'Trọn gói VIP + Gala Dinner'],
      required: true,
      allow_multiple: false,
      is_hall_selector: false,
      show_if: null,
    },
  ];

  return { survey, questions };
}

// ─── Optional Server-Side Mock Hook (when loaded by temporary `next start`) ───
if (process.env.EVENT_LANDING_MOCK_SERVER_HOOK === '1') {
  const realFetch = globalThis.fetch.bind(globalThis);
  const { survey, questions } = buildPrimarySurveyBundle();
  const publishedConfig = buildConferenceLandingConfig(IDS.survey1);
  const publicEventRow = {
    id: IDS.event1,
    name: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
    description: 'Cập nhật phác đồ điều trị lâm sàng, cấp 04 tiết CME và Gala kết nối.',
    event_date: '2026-12-18',
    event_end_date: '2026-12-19',
    venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP. Hồ Chí Minh',
    slug: EVENT_SLUG,
    custom_domain: MAPPED_CUSTOM_HOST,
    landing_enabled: true,
    landing_status: 'published',
    landing_config: publishedConfig,
    landing_published_config: publishedConfig,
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
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url || '';
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return realFetch(input, init);
    }

    if (parsed.pathname.includes('/rest/v1/')) {
      const headers = new Headers(
        init?.headers ?? (typeof input === 'object' && input && 'headers' in input ? input.headers : undefined),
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

const PORT = Number(process.env.EVENT_LANDING_E2E_PORT || 3110);
const BASE = (process.env.EVENT_LANDING_E2E_BASE || `http://localhost:${PORT}`).replace(/\/+$/, '');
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

function parseRgbLuminance(cssColor) {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(cssColor || '');
  if (!m) return null;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => {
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
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`,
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
      EVENT_LANDING_MOCK_SERVER_HOOK: '1',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || 'e2e-mock-service-role-key',
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''}--require ./scripts/test-event-landing-ui.cjs`,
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

// ─── Test 1: Home / ───────────────────────────────────────────────────────────
async function testHome(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    // Check Vietnamese Be Vietnam Pro font loaded/applied
    const fontInfo = await page.evaluate(() => {
      const loadedFamilies = [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family.replace(/['"]/g, ''));
      const bodyFont = getComputedStyle(document.body).fontFamily;
      const h1Font = getComputedStyle(document.querySelector('h1')).fontFamily;
      return { loadedFamilies: [...new Set(loadedFamilies)], bodyFont, h1Font };
    });
    const hasVietnamFont =
      fontInfo.loadedFamilies.some((f) => /be vietnam pro/i.test(f)) ||
      /be vietnam pro/i.test(fontInfo.bodyFont) ||
      /be vietnam pro/i.test(fontInfo.h1Font);
    assert.ok(
      hasVietnamFont,
      `Home /: expected Be Vietnam Pro font, got ${JSON.stringify(fontInfo)}`,
    );

    // Verify updated Event Landing feature cards
    const featuresSection = page.locator('#features');
    await featuresSection.scrollIntoViewIfNeeded();
    await page.getByText('Landing Page kéo thả tự động', { exact: true }).waitFor();
    await page.getByText('Tên miền phụ riêng (Subdomain)', { exact: true }).waitFor();
    await page.getByText('Đăng ký đa hạng vé & PayOS', { exact: true }).waitFor();

    // Return to top for clean full-window desktop screenshot
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, 'Home desktop');
    await saveShot(page, '01-home-desktop.png');

    // Also verify mobile viewport has zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Home mobile');

    assertCleanRun('Home /', errs);
    console.log('✓ Test 1 passed: Home / (Be Vietnam Pro font, Event Landing cards, 0 errors, 0 overflow desktop+mobile)');
  } finally {
    await context.close();
  }
}

// ─── Test 2: Events Hub /admin/events ─────────────────────────────────────────
async function testEventsHub(browser) {
  const { survey } = buildPrimarySurveyBundle();
  const eventsState = [
    {
      id: IDS.event1,
      name: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
      description: 'Cập nhật phác đồ điều trị lâm sàng, cấp 04 tiết CME và Gala kết nối.',
      event_date: '2026-12-18',
      event_end_date: '2026-12-19',
      venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM',
      form_ids: [IDS.survey1],
      primary_survey_id: IDS.survey1,
      slug: EVENT_SLUG,
      custom_domain: 'hoithao.philao.vn',
      landing_enabled: true,
      landing_status: 'published',
      landing_url: `/e/${EVENT_SLUG}`,
      from_name: 'Ban Tổ chức Hội nghị Da liễu',
      from_email: 'banthuky@hoithao.vn',
      reply_to: null,
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-12-01T08:00:00.000Z',
    },
    {
      id: IDS.event2,
      name: 'Workshop Thực hành Thẩm mỹ Nội khoa 2026',
      description: 'Đào tạo thực hành chuyên sâu cho bác sĩ trẻ.',
      event_date: '2026-12-28',
      event_end_date: null,
      venue_name: 'Khách sạn Rex, TP.HCM',
      form_ids: [],
      primary_survey_id: null,
      slug: 'workshop-tham-my-noi-khoa-2026',
      custom_domain: null,
      landing_enabled: true,
      landing_status: 'draft',
      landing_url: '/e/workshop-tham-my-noi-khoa-2026',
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
                accentColor: '#0F4C5C',
              },
              {
                id: IDS.survey2,
                containerId: IDS.survey2,
                title: 'Đăng ký Hội thảo Tim mạch Can thiệp 2026',
                formType: 'registration',
                createdAt: '2026-12-04T08:00:00.000Z',
                responseCount: 0,
                checkinCount: 0,
                questionCount: 4,
                vipCheckinEnabled: false,
                accentColor: '#0284c7',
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
          const slug = 'hoi-thao-tim-mach-2026';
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

    // Verify existing events, Published/Draft badges, Custom Domain badge, and Studio CTA
    await page.getByRole('heading', { name: 'Sự kiện & Landing Page', exact: true }).waitFor();
    await page.getByText('Hội nghị Khoa học Da liễu Quốc gia 2026', { exact: true }).waitFor();
    await page.getByText('Đang xuất bản', { exact: true }).waitFor();
    await page.getByText('Bản nháp', { exact: true }).waitFor();
    await page.getByText('hoithao.philao.vn', { exact: true }).waitFor();

    const designLinks = page.getByRole('link', { name: 'Thiết kế Landing Page' });
    assert.equal(await designLinks.count(), 2);
    assert.equal(await designLinks.first().getAttribute('href'), `/admin/events/${IDS.event1}/landing`);

    await assertNoHorizontalOverflow(page, 'Admin Events desktop');
    await saveShot(page, '02-admin-events-desktop.png');

    // Test event creation flow
    await page.getByPlaceholder('VD: Hội nghị Khoa học Da liễu Thường niên 2026').fill('Hội thảo Tim mạch Can thiệp 2026');
    await page.getByPlaceholder('VD: Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM').fill('Bệnh viện Chợ Rẫy, TP.HCM');
    await page.getByRole('button', { name: /Gala Dinner & Vinh danh/ }).click();
    await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();

    await page.getByRole('link', { name: /Mở trình thiết kế Landing Page/ }).waitFor();
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].name, 'Hội thảo Tim mạch Can thiệp 2026');
    assert.equal(createdPayloads[0].template_preset, 'gala-awards');
    assert.equal(createdPayloads[0].auto_create_form, true);
    await page.getByRole('heading', { name: 'Hội thảo Tim mạch Can thiệp 2026' }).waitFor();

    assertCleanRun('Events Hub /admin/events', errs);
    console.log('✓ Test 2 passed: Events Hub /admin/events (list, Published/Draft badges, custom domain, Thiết kế Landing Page CTA, creation flow)');
  } finally {
    await context.close();
  }
}

// ─── Test 3: Drag-and-Drop Landing Studio /admin/events/[id]/landing ─────────
async function testLandingStudio(browser) {
  const { survey, questions } = buildPrimarySurveyBundle();
  let serverDraftConfig = buildConferenceLandingConfig(IDS.survey1);
  let serverPublishedConfig = null;
  let serverUpdatedAt = '2026-12-04T09:00:00.000Z';
  const eventMeta = {
    id: IDS.event1,
    name: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
    description: 'Cập nhật phác đồ điều trị lâm sàng, cấp 04 tiết CME.',
    event_date: '2026-12-18',
    event_end_date: '2026-12-19',
    venue_name: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM',
    form_ids: [IDS.survey1],
    primary_survey_id: IDS.survey1,
    slug: EVENT_SLUG,
    custom_domain: null,
    landing_enabled: true,
    landing_status: 'draft',
    landing_published_at: null,
    landing_updated_at: serverUpdatedAt,
  };
  const surveysSummary = [
    {
      id: IDS.survey1,
      title: survey.title,
      formType: 'registration',
      isClosed: false,
      closeAt: null,
      paymentEnabled: true,
      paymentAmount: 500000,
      paymentItemName: 'Lệ phí Hội nghị Da liễu 2026',
      pricingMode: 'by_choice',
      tierQuestionId: IDS.qTier,
    },
  ];
  const patchPayloads = [];
  const verifyPayloads = [];

  function buildAdminPayload() {
    return {
      ok: true,
      event: { ...eventMeta },
      draftConfig: structuredClone(serverDraftConfig),
      publishedConfig: serverPublishedConfig ? structuredClone(serverPublishedConfig) : null,
      hasUnpublishedChanges:
        eventMeta.landing_status !== 'published' ||
        !serverPublishedConfig ||
        JSON.stringify(serverDraftConfig) !== JSON.stringify(serverPublishedConfig),
      previewToken: '1999999999.mock-preview-sig',
      previewUrl: `${BASE}/e/${eventMeta.slug}?preview=1999999999.mock-preview-sig`,
      publicUrl: eventMeta.custom_domain
        ? `https://${eventMeta.custom_domain}`
        : `${BASE}/e/${eventMeta.slug}`,
      surveys: surveysSummary,
    };
  }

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

      if (url.pathname === `/api/admin/events/${IDS.event1}/landing`) {
        if (req.method() === 'GET') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(buildAdminPayload()),
          });
        }
        if (req.method() === 'PATCH') {
          const body = req.postDataJSON();
          patchPayloads.push(body);
          serverUpdatedAt = new Date(Date.now() + patchPayloads.length * 1000).toISOString();
          eventMeta.landing_updated_at = serverUpdatedAt;
          if (body.config) serverDraftConfig = body.config;
          if (body.slug !== undefined) eventMeta.slug = body.slug;
          if (body.custom_domain !== undefined) eventMeta.custom_domain = body.custom_domain;
          if (body.primary_survey_id !== undefined) eventMeta.primary_survey_id = body.primary_survey_id;
          if (body.landing_enabled !== undefined) eventMeta.landing_enabled = body.landing_enabled;
          if (body.action === 'publish') {
            eventMeta.landing_status = 'published';
            eventMeta.landing_published_at = serverUpdatedAt;
            serverPublishedConfig = structuredClone(serverDraftConfig);
          } else if (body.action === 'unpublish') {
            eventMeta.landing_status = 'draft';
          }
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(buildAdminPayload()),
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
            published: eventMeta.landing_status === 'published',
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

      if (url.hostname.includes('google.com') && url.pathname.includes('/maps')) {
        return route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body style="margin:0;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-family:sans-serif;color:#334155">Bản đồ hội trường (Mock)</body></html>',
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    await page.goto(`${BASE}/admin/events/${IDS.event1}/landing`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-lp-root]').waitFor();

    // 1. Verify Admin sidebar is collapsed (full-viewport 3-pane studio!)
    assert.equal(
      await page.getByRole('link', { name: 'Quản lý form', exact: true }).count(),
      0,
      'Admin sidebar should be collapsed in Landing Studio',
    );
    assert.equal(
      await page.getByRole('link', { name: 'Phân quyền', exact: true }).count(),
      0,
      'Admin sidebar should be collapsed in Landing Studio',
    );
    const studioLayout = await page.evaluate(() => {
      const leftRail = document.querySelector('[role="tablist"][aria-label="Công cụ thiết kế"]')?.closest('aside');
      const workspace = leftRail?.parentElement;
      const directAsides = workspace
        ? [...workspace.children].filter((el) => el.tagName === 'ASIDE' && el.getBoundingClientRect().width > 0)
        : [];
      const mainCanvas = workspace?.querySelector(':scope > main');
      return {
        leftW: leftRail ? Math.round(leftRail.getBoundingClientRect().width) : 0,
        leftX: leftRail ? Math.round(leftRail.getBoundingClientRect().x) : -1,
        rightW: directAsides[1] ? Math.round(directAsides[1].getBoundingClientRect().width) : 0,
        mainW: mainCanvas ? Math.round(mainCanvas.getBoundingClientRect().width) : 0,
        fullHeightRails: directAsides.length,
      };
    });
    assert.equal(studioLayout.leftX, 0, 'Left Studio rail should start flush at x=0 (admin sidebar collapsed)');
    assert.equal(studioLayout.leftW, 280, 'Left Studio rail should be 280px wide');
    assert.equal(studioLayout.rightW, 340, 'Right Studio Inspector rail should be 340px wide');
    assert.equal(studioLayout.fullHeightRails, 2, 'Studio workspace should have 2 direct side rails (Left Layers + Right Inspector)');
    assert.ok(studioLayout.mainW >= 780, `Center canvas should span remaining viewport, got ${studioLayout.mainW}px`);

    // Verify Studio canvas Navbar never clips Brand or CTA inside ~780px 3-pane desktop canvas
    const navClipCheck = await page.evaluate(() => {
      const root = document.querySelector('[data-lp-root]');
      const header = root?.querySelector('header');
      if (!root || !header) return { ok: true };
      const rootRect = root.getBoundingClientRect();
      const brand = header.querySelector('a');
      const brandRect = brand ? brand.getBoundingClientRect() : null;
      const cta = [...header.querySelectorAll('a')].find((a) =>
        (a.textContent || '').includes('Đăng ký ngay'),
      );
      const ctaRect = cta ? cta.getBoundingClientRect() : null;
      return {
        rootRight: Math.round(rootRect.right),
        brandWidth: brandRect ? Math.round(brandRect.width) : 0,
        ctaVisible: ctaRect ? ctaRect.width > 40 : false,
        ctaRight: ctaRect ? Math.round(ctaRect.right) : 0,
        headerOverflow: header.scrollWidth > header.clientWidth + 2,
      };
    });
    assert.ok(
      navClipCheck.brandWidth >= 80,
      `Studio canvas Navbar brand should not be crushed (width=${navClipCheck.brandWidth}px)`,
    );
    assert.ok(
      !navClipCheck.ctaVisible || navClipCheck.ctaRight <= navClipCheck.rootRight + 2,
      `Studio canvas Navbar CTA must not clip past canvas right edge (ctaRight=${navClipCheck.ctaRight}, rootRight=${navClipCheck.rootRight})`,
    );
    assert.equal(navClipCheck.headerOverflow, false, 'Studio canvas Navbar must not overflow horizontally');

    // Capture crisp initial Studio screenshot (light medical-cme preset)
    await saveShot(page, '03-landing-studio-desktop.png');

    // 2. Click a section on canvas -> Inspector updates -> edit Hero headline -> live canvas updates
    await page.locator('[data-lp-section-id="sec_highlights_main"]').click({ position: { x: 40, y: 40 } });
    await page.getByText('Số liệu & Điểm nhấn', { exact: true }).first().waitFor();
    await page.locator('[data-lp-section-id="sec_hero_main"]').click({ position: { x: 40, y: 40 } });

    const headlineInput = page.getByLabel('Tiêu đề chính (Headline)');
    await headlineInput.waitFor();
    const updatedHeadline = 'Hội nghị Khoa học Da liễu Quốc gia 2026 — Chuyên đề CME';
    await headlineInput.fill(updatedHeadline);
    await headlineInput.blur();

    await page.waitForFunction(
      (expected) => {
        const h1 = document.querySelector('[data-lp-section-id="sec_hero_main"] h1');
        return Boolean(h1 && h1.textContent && h1.textContent.includes(expected));
      },
      updatedHeadline,
    );

    // Wait for debounced autosave (1.2s) and verify save_draft payload
    await page.waitForFunction(
      () => true,
    );
    await page.waitForTimeout(1600);
    const draftSaves = patchPayloads.filter((p) => p.action === 'save_draft');
    assert.ok(draftSaves.length >= 1, 'Expected debounced autosave save_draft PATCH after Hero edit');
    const latestDraftHero = draftSaves[draftSaves.length - 1].config.sections.find((s) => s.id === 'sec_hero_main');
    assert.equal(latestDraftHero.data.headline, updatedHeadline);
    assert.ok(draftSaves[draftSaves.length - 1].expected_updated_at, 'Autosave should include expected_updated_at');

    // 3. Reorder sections via Drag-and-Drop AND Move Up/Down button
    const getCanvasSectionOrder = () =>
      page.locator('[data-lp-root] [data-lp-section-id]').evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-lp-section-id')),
      );

    const orderBefore = await getCanvasSectionOrder();
    assert.deepEqual(orderBefore.slice(0, 3), [
      'sec_hero_main',
      'sec_highlights_main',
      'sec_about_main',
    ]);

    const dragHandleHighlights = page.getByRole('button', { name: 'Kéo để sắp xếp Điểm nhấn', exact: true });
    const dragHandleAbout = page.getByRole('button', { name: 'Kéo để sắp xếp Giới thiệu', exact: true });
    const boxFrom = await dragHandleHighlights.boundingBox();
    const boxTo = await dragHandleAbout.boundingBox();
    assert.ok(boxFrom && boxTo, 'Sortable drag handles must have bounding boxes');

    await page.mouse.move(boxFrom.x + boxFrom.width / 2, boxFrom.y + boxFrom.height / 2);
    await page.mouse.down();
    await page.mouse.move(boxFrom.x + boxFrom.width / 2, boxFrom.y + boxFrom.height / 2 + 8, { steps: 3 });
    await page.waitForTimeout(80);
    await page.mouse.move(boxTo.x + boxTo.width / 2, boxTo.y + boxTo.height / 2 + 12, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(300);

    const orderAfterDnd = await getCanvasSectionOrder();
    assert.deepEqual(
      orderAfterDnd.slice(0, 3),
      ['sec_hero_main', 'sec_about_main', 'sec_highlights_main'],
      'Drag-and-drop in Layers panel should reorder sections in live canvas',
    );

    // Move Up button should move Điểm nhấn back above Giới thiệu
    await page.getByRole('button', { name: /Điểm nhấn/ }).first().click();
    await page.getByRole('button', { name: 'Di chuyển Điểm nhấn lên', exact: true }).click();
    await page.waitForTimeout(200);
    const orderAfterMoveUp = await getCanvasSectionOrder();
    assert.deepEqual(
      orderAfterMoveUp.slice(0, 3),
      ['sec_hero_main', 'sec_highlights_main', 'sec_about_main'],
      'Move Up button should reorder sections back',
    );

    // 4. Open "+ Thêm khối module" Block Catalog Modal -> add countdown block -> verify count increments
    const countBeforeAdd = orderAfterMoveUp.length;
    await page.getByRole('button', { name: 'Thêm khối module' }).click();
    await page.getByRole('heading', { name: 'Thêm khối module vào Landing Page' }).waitFor();
    await page.getByPlaceholder(/Tìm khối:/).fill('đếm ngược');
    await page.getByRole('button', { name: /Đồng hồ Đếm ngược|Đếm ngược/ }).first().click();
    await page.waitForTimeout(250);

    const orderAfterAdd = await getCanvasSectionOrder();
    assert.equal(
      orderAfterAdd.length,
      countBeforeAdd + 1,
      `Adding Countdown block should increment section count from ${countBeforeAdd} to ${countBeforeAdd + 1}`,
    );

    // 5. Switch Theme Preset to gala-awards (dark mode) & verify ZERO globals.css light-text clobbering
    await page.getByRole('tab', { name: 'Giao diện' }).click();
    const galaCard = page.locator('div').filter({ hasText: 'Gala Dinner & Vinh danh' }).filter({ has: page.getByRole('button', { name: 'Áp dụng màu & font' }) }).last();
    await galaCard.getByRole('button', { name: 'Áp dụng màu & font' }).click();
    await page.waitForTimeout(300);

    const darkAudit = await page.evaluate(() => {
      const root = document.querySelector('[data-lp-root]');
      const mode = root?.getAttribute('data-lp-mode');
      const rootBg = root ? getComputedStyle(root).backgroundColor : '';
      const h1 = root?.querySelector('h1');
      const h1Color = h1 ? getComputedStyle(h1).color : '';
      const h2 = root?.querySelector('#diem-nhan h2');
      const h2Color = h2 ? getComputedStyle(h2).color : '';

      // Explicitly test that `.text-white` inside [data-lp-root] is NOT clobbered to dark #0b2436
      const probe = document.createElement('span');
      probe.className = 'text-white';
      probe.textContent = 'probe';
      root?.appendChild(probe);
      const probeColor = getComputedStyle(probe).color;
      probe.remove();

      return { mode, rootBg, h1Color, h2Color, probeColor };
    });

    assert.equal(darkAudit.mode, 'dark', 'gala-awards preset should set data-lp-mode="dark"');
    const bgLum = parseRgbLuminance(darkAudit.rootBg);
    const h1Lum = parseRgbLuminance(darkAudit.h1Color);
    const h2Lum = parseRgbLuminance(darkAudit.h2Color);
    assert.ok(bgLum !== null && bgLum < 0.05, `Expected dark background on gala-awards, got ${darkAudit.rootBg}`);
    assert.ok(h1Lum !== null && h1Lum > 0.6, `Hero h1 text should remain light on dark theme, got ${darkAudit.h1Color}`);
    assert.ok(h2Lum !== null && h2Lum > 0.6, `Section h2 text should remain light on dark theme, got ${darkAudit.h2Color}`);
    assert.equal(
      darkAudit.probeColor,
      'rgb(255, 255, 255)',
      `globals.css must NOT clobber .text-white inside [data-lp-root] (got ${darkAudit.probeColor})`,
    );

    // Capture Studio in gala-awards dark mode (dismiss transient toast if overlapping top bar)
    const toastClose = page.locator('[data-sonner-toast] button').first();
    if (await toastClose.isVisible().catch(() => false)) {
      await toastClose.click().catch(() => undefined);
      await page.waitForTimeout(200);
    }
    await page.locator('[data-lp-section-id="sec_hero_main"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await saveShot(page, '04-landing-studio-gala-dark.png');

    // 6. Switch Viewport: Desktop -> Tablet (768px) -> Mobile (390px) -> Desktop
    await page.locator('button[title="Tablet (768px)"]').click();
    await page.getByText('Tablet · 768px', { exact: true }).waitFor();
    await page.waitForTimeout(260);
    const tabletFrameW = await page.locator('[data-lp-root]').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(tabletFrameW >= 740 && tabletFrameW <= 775, `Expected ~768px tablet canvas, got ${tabletFrameW}px`);

    await page.locator('button[title="Điện thoại (390px)"]').click();
    await page.getByText('Điện thoại · 390px', { exact: true }).waitFor();
    await page.waitForTimeout(260);
    const mobileFrameW = await page.locator('[data-lp-root]').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(mobileFrameW >= 370 && mobileFrameW <= 395, `Expected ~390px mobile canvas, got ${mobileFrameW}px`);

    await page.locator('button[title="Máy tính (100%)"]').click();
    await page.waitForTimeout(260);
    const desktopFrameW = await page.locator('[data-lp-root]').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(desktopFrameW > 768, `Expected desktop canvas width > 768px, got ${desktopFrameW}px`);

    // 7. Undo (Ctrl+Z) & Redo (Ctrl+Shift+Z)
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    assert.equal(
      await page.locator('[data-lp-root]').getAttribute('data-lp-mode'),
      'light',
      'Ctrl+Z should undo gala-awards back to light medical-cme preset',
    );
    await page.keyboard.press('Control+Shift+Z');
    await page.waitForTimeout(200);
    assert.equal(
      await page.locator('[data-lp-root]').getAttribute('data-lp-mode'),
      'dark',
      'Ctrl+Shift+Z should redo gala-awards dark preset',
    );
    // Restore light preset for subsequent publish check
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-lp-root]').getAttribute('data-lp-mode'), 'light');

    // 8. Open Cài đặt (Settings & Domain) tab -> enter hoithao.philao.vn -> verify DNS guide & verify-domain flow
    await page.getByRole('tab', { name: 'Cài đặt' }).click();
    const domainInput = page.getByPlaceholder('hoithao.tenmien.vn');
    await domainInput.waitFor();
    await domainInput.fill('hoithao.philao.vn');
    await page.getByText('CNAME · hoithao', { exact: true }).waitFor();
    await page.getByText('cname.vercel-dns.com', { exact: true }).waitFor();

    await page.getByRole('button', { name: 'Kiểm tra DNS ngay' }).click();
    await page.getByText('DNS cho hoithao.philao.vn đã trỏ hợp lệ về Vercel.', { exact: true }).first().waitFor();
    assert.equal(verifyPayloads.length, 1);
    assert.equal(verifyPayloads[0].domain, 'hoithao.philao.vn');
    assert.ok(
      patchPayloads.some((p) => p.custom_domain === 'hoithao.philao.vn'),
      'Verifying unsaved custom domain should PATCH custom_domain first',
    );

    // 9. Explicit Publish -> verify PATCH action: "publish" payload and live badge
    await page.getByRole('button', { name: 'Xuất bản', exact: true }).click();
    await page.getByText('Đã xuất bản', { exact: true }).first().waitFor();
    const publishCalls = patchPayloads.filter((p) => p.action === 'publish');
    assert.equal(publishCalls.length, 1, 'Expected exactly 1 publish PATCH');
    assert.equal(publishCalls[0].config.sections.length, countBeforeAdd + 1);
    assert.ok(publishCalls[0].expected_updated_at, 'Publish PATCH should include expected_updated_at');

    assertCleanRun('Landing Studio /admin/events/[id]/landing', errs);
    console.log(
      `✓ Test 3 passed: Landing Studio (collapsed sidebar, canvas->inspector headline edit, DnD + Move Up reorder, Block Catalog +1, gala-awards dark mode contrast, Desktop/Tablet/Mobile viewport, Ctrl+Z/Ctrl+Shift+Z, Settings/DNS verify, save_draft=${draftSaves.length} + publish=1)`,
    );
  } finally {
    await context.close();
  }
}

// ─── Test 4: Public Event Landing /e/[slug] + Custom Domain Proxy ─────────────
async function testPublicEventLandingAndProxy(browser) {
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
            responseId: IDS.passPending,
            checkoutUrl: 'https://pay.payos.vn/web/mock-e2e-order',
            paymentRequired: true,
          }),
        });
      }

      if (url.hostname === 'pay.payos.vn') {
        return route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html lang="vi"><body><h1>Mock PayOS Checkout</h1><p>Đơn hàng thử nghiệm thành công.</p></body></html>',
        });
      }

      if (url.hostname.includes('google.com') && url.pathname.includes('/maps')) {
        return route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body style="margin:0;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-family:sans-serif;color:#334155">Bản đồ hội trường (Mock)</body></html>',
        });
      }

      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    // A. Custom-domain host routing via src/proxy.ts: unmapped domain -> /e/domain-not-found
    const unmappedRes = await page.goto(`http://${UNMAPPED_CUSTOM_HOST}:${PORT}/`, {
      waitUntil: 'networkidle',
    });
    assert.ok(unmappedRes && unmappedRes.status() === 200, 'Unmapped custom domain should rewrite cleanly to /e/domain-not-found');
    await page.getByRole('heading', { name: 'Trang sự kiện chưa được xuất bản' }).waitFor();
    assert.equal(await page.locator('#home-root').count(), 0, 'Unmapped custom domain must never render platform homepage');

    // B. Custom-domain admin isolation: /admin on custom domain must NOT render admin UI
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
          res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body }));
        },
      );
      req.on('error', reject);
      req.end();
    });
    const isolatedCleanly =
      adminIsolationRes.status === 307 ||
      (adminIsolationRes.status === 200 &&
        adminIsolationRes.body.includes('Trang sự kiện chưa được xuất bản'));
    assert.ok(
      isolatedCleanly,
      `Custom domain /admin should redirect (307) or rewrite to domain-not-found, got status ${adminIsolationRes.status}`,
    );

    // C. Public Event Landing Page /e/[slug]
    const publicRes = await page.goto(`${BASE}/e/${EVENT_SLUG}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      publicRes?.status(),
      200,
      `Expected HTTP 200 on /e/${EVENT_SLUG}. Ensure server runs with EVENT_LANDING_MOCK_SERVER_HOOK=1 (or use EVENT_LANDING_E2E_SPAWN=1).`,
    );

    // Verify all 11 conference sections rendered
    await page.locator('[data-lp-root]').waitFor();
    await page.locator('#gioi-thieu-chung h1').waitFor();
    await page.locator('#diem-nhan').waitFor();
    await page.locator('#gioi-thieu').waitFor();
    await page.locator('#chuong-trinh').waitFor();
    await page.locator('#dien-gia').waitFor();
    await page.locator('#goi-phi').waitFor();
    await page.locator('#dang-ky').waitFor();
    await page.locator('#dia-diem').waitFor();
    await page.locator('#tai-tro').waitFor();
    await page.locator('#hoi-dap').waitFor();
    await page.locator('#lien-he').waitFor();

    await assertNoHorizontalOverflow(page, 'Public Event Landing desktop');
    await saveShot(page, '05-public-landing-hero-desktop.png');

    // D. Agenda tabs switching days
    await page.locator('#chuong-trinh').scrollIntoViewIfNeeded();
    await page.getByText('Phiên Toàn thể: Bước tiến mới trong điều trị bệnh da miễn dịch').waitFor();
    await page.getByRole('tab', { name: /Ngày 2/ }).click();
    await page.getByText('Workshop thực hành Laser & Thẩm mỹ nội khoa an toàn').waitFor();
    assert.equal(
      await page.getByText('Phiên Toàn thể: Bước tiến mới trong điều trị bệnh da miễn dịch').count(),
      0,
      'Switching to Day 2 should hide Day 1 items',
    );

    // E. Speakers opening Bio modal
    await page.locator('#dien-gia').scrollIntoViewIfNeeded();
    await page.locator('#dien-gia').getByRole('button', { name: 'Xem tiểu sử' }).first().click();
    const bioModalClose = page.getByRole('button', { name: 'Đóng thông tin diễn giả' });
    await bioModalClose.waitFor();
    await page.getByText('Tiểu sử chuyên môn', { exact: true }).waitFor();
    await bioModalClose.click();
    assert.equal(await page.getByText('Tiểu sử chuyên môn', { exact: true }).count(), 0);

    // F. Venue map iframe & Sponsors present
    await page.locator('#dia-diem').scrollIntoViewIfNeeded();
    assert.ok(await page.locator('#dia-diem iframe[title^="Bản đồ"]').count() >= 1, 'Venue map iframe should render');
    await page.locator('#tai-tro').scrollIntoViewIfNeeded();
    await page.getByText('MedPharma Vietnam', { exact: true }).waitFor();

    // G. FAQ accordion expanding
    await page.locator('#hoi-dap').scrollIntoViewIfNeeded();
    const faqButtons = page.locator('#hoi-dap button[aria-expanded]');
    assert.equal(await faqButtons.nth(0).getAttribute('aria-expanded'), 'true');
    assert.equal(await faqButtons.nth(1).getAttribute('aria-expanded'), 'false');
    await faqButtons.nth(1).click();
    assert.equal(await faqButtons.nth(1).getAttribute('aria-expanded'), 'true');

    // H. Tickets clicking CTA -> scrolls to #dang-ky & pre-selects option in embedded Registration form
    await page.locator('#goi-phi').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Đăng ký gói CME' }).click();
    await page.waitForTimeout(350);

    // Verify Ticket Intent banner & pre-selected option + resolved PayOS fee (900.000đ)
    await page.locator('#dang-ky').getByText('Hội nghị + Chứng chỉ CME', { exact: false }).first().waitFor();
    await page.locator('#dang-ky').getByText('Gói đã chọn:', { exact: false }).waitFor();
    await page.locator('#dang-ky').getByText(/900\.000/).first().waitFor();

    await page.locator('#dang-ky').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await saveShot(page, '06-public-landing-registration-desktop.png');

    // I. Mobile viewport check (390×844) before submitting away from page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, 'Public Event Landing mobile');
    await saveShot(page, '07-public-landing-mobile.png');

    // Restore desktop and submit embedded Registration + PayOS
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#dang-ky').scrollIntoViewIfNeeded();
    const regSection = page.locator('#dang-ky');
    const textInputs = regSection.locator('input[type="text"]');
    await textInputs.nth(0).fill('BS Nguyễn Thị Hồng Nhung');
    await textInputs.nth(1).fill('nhung.bs@hospital.test');
    await regSection.locator('input[type="tel"]').fill('0912345678');

    await Promise.all([
      page.waitForURL('https://pay.payos.vn/web/mock-e2e-order', { timeout: 10_000 }),
      regSection.getByRole('button', { name: 'Tiếp tục thanh toán' }).click(),
    ]);

    assert.equal(payosRequests.length, 1, 'Expected 1 POST /api/payos/create-payment');
    assert.equal(payosRequests[0].surveyId, IDS.survey1);
    assert.equal(payosRequests[0].eventSlug, EVENT_SLUG, 'PayOS payload must include eventSlug');
    assert.equal(payosRequests[0].email, 'nhung.bs@hospital.test');
    assert.equal(payosRequests[0].answers[IDS.qTier], 1, 'Pre-selected CME ticket option index 1 should be submitted');

    // J. Mapped custom domain routing via src/proxy.ts (http://hoithao.localhost:3110/)
    const mappedRes = await page.goto(`http://${MAPPED_CUSTOM_HOST}:${PORT}/`, {
      waitUntil: 'networkidle',
    });
    assert.equal(mappedRes?.status(), 200, 'Mapped custom domain should rewrite to /e/[slug] and return 200');
    await page.locator('#gioi-thieu-chung h1').waitFor();
    const canonicalHref = await page.locator('link[rel="canonical"]').getAttribute('href');
    assert.equal(canonicalHref, `https://${MAPPED_CUSTOM_HOST}`, 'Custom domain canonical tag should use custom domain');
    await assertNoHorizontalOverflow(page, 'Mapped Custom Domain desktop');

    assertCleanRun('Public Event Landing & Proxy', errs);
    console.log(
      '✓ Test 4 passed: Public Event Landing /e/[slug] + src/proxy.ts (unmapped->domain-not-found, mapped->/e/[slug], /admin isolation, all 11 blocks, Agenda days, Speaker Bio modal, Ticket->#dang-ky prefill, PayOS eventSlug submit, 0 errors, 0 overflow desktop+mobile)',
    );
  } finally {
    await context.close();
  }
}

// ─── Test 5: Check-in Pass /checkin/[id] ──────────────────────────────────────
async function testCheckinPass(browser) {
  const paidPass = {
    id: IDS.passPaid,
    surveyId: IDS.survey1,
    surveyTitle: 'Đăng ký Hội nghị Khoa học Da liễu Quốc gia 2026',
    submittedAt: '2026-12-01T08:30:00.000Z',
    guestName: 'TS.BS Nguyễn Minh Châu',
    hasHallSelector: true,
    assignedHall: 'Hội trường A',
    checkedIn: true,
    checkedInAt: '2026-12-18T07:55:00.000Z',
    sessions: [
      {
        id: 'conference',
        name: 'Hội thảo Khoa học',
        venue: 'Hội trường A · Tầng 2',
        eligible: true,
        checkedIn: true,
        checkedInAt: '2026-12-18T07:55:00.000Z',
      },
      {
        id: 'gala',
        name: 'Gala Dinner',
        venue: 'Grand Ballroom · Tầng 5',
        eligible: true,
        checkedIn: false,
        checkedInAt: null,
      },
    ],
    qrStyle: null,
    paymentStatus: 'paid',
    paymentAmount: 900000,
    paymentCheckoutUrl: null,
    theme: {
      conferenceName: 'Hội nghị Khoa học Da liễu Quốc gia 2026',
      date: '18/12/2026 – 19/12/2026',
      venue: 'Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM',
      organizer: 'Hội Da liễu Việt Nam',
      accentColor: '#0F4C5C',
    },
  };

  const pendingPass = {
    ...paidPass,
    id: IDS.passPending,
    guestName: 'BS Trần Quốc Bảo',
    checkedIn: false,
    checkedInAt: null,
    sessions: [],
    paymentStatus: 'pending',
    paymentAmount: 900000,
    paymentCheckoutUrl: 'https://pay.payos.vn/web/retry-900k',
  };

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === `/api/public/checkin-pass/${IDS.passPaid}`) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, pass: paidPass }),
        });
      }
      if (url.pathname === `/api/public/checkin-pass/${IDS.passPending}`) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, pass: pendingPass }),
        });
      }
      if (isLocalAppOrigin(url)) return route.continue();
      return route.abort();
    });

    const page = await context.newPage();
    const errs = attachErrorListeners(page);

    // Paid pass with tracking query params (?fbclid=test&utm_source=zalo)
    await page.goto(`${BASE}/checkin/${IDS.passPaid}?fbclid=test&utm_source=zalo`, {
      waitUntil: 'networkidle',
    });
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('heading', { name: 'TS.BS Nguyễn Minh Châu' }).waitFor();
    await page.getByText('Hội trường A', { exact: true }).waitFor();
    await page.getByText('Hội thảo Khoa học', { exact: true }).waitFor();
    await page.getByText('Gala Dinner', { exact: true }).waitFor();
    await page.getByText('Có đăng ký', { exact: true }).waitFor();

    // Verify canonical QR URL ignores ?fbclid=test
    const qrImg = page.getByAltText('Mã QR check-in');
    await qrImg.waitFor();
    const qrSrc = await qrImg.getAttribute('src');
    assert.ok(qrSrc, 'QR image must have src');
    const qrDataParam = new URL(qrSrc, BASE).searchParams.get('data') || '';
    assert.ok(
      qrDataParam.endsWith(`/checkin/${IDS.passPaid}`),
      `Canonical QR should end with /checkin/${IDS.passPaid}, got: ${qrDataParam}`,
    );
    assert.equal(qrDataParam.includes('fbclid'), false, 'Canonical QR must strip fbclid');
    assert.equal(qrDataParam.includes('utm_source'), false, 'Canonical QR must strip utm_source');
    const qrLoaded = await qrImg.evaluate((img) => img.complete && img.naturalWidth > 0);
    assert.equal(qrLoaded, true, 'Real /api/qr PNG must render cleanly');

    await assertNoHorizontalOverflow(page, 'Check-in Pass paid desktop');
    await saveShot(page, '08-checkin-pass-paid-desktop.png');

    // Pending PayOS payment state
    await page.goto(`${BASE}/checkin/${IDS.passPending}?fbclid=test`, {
      waitUntil: 'networkidle',
    });
    await page.getByRole('heading', { name: 'Đăng ký chưa hoàn tất thanh toán' }).waitFor();
    await page.getByText('BS Trần Quốc Bảo', { exact: true }).waitFor();
    const retryLink = page.getByRole('link', { name: /Tiếp tục thanh toán PayOS/ });
    await retryLink.waitFor();
    assert.equal(await retryLink.getAttribute('href'), 'https://pay.payos.vn/web/retry-900k');
    assert.equal(await page.getByAltText('Mã QR check-in').count(), 0, 'Pending pass must not display QR code');

    await assertNoHorizontalOverflow(page, 'Check-in Pass pending desktop');
    await saveShot(page, '09-checkin-pass-pending-desktop.png');

    // Mobile overflow check on Check-in Pass
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Check-in Pass pending mobile');

    assertCleanRun('Check-in Pass /checkin/[id]', errs);
    console.log('✓ Test 5 passed: Check-in Pass /checkin/[id] (guest name, hall, session badges, canonical QR stripping ?fbclid=test, pending PayOS retry CTA)');
  } finally {
    await context.close();
  }
}

// ─── Main Entrypoint ──────────────────────────────────────────────────────────
(async () => {
  let serverProc = null;
  let browser = null;
  const shouldSpawn = process.env.EVENT_LANDING_E2E_SPAWN === '1';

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

    await testHome(browser);
    await testEventsHub(browser);
    await testLandingStudio(browser);
    await testPublicEventLandingAndProxy(browser);
    await testCheckinPass(browser);

    console.log(
      `\nALL EVENT LANDING E2E UI CHECKS PASSED (5/5 suites).${
        SCREENSHOT_DIR ? ` Screenshots saved in: ${SCREENSHOT_DIR}` : ''
      }`,
    );
  } catch (error) {
    console.error('\nEVENT LANDING E2E UI FAILED:', error);
    if (serverProc?.logs?.length) {
      console.error('Server logs (tail):\n', serverProc.logs.join('').slice(-2500));
    }
    process.exitCode = 1;
  } finally {
    await browser?.close();
    stopChildServer(serverProc?.child);
  }
})();
