#!/usr/bin/env node
/**
 * Idempotent setup script for "ĐĂNG KÝ HỘI NGHỊ THƯỜNG NIÊN - HỘI TMH TP.HCM 2027"
 * Updates existing ENT survey (d247299d-cdd9-4e2e-8de7-66bbcf0dcf29) in-place,
 * preserving the 4 original question UUIDs so existing survey_responses stay intact,
 * and updates linked HSCC event (ef493d51-f816-41bf-bf7f-748c87286901).
 *
 * Usage:
 *   node scripts/setup-ent-2027-form.cjs            # dry-run (default, no DB writes)
 *   node scripts/setup-ent-2027-form.cjs --dry-run  # dry-run (no DB writes)
 *   node scripts/setup-ent-2027-form.cjs --apply    # apply changes to Supabase
 */

const fs = require("node:fs");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const SURVEY_ID = "d247299d-cdd9-4e2e-8de7-66bbcf0dcf29";
const EVENT_ID = "ef493d51-f816-41bf-bf7f-748c87286901";
const EVENT_SLUG = "tmh2027";

// Preserved existing question UUIDs on SURVEY_ID (never change!)
const PRESERVED_IDS = {
  fullName: "958432e7-2f8d-4b0f-be6f-c08995f4ce48",
  email: "02af5e26-9402-4761-a5f4-8771bcec962a",
  phone: "abc77ec7-7044-4724-ab0f-657f78bd7883",
  workplace: "1ebeb424-6370-4237-8f13-723a3055aa13",
};

// Deterministic UUIDs for newly added questions so re-runs are 100% idempotent
const DETERMINISTIC_IDS = {
  titleRole: "e2027a01-4c7e-4b01-9f01-000000000001",
  titleRoleOther: "e2027a02-4c7e-4b02-9f02-000000000002",
  gender: "e2027a03-4c7e-4b03-9f03-000000000003",
  birthDay: "e2027a06-4c7e-4b06-9f06-000000000006",
  birthMonth: "e2027a07-4c7e-4b07-9f07-000000000007",
  birthYear: "e2027a08-4c7e-4b08-9f08-000000000008",
  tier: "e2027a10-4c7e-4b10-9f10-000000000010",
  mailingAddress: "e2027a11-4c7e-4b11-9f11-000000000011",
  degreeUpload: "e2027a12-4c7e-4b12-9f12-000000000012",
  cmeConditionsSection: "e2027a13-4c7e-4b13-9f13-000000000013",
  cmeConfirmation: "e2027a14-4c7e-4b14-9f14-000000000014",
};

const SURVEY_TITLE = "ĐĂNG KÝ HỘI NGHỊ THƯỜNG NIÊN - HỘI TMH TP.HCM 2027";
const EVENT_NAME = "Hội nghị Thường niên Hội Tai Mũi Họng TP.HCM 2027";
const EVENT_HERO_DESCRIPTION =
  "Cập nhật tiến bộ lâm sàng, trao đổi chuyên môn Tai Mũi Họng và cấp chứng chỉ đào tạo liên tục (CME).";
const EVENT_REGISTRATION_SUBTITLE =
  "Đăng ký trực tuyến để giữ chỗ, hoàn tất lệ phí qua PayOS và bổ sung thông tin cấp chứng chỉ CME. Công ty tài trợ gửi danh sách qua email hoitaimuihong@gmail.com.";
const SURVEY_DESCRIPTION = [
  "Trân trọng kính mời Quý Đại biểu quan tâm đăng ký tham dự Hội nghị thường niên Hội TMH Tp.HCM 2027",
  "Thời gian: 08h00 – 17h00 Thứ Bảy 06/03/2027",
  "Địa điểm: TTC PALACE - Phan Thiết",
  "Quý Đại biểu vui lòng ghi đầy đủ và chính xác thông tin vào biểu mẫu để có thông tin cấp CME.",
  "Quý Công ty tài trợ đại biểu có thể gửi danh sách về Ban tổ chức qua Email: hoitaimuihong@gmail.com.",
  "Trân trọng cám ơn Quý Đại biểu — Ban Tổ chức Hội nghị.",
].join("\n");

const CME_CONDITIONS_BULLETS = [
  "• Tham gia tối thiểu 70% thời lượng hội thảo",
  "• Trả lời đúng 70% câu hỏi post test",
  "• Cung cấp đầy đủ thông tin, văn bằng, chứng chỉ theo quy định",
  "• BTC không giải quyết hoàn tiền khi không đủ điều kiện cấp CME",
  "• Quý Công ty tài trợ đại biểu gửi danh sách qua Email: hoitaimuihong@gmail.com",
].join("\n");

