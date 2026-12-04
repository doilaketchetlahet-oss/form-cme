import { getLandingPreset } from "./presets";
import type {
  AboutSection,
  AgendaSection,
  CountdownSection,
  CtaBannerSection,
  CustomBlockSection,
  FaqSection,
  FooterSection,
  GallerySection,
  HeroSection,
  HighlightsSection,
  LandingConfig,
  LandingPresetId,
  LandingSection,
  LandingSectionType,
  LandingSeedInput,
  RegistrationSection,
  SectionStyle,
  SpeakersSection,
  SponsorsSection,
  TicketsSection,
  VenueSection,
} from "./types";

let fallbackCounter = 0;

export function createItemId(prefix = "item"): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  fallbackCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createSectionId(type: LandingSectionType): string {
  return createItemId(`sec_${type}`);
}

export const DEFAULT_SECTION_STYLE: SectionStyle = {
  backgroundType: "inherit",
  paddingY: "lg",
  containerWidth: "default",
  align: "left",
  animation: "fade-up",
  textTone: "auto",
  overlayOpacity: 55,
};

function formatVietnameseDate(isoDate?: string | null): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate.trim();
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

function buildDateRangeLabel(start?: string | null, end?: string | null): string {
  const s = formatVietnameseDate(start);
  const e = formatVietnameseDate(end);
  if (s && e && s !== e) return `${s} – ${e}`;
  if (s) return s;
  return "Sẽ thông báo chính thức";
}

function buildCountdownIso(start?: string | null): string | null {
  if (!start) return null;
  const trimmed = start.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    // 08:00 Vietnam time (+07:00) on event day
    return `${trimmed}T08:00:00+07:00`;
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

export function createDefaultSection<T extends LandingSectionType>(
  type: T,
  seed?: Partial<LandingSeedInput>,
): Extract<LandingSection, { type: T }> {
  const eventName = seed?.name?.trim() || "Hội nghị Khoa học Thường niên 2026";
  const description =
    seed?.description?.trim() ||
    "Cập nhật tiến bộ chuyên môn mới nhất cùng các chuyên gia đầu ngành, kết nối học thuật và cấp chứng chỉ đào tạo liên tục (CME).";
  const dateLabel = buildDateRangeLabel(seed?.eventDate, seed?.eventEndDate);
  const venueName = seed?.venueName?.trim() || "Trung tâm Hội nghị Quốc tế, TP. Hồ Chí Minh";
  const countdownIso = buildCountdownIso(seed?.eventDate);
  const organizer = seed?.organizerName?.trim() || `Ban Tổ chức ${eventName}`;
  const contactEmail = seed?.contactEmail?.trim() || "banthuky@hoithao.vn";
  const preset = getLandingPreset(seed?.presetId);
  const isDark = preset.theme.mode === "dark";

  switch (type) {
    case "hero": {
      const section: HeroSection = {
        id: createSectionId("hero"),
        type: "hero",
        anchor: "gioi-thieu-chung",
        navLabel: "",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: isDark ? "gradient" : "primary",
          gradientFrom: isDark ? preset.theme.colors.background : preset.theme.colors.primary,
          gradientTo: isDark ? preset.theme.colors.surfaceAlt : "#0B3240",
          textTone: "light",
          paddingY: "xl",
          containerWidth: "wide",
          animation: "none",
        },
        data: {
          variant: "split",
          badge: "HỘI NGHỊ KHOA HỌC · CẤP CHỨNG CHỈ CME",
          headline: eventName,
          subheadline: description,
          eventDateLabel: dateLabel,
          eventTimeLabel: "08:00 – 17:30 (GMT+7)",
          venueLabel: venueName,
          showCountdown: Boolean(countdownIso),
          countdownTargetIso: countdownIso,
          primaryCta: { label: "Đăng ký tham dự ngay", href: "#dang-ky" },
          secondaryCta: { label: "Xem chương trình", href: "#chuong-trinh" },
          mediaType: "card",
          mediaUrl: null,
          mediaAlt: eventName,
          videoPosterUrl: null,
          highlightChips: ["Cấp chứng chỉ CME", "Thanh toán VietQR / PayOS", "Nhận mã QR Check-in tức thì"],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "countdown": {
      const section: CountdownSection = {
        id: createSectionId("countdown"),
        type: "countdown",
        anchor: "dem-nguoc",
        navLabel: "",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "md",
          align: "center",
        },
        data: {
          variant: "cards",
          title: "Đếm ngược tới ngày khai mạc",
          subtitle: `${dateLabel} · ${venueName}`,
          targetIso: countdownIso,
          expiredMessage: "Sự kiện đang diễn ra — Chào mừng Quý đại biểu!",
          ctaLabel: "Giữ chỗ ngay",
          ctaHref: "#dang-ky",
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "highlights": {
      const section: HighlightsSection = {
        id: createSectionId("highlights"),
        type: "highlights",
        anchor: "diem-nhan",
        navLabel: "Điểm nhấn",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surface",
          paddingY: "lg",
        },
        data: {
          variant: "stats_and_cards",
          eyebrow: "TỔNG QUAN QUY MÔ",
          heading: "Điểm nhấn không thể bỏ lỡ tại hội nghị",
          subheading: "Chương trình khoa học chọn lọc, quy tụ báo cáo viên uy tín và trải nghiệm check-in hiện đại.",
          stats: [
            { id: createItemId("stat"), value: "500", suffix: "+", label: "Đại biểu tham dự" },
            { id: createItemId("stat"), value: "20", suffix: "+", label: "Báo cáo viên đầu ngành" },
            { id: createItemId("stat"), value: "04", suffix: " tiết", label: "Chứng chỉ đào tạo CME" },
            { id: createItemId("stat"), value: "03", suffix: " phiên", label: "Chuyên đề chuyên sâu" },
          ],
          features: [
            {
              id: createItemId("feat"),
              icon: "stethoscope",
              title: "Cập nhật phác đồ & ca lâm sàng",
              description: "Các chuyên đề thực tiễn cập nhật hướng dẫn điều trị và nghiên cứu mới nhất năm nay.",
            },
            {
              id: createItemId("feat"),
              icon: "graduation-cap",
              title: "Chứng chỉ CME chính quy",
              description: "Đại biểu tham dự đủ thời lượng và hoàn tất thủ tục được cấp giấy chứng nhận theo quy định.",
            },
            {
              id: createItemId("feat"),
              icon: "qr-code",
              title: "Check-in QR & Thanh toán tự động",
              description: "Xác nhận thanh toán PayOS tức thì, nhận mã QR qua email và điểm danh nhanh tại hội trường.",
            },
          ],
          columns: 3,
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "about": {
      const section: AboutSection = {
        id: createSectionId("about"),
        type: "about",
        anchor: "gioi-thieu",
        navLabel: "Giới thiệu",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "lg",
        },
        data: {
          variant: "editorial_callout",
          eyebrow: "VỀ SỰ KIỆN",
          heading: `Chào mừng đến với ${eventName}`,
          paragraphs: [
            description,
            "Hội nghị là diễn đàn kết nối các bác sĩ, chuyên gia, nhà nghiên cứu và đơn vị quản lý y tế nhằm trao đổi kinh nghiệm thực hành, chia sẻ dữ liệu khoa học và mở rộng hợp tác chuyên môn.",
          ],
          bullets: [
            "Phiên toàn thể với các bài báo cáo định hướng từ hội đồng chuyên môn",
            "Phiên thảo luận trực tiếp ca lâm sàng cùng chuyên gia phản biện",
            "Triển lãm thiết bị, dược phẩm và giải pháp công nghệ y tế mới nhất",
            "Tiệc giao lưu / Gala Dinner kết nối cộng đồng chuyên ngành",
          ],
          imageUrl: null,
          imageCaption: venueName,
          callout: {
            enabled: true,
            badge: "THÔNG TIN CẤP CME",
            title: "Đối tượng & Điều kiện cấp chứng chỉ đào tạo liên tục",
            body: "Dành cho Bác sĩ, Dược sĩ, Điều dưỡng và nhân viên y tế. Đại biểu cần đăng ký đầy đủ thông tin cá nhân, hoàn tất lệ phí (nếu có) và điểm danh QR theo đúng phiên tham dự.",
          },
          cta: { label: "Đăng ký tham dự", href: "#dang-ky" },
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "agenda": {
      const section: AgendaSection = {
        id: createSectionId("agenda"),
        type: "agenda",
        anchor: "chuong-trinh",
        navLabel: "Chương trình",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "inherit",
          paddingY: "lg",
        },
        data: {
          variant: "timeline",
          eyebrow: "LỊCH TRÌNH CHI TIẾT",
          heading: "Chương trình Khoa học",
          subheading: "Theo dõi các phiên báo cáo, mốc thời gian và hội trường dự kiến.",
          brochurePdfUrl: null,
          days: [
            {
              id: createItemId("day"),
              label: "Ngày 1 · Toàn thể & Chuyên đề",
              dateLabel: dateLabel,
              tracks: ["Hội trường A", "Hội trường B"],
              items: [
                {
                  id: createItemId("ag"),
                  startTime: "07:30",
                  endTime: "08:30",
                  title: "Đón tiếp đại biểu & Check-in bằng mã QR",
                  hall: "Sảnh chính",
                  track: "Hội trường A",
                  description: "Quét mã QR nhận thẻ đeo, tài liệu hội nghị và dùng trà sáng.",
                  tag: "registration",
                },
                {
                  id: createItemId("ag"),
                  startTime: "08:30",
                  endTime: "09:15",
                  title: "Lễ Khai mạc & Phát biểu định hướng chuyên môn",
                  hall: "Hội trường A",
                  track: "Hội trường A",
                  speakerNames: "Ban Chủ tọa & Lãnh đạo Hội",
                  description: "Khai mạc hội nghị và giới thiệu các trọng tâm khoa học của chương trình.",
                  tag: "keynote",
                },
                {
                  id: createItemId("ag"),
                  startTime: "09:15",
                  endTime: "11:30",
                  title: "Phiên chuyên đề 1: Cập nhật khuyến cáo & thực hành lâm sàng",
                  hall: "Hội trường A",
                  track: "Hội trường A",
                  speakerNames: "Các Báo cáo viên chuyên ngành",
                  description: "Trình bày báo cáo tổng quan, phân tích dữ liệu nghiên cứu mới và thảo luận hỏi đáp.",
                  tag: "session",
                },
                {
                  id: createItemId("ag"),
                  startTime: "11:30",
                  endTime: "13:30",
                  title: "Nghỉ trưa & Tham quan gian hàng triển lãm",
                  hall: "Khu vực Triển lãm",
                  track: "Hội trường A",
                  tag: "break",
                },
                {
                  id: createItemId("ag"),
                  startTime: "13:30",
                  endTime: "16:30",
                  title: "Phiên chuyên đề 2: Thảo luận ca lâm sàng & Tọa đàm chuyên gia",
                  hall: "Hội trường B",
                  track: "Hội trường B",
                  speakerNames: "Hội đồng Chuyên gia",
                  description: "Phân tích tình huống thực tế và giải đáp trực tiếp câu hỏi từ Quý đại biểu.",
                  tag: "session",
                },
                {
                  id: createItemId("ag"),
                  startTime: "18:00",
                  endTime: "21:00",
                  title: "Tiệc Gala Dinner & Kết nối đại biểu",
                  hall: "Grand Ballroom",
                  track: "Hội trường A",
                  description: "Giao lưu, tri ân báo cáo viên, nhà tài trợ và trao giải báo cáo xuất sắc.",
                  tag: "gala",
                },
              ],
            },
          ],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "speakers": {
      const section: SpeakersSection = {
        id: createSectionId("speakers"),
        type: "speakers",
        anchor: "dien-gia",
        navLabel: "Diễn giả",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "lg",
        },
        data: {
          variant: "grid",
          eyebrow: "BAN CHỦ TỌA & BÁO CÁO VIÊN",
          heading: "Đội ngũ Chuyên gia & Diễn giả",
          subheading: "Cập nhật thông tin và ảnh chân dung báo cáo viên trong trình chỉnh sửa bên phải.",
          columns: 3,
          showBioModal: true,
          items: [
            {
              id: createItemId("spk"),
              name: "Nguyễn Minh Quân",
              academicTitle: "GS.TS.BS",
              role: "Chủ tọa phiên Toàn thể",
              organization: "Bệnh viện Đại học Y Dược",
              topic: "Định hướng cập nhật phác đồ điều trị giai đoạn mới",
              bio: "Hơn 25 năm kinh nghiệm nghiên cứu và giảng dạy chuyên ngành, chủ biên nhiều tài liệu hướng dẫn lâm sàng toàn quốc.",
              avatarUrl: null,
              featured: true,
            },
            {
              id: createItemId("spk"),
              name: "Trần Thị Lan Anh",
              academicTitle: "PGS.TS.BS",
              role: "Báo cáo viên chính",
              organization: "Hội Chuyên ngành Việt Nam",
              topic: "Ứng dụng công nghệ mới trong chẩn đoán và theo dõi",
              bio: "Chuyên gia đầu ngành với nhiều công bố quốc tế và báo cáo mời tại các hội nghị khu vực châu Á - Thái Bình Dương.",
              avatarUrl: null,
              featured: false,
            },
            {
              id: createItemId("spk"),
              name: "Lê Hoàng Nam",
              academicTitle: "TS.BS.CKII",
              role: "Báo cáo viên chuyên đề",
              organization: "Trung tâm Nghiên cứu Lâm sàng",
              topic: "Phân tích ca lâm sàng phức tạp & kinh nghiệm thực tiễn",
              bio: "Trực tiếp điều hành các chương trình đào tạo thực hành và cố vấn chuyên môn cho nhiều bệnh viện tuyến tỉnh.",
              avatarUrl: null,
              featured: false,
            },
          ],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "tickets": {
      const section: TicketsSection = {
        id: createSectionId("tickets"),
        type: "tickets",
        anchor: "goi-phi",
        navLabel: "Phí tham dự",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "inherit",
          paddingY: "lg",
          align: "center",
        },
        data: {
          variant: "cards",
          eyebrow: "LỆ PHÍ THAM DỰ",
          heading: "Chọn gói đăng ký phù hợp",
          subheading: "Chọn gói để chuyển thẳng tới biểu mẫu đăng ký và thanh toán tự động qua VietQR / PayOS.",
          currency: "VNĐ",
          footnote: "Hỗ trợ thanh toán tự động 24/7 qua PayOS (VietQR). Mã QR check-in được gửi về email ngay sau khi xác nhận.",
          tiers: [
            {
              id: createItemId("tier"),
              name: "Đại biểu Hội nghị",
              badge: "Phổ biến",
              priceLabel: "500.000đ",
              originalPriceLabel: "700.000đ",
              description: "Dành cho đại biểu tham dự toàn bộ các phiên báo cáo khoa học.",
              features: [
                "Tham dự tất cả phiên khoa học",
                "Tài liệu & bộ kit hội nghị",
                "Teabreak & tiệc trưa",
                "Mã QR check-in tự động qua email",
              ],
              highlighted: false,
              soldOut: false,
              ctaLabel: "Chọn gói này",
              actionType: "scroll_registration",
              targetSurveyId: null,
              prefillQuestionId: null,
              prefillOptionValue: null,
              externalUrl: null,
            },
            {
              id: createItemId("tier"),
              name: "Hội nghị + Chứng chỉ CME",
              badge: "Khuyên dùng",
              priceLabel: "900.000đ",
              originalPriceLabel: "1.200.000đ",
              description: "Trọn gói tham dự khoa học kèm thẩm định và cấp chứng chỉ CME.",
              features: [
                "Tất cả quyền lợi gói Đại biểu Hội nghị",
                "Hồ sơ & cấp chứng chỉ CME chính quy",
                "Ưu tiên chỗ ngồi khu vực trung tâm",
                "Hỗ trợ xuất hóa đơn VAT theo yêu cầu",
              ],
              highlighted: true,
              soldOut: false,
              ctaLabel: "Đăng ký gói CME",
              actionType: "scroll_registration",
              targetSurveyId: null,
              prefillQuestionId: null,
              prefillOptionValue: null,
              externalUrl: null,
            },
            {
              id: createItemId("tier"),
              name: "Trọn gói VIP + Gala Dinner",
              badge: "Giới hạn",
              priceLabel: "1.500.000đ",
              originalPriceLabel: "",
              description: "Bao gồm phiên khoa học, chứng chỉ CME và đêm tiệc Gala Dinner.",
              features: [
                "Tất cả quyền lợi gói Hội nghị + CME",
                "Vé mời tham dự Gala Dinner kết nối",
                "Làn đón tiếp VIP & Face Check-in",
                "Ảnh lưu niệm & chứng nhận bản cứng",
              ],
              highlighted: false,
              soldOut: false,
              ctaLabel: "Đăng ký VIP",
              actionType: "scroll_registration",
              targetSurveyId: null,
              prefillQuestionId: null,
              prefillOptionValue: null,
              externalUrl: null,
            },
          ],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "registration": {
      const section: RegistrationSection = {
        id: createSectionId("registration"),
        type: "registration",
        anchor: "dang-ky",
        navLabel: "Đăng ký",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "xl",
          containerWidth: "wide",
        },
        data: {
          variant: "split",
          eyebrow: "ĐĂNG KÝ TRỰC TUYẾN",
          heading: "Hoàn tất đăng ký & nhận mã QR Check-in",
          subheading: "Điền thông tin đại biểu dưới đây. Hệ thống sẽ tự động chuyển sang cổng thanh toán PayOS (nếu có phí) và gửi mã QR về email ngay khi hoàn tất.",
          surveyId: seed?.primarySurveyId ?? null,
          hideFormHeader: true,
          trustBadges: [
            "Xác nhận tức thì kèm mã QR Check-in qua Email",
            "Thanh toán an toàn qua VietQR / PayOS",
            "Bảo mật thông tin đại biểu & hỗ trợ xuất hóa đơn",
          ],
          paymentNote: "Sau khi nhấn gửi đăng ký, nếu sự kiện có thu phí, hệ thống sẽ hiển thị mã VietQR PayOS để thanh toán nhanh bằng ứng dụng ngân hàng. Trạng thái được đối soát tự động trong vài giây.",
          supportHotline: "0900 000 000",
          supportEmail: contactEmail,
          supportZaloUrl: null,
          modalButtonLabel: "Mở biểu mẫu đăng ký",
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "venue": {
      const section: VenueSection = {
        id: createSectionId("venue"),
        type: "venue",
        anchor: "dia-diem",
        navLabel: "Địa điểm",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "inherit",
          paddingY: "lg",
        },
        data: {
          variant: "split_map",
          eyebrow: "ĐỊA ĐIỂM TỔ CHỨC",
          heading: "Thông tin Hội trường & Di chuyển",
          venueName,
          address: venueName,
          dateTimeSummary: `${dateLabel} · 08:00 – 17:30`,
          mapsEmbedUrl: null,
          directionsUrl: null,
          travelNotes: [
            {
              id: createItemId("note"),
              icon: "car",
              title: "Bãi đỗ xe & Đón trả khách",
              detail: "Có hầm gửi xe ô tô và xe máy ngay trong khuôn viên trung tâm hội nghị.",
            },
            {
              id: createItemId("note"),
              icon: "hotel",
              title: "Khách sạn lưu trú lân cận",
              detail: "Ban Tổ chức hỗ trợ danh sách khách sạn đối tác cách hội trường trong bán kính 1km.",
            },
            {
              id: createItemId("note"),
              icon: "qr-code",
              title: "Hướng dẫn Check-in tại sảnh",
              detail: "Quý đại biểu vui lòng chuẩn bị sẵn mã QR trong email xác nhận để quét tại quầy đón tiếp.",
            },
          ],
          galleryUrls: [],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "sponsors": {
      const section: SponsorsSection = {
        id: createSectionId("sponsors"),
        type: "sponsors",
        anchor: "tai-tro",
        navLabel: "Tài trợ",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surface",
          paddingY: "lg",
          align: "center",
        },
        data: {
          variant: "tiered",
          eyebrow: "ĐỒNG HÀNH CÙNG HỘI NGHỊ",
          heading: "Đơn vị Tài trợ & Đối tác",
          subheading: "Trân trọng cảm ơn sự đồng hành của các đơn vị, bệnh viện và doanh nghiệp y tế.",
          grayscale: false,
          tiers: [
            {
              id: createItemId("stier"),
              tierName: "Nhà Tài trợ Kim Cương",
              size: "lg",
              items: [],
            },
            {
              id: createItemId("stier"),
              tierName: "Nhà Tài trợ Vàng & Bạc",
              size: "md",
              items: [],
            },
          ],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "gallery": {
      const section: GallerySection = {
        id: createSectionId("gallery"),
        type: "gallery",
        anchor: "thu-vien",
        navLabel: "Hình ảnh",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "lg",
        },
        data: {
          variant: "uniform_grid",
          eyebrow: "KHOẢNH KHẮC ĐÁNG NHỚ",
          heading: "Hình ảnh & Video Hội nghị",
          subheading: "Tải lên hình ảnh nổi bật từ các kỳ hội nghị hoặc dán liên kết video YouTube.",
          columns: 3,
          items: [],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "faq": {
      const section: FaqSection = {
        id: createSectionId("faq"),
        type: "faq",
        anchor: "hoi-dap",
        navLabel: "Hỏi đáp",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "surfaceAlt",
          paddingY: "lg",
          containerWidth: "narrow",
        },
        data: {
          variant: "accordion",
          eyebrow: "GIẢI ĐÁP THẮC MẮC",
          heading: "Câu hỏi thường gặp",
          subheading: "Những thông tin cần biết về đăng ký, thanh toán, chứng chỉ CME và hóa đơn.",
          items: [
            {
              id: createItemId("faq"),
              question: "Sau khi đăng ký và thanh toán, tôi nhận mã QR check-in như thế nào?",
              answer: "Ngay khi giao dịch PayOS được xác nhận thành công, hệ thống sẽ tự động gửi email xác nhận kèm mã QR check-in cá nhân tới hộp thư bạn đã đăng ký (vui lòng kiểm tra thêm mục Quảng cáo / Spam nếu chưa thấy).",
            },
            {
              id: createItemId("faq"),
              question: "Điều kiện để được cấp chứng chỉ đào tạo liên tục (CME) là gì?",
              answer: "Đại biểu cần chọn đăng ký CME trong biểu mẫu, điền chính xác họ tên/đơn vị/văn bằng chuyên môn, hoàn tất lệ phí theo quy định và thực hiện check-in QR đầy đủ tại các phiên khoa học.",
            },
            {
              id: createItemId("faq"),
              question: "Tôi có thể yêu cầu xuất hóa đơn VAT cho bệnh viện hoặc công ty không?",
              answer: "Có. Quý đại biểu vui lòng cung cấp thông tin xuất hóa đơn (Tên đơn vị, Mã số thuế, Địa chỉ, Email nhận hóa đơn điện tử) qua email Ban Thư ký sau khi hoàn tất thanh toán.",
            },
            {
              id: createItemId("faq"),
              question: "Nếu không thể tham dự, tôi có thể chuyển nhượng suất đăng ký không?",
              answer: "Quý đại biểu vui lòng liên hệ Ban Tổ chức trước ngày khai mạc ít nhất 03 ngày làm việc để được hỗ trợ cập nhật thông tin người thay thế.",
            },
          ],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "cta_banner": {
      const section: CtaBannerSection = {
        id: createSectionId("cta_banner"),
        type: "cta_banner",
        anchor: "dang-ky-ngay",
        navLabel: "",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "primary",
          textTone: "light",
          paddingY: "lg",
          align: "center",
        },
        data: {
          variant: "centered",
          eyebrow: "SỐ LƯỢNG ĐẠI BIỂU CÓ HẠN",
          heading: `Sẵn sàng tham dự ${eventName}?`,
          subheading: "Hoàn tất đăng ký trong 2 phút để nhận mã QR check-in và ưu tiên chỗ ngồi tại hội trường.",
          primaryCta: { label: "Đăng ký ngay", href: "#dang-ky" },
          secondaryCta: { label: "Xem lịch trình", href: "#chuong-trinh" },
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "footer": {
      const section: FooterSection = {
        id: createSectionId("footer"),
        type: "footer",
        anchor: "lien-he",
        navLabel: "",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: isDark ? "surface" : "dark",
          textTone: "light",
          paddingY: "lg",
          animation: "none",
        },
        data: {
          variant: "columns",
          organizerName: organizer,
          organizerDescription: description,
          logoUrl: null,
          contactEmail,
          contactPhone: "0900 000 000",
          contactAddress: venueName,
          zaloUrl: null,
          facebookUrl: null,
          websiteUrl: null,
          quickLinks: [
            { id: createItemId("ql"), label: "Giới thiệu", href: "#gioi-thieu" },
            { id: createItemId("ql"), label: "Chương trình", href: "#chuong-trinh" },
            { id: createItemId("ql"), label: "Diễn giả", href: "#dien-gia" },
            { id: createItemId("ql"), label: "Đăng ký tham dự", href: "#dang-ky" },
          ],
          copyright: `© ${new Date().getFullYear()} ${organizer}. Bảo lưu mọi quyền.`,
          showPoweredBy: true,
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }

    case "custom_block": {
      const section: CustomBlockSection = {
        id: createSectionId("custom_block"),
        type: "custom_block",
        anchor: "tai-lieu",
        navLabel: "Tài liệu",
        visible: true,
        style: {
          ...DEFAULT_SECTION_STYLE,
          backgroundType: "inherit",
          paddingY: "lg",
        },
        data: {
          variant: "cards_grid",
          eyebrow: "THÔNG TIN BỔ SUNG",
          heading: "Tài liệu & Nội dung mở rộng",
          subheading: "Tùy chỉnh thành thẻ thông tin, danh sách tải Brochure PDF hoặc video giới thiệu.",
          columns: 3,
          cards: [
            {
              id: createItemId("card"),
              title: "Thông báo số 1",
              body: "Tóm tắt thể lệ gửi bài báo cáo khoa học và hướng dẫn định dạng poster.",
              imageUrl: null,
              linkLabel: "Xem chi tiết",
              linkUrl: "#dang-ky",
            },
            {
              id: createItemId("card"),
              title: "Hướng dẫn nộp bài tóm tắt",
              body: "Thời hạn nhận Abstract, quy cách trình bày và tiêu chí xét duyệt hội đồng.",
              imageUrl: null,
              linkLabel: "Đăng ký ngay",
              linkUrl: "#dang-ky",
            },
            {
              id: createItemId("card"),
              title: "Hỗ trợ đại biểu & Đoàn",
              body: "Chính sách đăng ký theo đoàn bệnh viện và hỗ trợ hóa đơn tập trung.",
              imageUrl: null,
              linkLabel: "Liên hệ Ban Thư ký",
              linkUrl: "#lien-he",
            },
          ],
          embedUrl: null,
          embedAspect: "16/9",
          documents: [],
        },
      };
      return section as Extract<LandingSection, { type: T }>;
    }
  }
}

export function buildDefaultLandingConfig(seed: LandingSeedInput): LandingConfig {
  const preset = getLandingPreset(seed.presetId ?? "medical-cme");
  const eventName = seed.name.trim() || "Hội nghị Khoa học 2026";
  const description =
    seed.description?.trim() ||
    `Trang thông tin chính thức, chương trình khoa học và đăng ký tham dự ${eventName}.`;

  const sections: LandingSection[] = preset.defaultSectionOrder.map((type) =>
    createDefaultSection(type, { ...seed, presetId: preset.id }),
  );

  return {
    version: 1,
    presetId: preset.id,
    theme: {
      ...preset.theme,
      colors: { ...preset.theme.colors },
    },
    navbar: {
      enabled: true,
      sticky: true,
      transparentOnHero: false,
      brandName: eventName,
      logoUrl: null,
      secondaryLogoUrl: null,
      autoSyncNav: true,
      customLinks: [],
      showCta: true,
      ctaLabel: "Đăng ký ngay",
      ctaHref: "#dang-ky",
    },
    seo: {
      title: `${eventName} — Đăng ký tham dự`,
      description,
      ogImageUrl: null,
      faviconUrl: null,
      keywords: `${eventName}, hội nghị, hội thảo, đăng ký, CME`,
    },
    customCss: "",
    sections,
  };
}

/**
 * Applies a curated preset to an existing config either as Theme-only (preserving all content & sections)
 * or Full-layout (rebuilding default sections while preserving brand/SEO/linked registration survey).
 */
export function applyPresetToConfig(
  current: LandingConfig,
  presetId: LandingPresetId,
  mode: "theme_only" | "full_layout",
  seed?: Partial<LandingSeedInput>,
): LandingConfig {
  const preset = getLandingPreset(presetId);

  if (mode === "theme_only") {
    const isDark = preset.theme.mode === "dark";
    return {
      ...current,
      presetId: preset.id,
      theme: {
        ...preset.theme,
        colors: { ...preset.theme.colors },
      },
      sections: current.sections.map((section) => {
        if (section.type === "hero") {
          return {
            ...section,
            style: {
              ...section.style,
              backgroundType: section.style.backgroundType === "image" ? "image" : isDark ? "gradient" : "primary",
              gradientFrom: isDark ? preset.theme.colors.background : preset.theme.colors.primary,
              gradientTo: isDark ? preset.theme.colors.surfaceAlt : preset.theme.colors.primary,
              textTone: "light",
            },
          };
        }
        if (section.type === "footer") {
          return {
            ...section,
            style: {
              ...section.style,
              backgroundType: isDark ? "surface" : "dark",
              textTone: "light",
            },
          };
        }
        return section;
      }),
    };
  }

  const existingReg = current.sections.find(
    (s): s is RegistrationSection => s.type === "registration",
  );
  const fresh = buildDefaultLandingConfig({
    name: seed?.name || current.navbar.brandName || current.seo.title,
    description: seed?.description ?? current.seo.description,
    eventDate: seed?.eventDate,
    eventEndDate: seed?.eventEndDate,
    venueName: seed?.venueName,
    primarySurveyId: seed?.primarySurveyId ?? existingReg?.data.surveyId ?? null,
    presetId: preset.id,
    organizerName: seed?.organizerName,
    contactEmail: seed?.contactEmail,
  });

  return {
    ...fresh,
    navbar: {
      ...fresh.navbar,
      logoUrl: current.navbar.logoUrl ?? null,
      secondaryLogoUrl: current.navbar.secondaryLogoUrl ?? null,
      brandName: current.navbar.brandName || fresh.navbar.brandName,
    },
    seo: {
      ...fresh.seo,
      ogImageUrl: current.seo.ogImageUrl ?? null,
      faviconUrl: current.seo.faviconUrl ?? null,
    },
  };
}