const QUESTIONS = [
  {
    id: PRESERVED_IDS.fullName,
    survey_id: SURVEY_ID,
    position: 0,
    type: "text",
    text: "HỌ TÊN (CHỮ IN HOA)",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.titleRole,
    survey_id: SURVEY_ID,
    position: 1,
    type: "choice",
    text: "CHỨC DANH",
    options: [
      "BS",
      "BS CK1",
      "BS CK2",
      "THS BS",
      "TS BS",
      "THS BS CK2",
      "TS BS CK2",
      "PGS TS BS",
      "GS TS BS",
      "KHÁC",
    ],
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.titleRoleOther,
    survey_id: SURVEY_ID,
    position: 2,
    type: "text",
    text: "CHỨC DANH KHÁC (Vui lòng ghi rõ)",
    options: null,
    required: false,
    allow_multiple: false,
    show_if: {
      question_id: DETERMINISTIC_IDS.titleRole,
      operator: "eq",
      value: 9,
    },
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.gender,
    survey_id: SURVEY_ID,
    position: 3,
    type: "choice",
    text: "GIỚI TÍNH",
    options: ["NAM", "NỮ"],
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: PRESERVED_IDS.email,
    survey_id: SURVEY_ID,
    position: 4,
    type: "text",
    text: "EMAIL",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: PRESERVED_IDS.phone,
    survey_id: SURVEY_ID,
    position: 5,
    type: "phone",
    text: "SỐ ĐIỆN THOẠI",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.birthDay,
    survey_id: SURVEY_ID,
    position: 6,
    type: "text",
    text: "NGÀY SINH",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.birthMonth,
    survey_id: SURVEY_ID,
    position: 7,
    type: "text",
    text: "THÁNG SINH",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.birthYear,
    survey_id: SURVEY_ID,
    position: 8,
    type: "text",
    text: "NĂM SINH",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: PRESERVED_IDS.workplace,
    survey_id: SURVEY_ID,
    position: 9,
    type: "text",
    text: "CƠ QUAN CÔNG TÁC (Ghi đầy đủ tên cơ quan công tác được in trên chứng nhận CME)",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.tier,
    survey_id: SURVEY_ID,
    position: 10,
    type: "choice",
    text: "HÌNH THỨC THAM DỰ & LỆ PHÍ THAM DỰ HỘI NGHỊ",
    options: [
      "Đại biểu dự trực tiếp",
      "Đại biểu dự trực tiếp — Đang là BS nội trú 2027",
      "Đại biểu dự trực tuyến",
    ],
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.mailingAddress,
    survey_id: SURVEY_ID,
    position: 11,
    type: "text",
    text: "ĐỊA CHỈ NHẬN THƯ — Vui lòng ghi rõ địa chỉ sau sáp nhập (Số nhà, đường, phường, tỉnh/thành)",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.degreeUpload,
    survey_id: SURVEY_ID,
    position: 12,
    type: "file_upload",
    text: "QUÝ ĐẠI BIỂU VUI LÒNG CUNG CẤP HÌNH ẢNH BẰNG CẤP HOẶC CHỨNG CHỈ HÀNH NGHỀ ĐỂ BỔ SUNG HỒ SƠ CẤP CME THEO QUY ĐỊNH CỦA HIỆP HỘI Y HỌC",
    options: null,
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.cmeConditionsSection,
    survey_id: SURVEY_ID,
    position: 13,
    type: "section",
    text: "ĐIỀU KIỆN CẤP CME (THEO QUY ĐỊNH HIỆP HỘI Y HỌC)",
    options: [CME_CONDITIONS_BULLETS],
    required: false,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
  {
    id: DETERMINISTIC_IDS.cmeConfirmation,
    survey_id: SURVEY_ID,
    position: 14,
    type: "choice",
    text: "XÁC NHẬN ĐIỀU KIỆN CẤP CME",
    options: [
      "Tôi đã đọc và đồng ý với điều kiện cấp CME theo quy định của Hiệp hội Y học",
    ],
    required: true,
    allow_multiple: false,
    show_if: null,
    is_hall_selector: false,
  },
];

const PAYMENT_CONFIG = {
  enabled: true,
  paymentMethod: "payos",
  pricingMode: "by_choice",
  tierDisplayStyle: "dropdown",
  amount: 1200000,
  itemName: "Lệ phí HNKH Hội TMH TP.HCM 2027",
  description: "HNKH Hoi TMH TPHCM 2027",
  expiresInMinutes: 60,
  tierQuestionId: DETERMINISTIC_IDS.tier,
  earlyBirdDeadline: "2027-02-01T00:00:00+07:00",
  earlyBirdLabel: "Ưu đãi đăng ký sớm (Trước ngày 01/02/2027)",
  tierAmounts: {
    "0": 1200000,
    "1": 500000,
    "2": 500000,
  },
  tierAfterDeadlineAmounts: {
    "0": 1500000,
    "1": 500000,
    "2": 500000,
  },
  tierNames: {
    "0": "Đại biểu dự trực tiếp",
    "1": "Đang là BS nội trú 2027 (trực tiếp)",
    "2": "Đại biểu dự trực tuyến",
  },
  tierBadges: {
    "1": "BS nội trú 2027",
    "2": "Trực tuyến",
  },
  tierDescriptions: {
    "0": [
      "Tham dự toàn bộ các phiên hội nghị",
      "Cấp chứng chỉ CME tham gia hội nghị",
      "Suất ăn trưa 06/03/2027 và dự Gala 06/03/2027",
      "Được xem lại video báo cáo sau hội nghị",
    ],
    "1": [
      "Tham dự toàn bộ các phiên hội nghị",
      "Cấp chứng chỉ CME tham gia hội nghị",
      "Suất ăn trưa 06/03/2027 và dự Gala 06/03/2027",
      "Được xem lại video báo cáo sau hội nghị",
    ],
    "2": [
      "Nhận link tham dự hội nghị trực tuyến",
      "Cấp chứng chỉ CME tham gia hội nghị",
      "Được xem lại video báo cáo sau hội nghị",
    ],
  },
};

function loadEnvLocal() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) {
        env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
  return env;
}

function mergeHsccConfig(existing) {
  const base = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  const hero = base.hero && typeof base.hero === "object" ? base.hero : {};
  const registration = base.registration && typeof base.registration === "object" ? base.registration : {};
  const footer = base.footer && typeof base.footer === "object" ? base.footer : {};
  const seo = base.seo && typeof base.seo === "object" ? base.seo : {};
  const navbar = base.navbar && typeof base.navbar === "object" ? base.navbar : {};

  return {
    ...base,
    seo: {
      ...seo,
      shareTitle: EVENT_NAME,
      shareDescription:
        "08h00 – 17h00 Thứ Bảy 06/03/2027 · TTC PALACE - Phan Thiết. Đăng ký tham dự và cấp chứng chỉ CME Hội nghị thường niên Hội TMH TP.HCM 2027.",
    },
    hero: {
      ...hero,
      eyebrow: "Hội nghị Khoa học Thường niên · Hội Tai Mũi Họng TP.HCM",
      titleLine1: EVENT_NAME,
      titleLine2: "",
      dateLabel: "06/03/2027 (08h00 – 17h00)",
      startDate: "2027-03-06",
      endDate: "2027-03-06",
      countdownTargetIso: "2027-03-06T08:00:00+07:00",
      venueName: "TTC PALACE",
      venueCity: "Phan Thiết",
      description: EVENT_HERO_DESCRIPTION,
    },
    navbar: {
      ...navbar,
      orgNameLine1: navbar.orgNameLine1 && navbar.orgNameLine1 !== "Ban Tổ chức Hội nghị"
        ? navbar.orgNameLine1
        : "Hội Tai Mũi Họng TP.HCM",
    },
    registration: {
      ...registration,
      mode: "embedded_form",
      sectionTitle: SURVEY_TITLE,
      sectionSubtitle: EVENT_REGISTRATION_SUBTITLE,
      email: "hoitaimuihong@gmail.com",
    },
    footer: {
      ...footer,
      orgTitle: EVENT_NAME,
      metaLine: "08h00 – 17h00 Thứ Bảy 06/03/2027 · TTC PALACE - Phan Thiết",
      contactLine: "Ban Tổ chức Hội nghị · Email: hoitaimuihong@gmail.com",
      copyright: "© 2027 Hội Tai Mũi Họng TP.HCM",
    },
  };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const dryRun = !apply || args.has("--dry-run");

  if (args.has("--apply") && args.has("--dry-run")) {
    console.error("Cannot combine --apply and --dry-run.");
    process.exit(1);
  }

  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const sb = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: survey, error: sErr } = await sb
    .from("surveys")
    .select("id, title, form_type, checkin_theme, payment_config, is_closed")
    .eq("id", SURVEY_ID)
    .single();

  if (sErr || !survey) {
    console.error("Failed to load target survey:", sErr?.message || "not found");
    process.exit(1);
  }

  const { data: existingQuestions, error: qErr } = await sb
    .from("survey_questions")
    .select("id, position, type, text")
    .eq("survey_id", SURVEY_ID)
    .order("position", { ascending: true });

  if (qErr) {
    console.error("Failed to load existing survey_questions:", qErr.message);
    process.exit(1);
  }

  const { data: eventRow, error: eErr } = await sb
    .from("events")
    .select("id, name, slug, event_date, event_end_date, venue_name, description, primary_survey_id, form_ids, hscc_config, hscc_published_config, landing_published_at")
    .eq("id", EVENT_ID)
    .single();

  if (eErr || !eventRow) {
    console.error("Failed to load target event:", eErr?.message || "not found");
    process.exit(1);
  }

  const existingIds = new Set((existingQuestions || []).map((q) => q.id));
  const targetIds = new Set(QUESTIONS.map((q) => q.id));
  const preservedMissing = Object.values(PRESERVED_IDS).filter((id) => !existingIds.has(id));
  const orphanIds = [...existingIds].filter((id) => !targetIds.has(id));

  const mergedTheme = {
    ...(survey.checkin_theme && typeof survey.checkin_theme === "object" ? survey.checkin_theme : {}),
    conferenceName: EVENT_NAME,
    date: "06/03/2027",
    venue: "TTC PALACE - Phan Thiết",
    organizer: "Hội Tai Mũi Họng TP.HCM",
    description: SURVEY_DESCRIPTION,
    duplicateCheck: {
      enabled: true,
      autoDetectEmailPhone: true,
      questionIds: [PRESERVED_IDS.email, PRESERVED_IDS.phone],
    },
    choiceDisplayStyles: {
      [DETERMINISTIC_IDS.titleRole]: "dropdown",
      [DETERMINISTIC_IDS.gender]: "dropdown",
    },
  };

  const nextHsccConfig = mergeHsccConfig(eventRow.hscc_config);
  const nextHsccPublishedConfig = eventRow.hscc_published_config
    ? mergeHsccConfig(eventRow.hscc_published_config)
    : nextHsccConfig;

  const existingFormIds = Array.isArray(eventRow.form_ids) ? eventRow.form_ids : [];
  const nextFormIds = existingFormIds.includes(SURVEY_ID)
    ? existingFormIds
    : [...existingFormIds, SURVEY_ID];

  const { data: slugConflict, error: slugErr } = await sb
    .from("events")
    .select("id, name, slug")
    .eq("slug", EVENT_SLUG)
    .neq("id", EVENT_ID)
    .maybeSingle();

  if (slugErr) {
    console.error("Failed to check event slug availability:", slugErr.message);
    process.exit(1);
  }
  if (slugConflict) {
    console.error(
      `Target slug "${EVENT_SLUG}" is already used by event ${slugConflict.id} ("${slugConflict.name}").`,
    );
    process.exit(1);
  }

  console.log(`Mode: ${dryRun ? "DRY-RUN (no writes)" : "APPLY"}`);
  console.log(`Target Survey: ${SURVEY_ID} ("${survey.title}" -> "${SURVEY_TITLE}")`);
  console.log(`Target Event:  ${EVENT_ID} ("${eventRow.name}" -> "${EVENT_NAME}", slug: ${eventRow.slug} -> ${EVENT_SLUG})`);
  console.log(`Questions: ${existingQuestions.length} existing -> ${QUESTIONS.length} target (orphan deletes: ${orphanIds.length})`);
  if (preservedMissing.length > 0) {
    console.log("Notice: preserved IDs not yet in DB (will be inserted):", preservedMissing);
  }
  console.log("Payment method:", PAYMENT_CONFIG.paymentMethod, "| Pricing mode:", PAYMENT_CONFIG.pricingMode, "| Display:", PAYMENT_CONFIG.tierDisplayStyle, "| Early Bird cutoff:", PAYMENT_CONFIG.earlyBirdDeadline);
  console.log("Duplicate check questionIds:", mergedTheme.duplicateCheck.questionIds);

  if (dryRun) {
    console.log("\nQuestion plan:");
    for (const q of QUESTIONS) {
      const tag = existingIds.has(q.id) ? "UPDATE" : "INSERT";
      const showIfTag = q.show_if ? ` [show_if ${q.show_if.question_id} ${q.show_if.operator} ${q.show_if.value}]` : "";
      console.log(`  [${tag}] pos=${q.position} (${q.type}${q.required ? "*" : ""}) ${q.id} :: ${q.text}${showIfTag}`);
    }
    console.log("\nDry-run complete. Pass --apply to write changes.");
    return;
  }

  // 1. Upsert all 15 questions (preserves the 4 existing IDs + deterministic IDs for new ones)
  const { error: upsertErr } = await sb
    .from("survey_questions")
    .upsert(QUESTIONS, { onConflict: "id" });
  if (upsertErr) {
    console.error("Failed to upsert survey_questions:", upsertErr.message);
    process.exit(1);
  }

  // Delete any orphan question rows not in target set
  if (orphanIds.length > 0) {
    const { error: delErr } = await sb
      .from("survey_questions")
      .delete()
      .eq("survey_id", SURVEY_ID)
      .in("id", orphanIds);
    if (delErr) {
      console.error("Failed to remove orphan survey_questions:", delErr.message);
      process.exit(1);
    }
  }

  // 2. Update survey metadata, payment_config, checkin_theme
  const { error: updSurveyErr } = await sb
    .from("surveys")
    .update({
      title: SURVEY_TITLE,
      payment_config: PAYMENT_CONFIG,
      checkin_theme: mergedTheme,
    })
    .eq("id", SURVEY_ID);
  if (updSurveyErr) {
    console.error("Failed to update surveys:", updSurveyErr.message);
    process.exit(1);
  }

  // 3. Update event metadata & HSCC configs (preserving logos/colors/sponsors/sections)
  const nowIso = new Date().toISOString();
  const { error: updEventErr } = await sb
    .from("events")
    .update({
      name: EVENT_NAME,
      slug: EVENT_SLUG,
      description: EVENT_HERO_DESCRIPTION,
      event_date: "2027-03-06",
      event_end_date: "2027-03-06",
      venue_name: "TTC PALACE - Phan Thiết",
      primary_survey_id: SURVEY_ID,
      form_ids: nextFormIds,
      hscc_config: nextHsccConfig,
      hscc_published_config: nextHsccPublishedConfig,
      landing_updated_at: nowIso,
      landing_published_at: eventRow.landing_published_at || nowIso,
    })
    .eq("id", EVENT_ID);
  if (updEventErr) {
    console.error("Failed to update events:", updEventErr.message);
    process.exit(1);
  }

  // 4. Read-only post-apply verification
  const { data: verifySurvey } = await sb
    .from("surveys")
    .select("id, title, payment_config, checkin_theme")
    .eq("id", SURVEY_ID)
    .single();
  const { data: verifyQuestions } = await sb
    .from("survey_questions")
    .select("id, position, type, text, required, show_if, options")
    .eq("survey_id", SURVEY_ID)
    .order("position", { ascending: true });
  const { count: respCount } = await sb
    .from("survey_responses")
    .select("id", { count: "exact", head: true })
    .eq("survey_id", SURVEY_ID);
  const { data: verifyEvent } = await sb
    .from("events")
    .select("id, name, slug, event_date, venue_name, primary_survey_id")
    .eq("id", EVENT_ID)
    .single();

  console.log("\n=== APPLIED & VERIFIED ===");
  console.log("Survey:", verifySurvey.id, "|", verifySurvey.title);
  console.log("Payment:", JSON.stringify({
    enabled: verifySurvey.payment_config?.enabled,
    paymentMethod: verifySurvey.payment_config?.paymentMethod,
    pricingMode: verifySurvey.payment_config?.pricingMode,
    tierDisplayStyle: verifySurvey.payment_config?.tierDisplayStyle,
    tierQuestionId: verifySurvey.payment_config?.tierQuestionId,
    earlyBirdDeadline: verifySurvey.payment_config?.earlyBirdDeadline,
    tierAmounts: verifySurvey.payment_config?.tierAmounts,
    tierAfterDeadlineAmounts: verifySurvey.payment_config?.tierAfterDeadlineAmounts,
  }));
  console.log("DuplicateCheck:", JSON.stringify(verifySurvey.checkin_theme?.duplicateCheck));
  console.log("ChoiceDisplayStyles:", JSON.stringify(verifySurvey.checkin_theme?.choiceDisplayStyles));
  console.log("Questions count:", verifyQuestions.length, "| Existing survey_responses intact:", respCount);
  console.log("Event:", JSON.stringify(verifyEvent));
}

main().catch((err) => {
  console.error("Unhandled error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
