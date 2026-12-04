import { createSupabaseAdmin } from "./supabase-admin";
import { buildQrImagePath } from "@/lib/qr-style";
import type { QRBranding } from "@/lib/surveys";
import {
  buildMergeValues,
  fillMergeTokens,
  findAttendeeName,
  hasOverlayImage,
  parseEmailTemplate,
  type EmailMergeQuestion,
  type EmailOverlay,
} from "@/lib/email-template";
import { renderCheckinEmailHtml } from "./email-react";
import { composeInvitePdf, sanitizePdfName } from "./email-pdf";
import { composeInviteImage, fetchFileAttachments, overlayEmailPayload, type ResendAttachment } from "@/lib/email-overlay";
import { QR_INLINE_CONTENT_ID, qrStyleFromBranding, renderQrPng } from "./qr-image";
import { resolveProvider, sendEmail, type EmailProviderName } from "./email-provider";
import { loadSmtpAccountById } from "./smtp-accounts";
import type { SmtpAccount } from "@/lib/mail-merge";

function stripHtml(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

export async function markEmailStatus(
  responseId: string | undefined,
  status: "pending" | "sent" | "failed",
  error?: string,
  providerMessageId?: string | null,
  provider?: EmailProviderName,
) {
  if (!responseId) return;
  const supabase = createSupabaseAdmin();
  if (!supabase) return;

  const now = new Date().toISOString();
  const patch: Record<string, string | null> = {
    email_status: status,
    email_last_attempt_at: now,
    email_sent_at: status === "sent" ? now : null,
    email_error: status === "failed" ? error ?? "Gửi email thất bại" : null,
  };

  if (providerMessageId) patch.resend_email_id = providerMessageId;
  if (provider) patch.email_provider = provider;
  if (status === "sent") patch.email_last_event = "sent";
  if (status === "pending") {
    // A new message starts clean: delivered/opened/bounced belonged to the
    // previous one (e.g. a bounce before the address was corrected).
    patch.email_last_event = null;
    patch.email_delivered_at = null;
    patch.email_opened_at = null;
    patch.email_bounced_at = null;
  }

  const { error: updateError } = await supabase.from("survey_responses").update(patch).eq("id", responseId);

  if (updateError) {
    // Retry without columns that may not exist on older projects.
    const fallback: Record<string, string | null> = { ...patch };
    for (const column of ["resend_email_id", "email_provider", "email_last_event", "email_delivered_at", "email_opened_at", "email_bounced_at"]) {
      delete fallback[column];
    }
    await supabase.from("survey_responses").update(fallback).eq("id", responseId);
  }
}

function defaultHtml(values: { heading: string; intro: string; title: string; name: string; qrImgUrl: string; checkinUrl: string }) {
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#334155;line-height:1.55">
      <h2 style="color:#0f172a;margin:0 0 6px;font-size:22px">${values.heading}</h2>
      <p style="color:#64748b;font-size:14px;margin:0 0 18px">${values.title}</p>
      <p style="font-size:15px;margin:0 0 12px">Xin chào <strong>${values.name}</strong>,</p>
      <p style="font-size:14px;margin:0 0 20px">${values.intro}</p>
      <div style="text-align:center;margin:22px 0">
        <img src="${values.qrImgUrl}" alt="Mã QR check-in" width="220" height="220" style="width:220px;height:220px;border-radius:12px;border:1px solid #e2e8f0" />
      </div>
      <p style="color:#475569;font-size:13px;text-align:center;margin:0 0 6px">📌 Hoặc vào link sau để hiển thị QR:</p>
      <p style="font-size:12px;text-align:center;word-break:break-all;margin:0">
        <a href="${values.checkinUrl}" style="color:#0f766e">${values.checkinUrl}</a>
      </p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0" />
      <p style="color:#94a3b8;font-size:11px;text-align:center;margin:0">Email này được gửi từ hệ thống đăng ký ${values.title}.</p>
    </div>
  `;
}

export type SendCheckinEmailInput = {
  responseId?: string;
  /** Optional when responseId is provided: the stored email is used instead. */
  to?: string;
  name?: string;
  checkinUrl: string;
  surveyTitle?: string;
  customSubject?: string;
  customBody?: string;
  mode?: string;
  qrStyle?: QRBranding | null;
  answers?: Record<string, unknown>;
  hall?: string;
  origin: string;
  providerOverride?: string | null;
  from?: string | null;
  /** Verified admin actions may explicitly override payment checks; anonymous callers must never bypass unpaid status. */
  allowUnpaid?: boolean;
};

function defaultAddress() {
  const from = process.env.RESEND_FROM || process.env.SMTP_FROM || "";
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim() || "hotro@hoithaotructuyen.net";
}

async function resolveEventSender(
  supabase: NonNullable<ReturnType<typeof createSupabaseAdmin>>,
  surveyId: string,
): Promise<{ from: string | null; replyTo: string | null }> {
  try {
    const { data, error } = await supabase
      .from("events")
      .select("name, from_name, from_email, reply_to")
      .contains("form_ids", JSON.stringify([surveyId]))
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error("resolveEventSender query failed:", error.message);
      return { from: null, replyTo: null };
    }
    const row = data as { name?: string | null; from_name?: string | null; from_email?: string | null; reply_to?: string | null } | null;
    if (!row) return { from: null, replyTo: null };
    // Use the event name as the display name even when no explicit sender email
    // is configured, so recipients see the event instead of the app name.
    const displayName = row.from_name?.trim() || row.name?.trim() || "";
    const address = row.from_email?.trim() || defaultAddress();
    if (!displayName && !row.from_email) return { from: null, replyTo: null };
    return {
      from: displayName ? `${displayName} <${address}>` : address,
      replyTo: row.reply_to || null,
    };
  } catch (error) {
    console.error("resolveEventSender failed:", error instanceof Error ? error.message : error);
    return { from: null, replyTo: null };
  }
}

export type SendCheckinEmailResult = {
  ok: boolean;
  messageId: string | null;
  provider: EmailProviderName;
  error?: string;
};

export async function sendCheckinEmail(input: SendCheckinEmailInput): Promise<SendCheckinEmailResult> {
  const {
    responseId,
    to,
    name,
    checkinUrl,
    surveyTitle,
    customSubject,
    customBody,
    mode,
    qrStyle,
    answers,
    hall,
    origin,
  } = input;

  if ((!to && !responseId) || !checkinUrl) {
    return { ok: false, messageId: null, provider: resolveProvider(input.providerOverride), error: "Missing fields" };
  }

  const supabase = createSupabaseAdmin();
  let resolvedAnswers = (answers ?? {}) as Record<string, unknown>;
  let resolvedHall = String(hall || "");
  let resolvedEmail = String(to || "");
  let resolvedName = String(name || "");
  let resolvedTitle = String(surveyTitle || "Sự kiện");
  let resolvedSubject = String(customSubject || "");
  let resolvedBody = String(customBody || "");
  let resolvedQrStyle = qrStyle as QRBranding | null | undefined;
  let providerOverride = input.providerOverride ?? null;
  let questions: EmailMergeQuestion[] = [];
  let resolvedSurveyId: string | null = null;

  let pdfTemplate: EmailOverlay | null = null;
  let pdfAttach = false;
  let smtpAccountId: string | null = null;

  if (supabase && responseId) {
    const { data: initialResponse, error: responseError } = await supabase
      .from("survey_responses")
      .select("id, survey_id, answers, email, hall, payment_status")
      .eq("id", responseId)
      .maybeSingle();
    let response = initialResponse;

    if (responseError && (responseError.message ?? "").toLowerCase().includes("payment_status")) {
      const fallback = await supabase
        .from("survey_responses")
        .select("id, survey_id, answers, email, hall")
        .eq("id", responseId)
        .maybeSingle();
      response = fallback.data ? { ...fallback.data, payment_status: null } : null;
    }

    if (response) {
      const paymentStatus = (response as { payment_status?: string | null }).payment_status;
      if (!input.allowUnpaid && paymentStatus && paymentStatus !== "paid" && paymentStatus !== "not_required") {
        return {
          ok: false,
          messageId: null,
          provider: resolveProvider(providerOverride),
          error: "Đăng ký chưa hoàn tất thanh toán.",
        };
      }
      resolvedSurveyId = response.survey_id as string;
      resolvedAnswers = (response.answers ?? resolvedAnswers) as Record<string, unknown>;
      resolvedHall = response.hall || resolvedHall;
      // An explicit recipient (only a verified admin can pass one) wins over the
      // stored address; otherwise the registration's own email is used.
      resolvedEmail = resolvedEmail.trim() || response.email || "";
      let { data: survey } = await supabase
        .from("surveys")
        .select("title, email_subject, email_body, checkin_theme, email_provider, pdf_template, pdf_attach_email, smtp_account_id")
        .eq("id", response.survey_id)
        .maybeSingle();
      if (!survey) {
        const fallback = await supabase
          .from("surveys")
          .select("title, email_subject, email_body, checkin_theme, email_provider")
          .eq("id", response.survey_id)
          .maybeSingle();
        survey = fallback.data as typeof survey;
      }
      const { data: questionRows } = await supabase
        .from("survey_questions")
        .select("id, text, type, options")
        .eq("survey_id", response.survey_id)
        .order("position");

      const row = survey as {
        title?: string;
        email_subject?: string | null;
        email_body?: string | null;
        checkin_theme?: unknown;
        email_provider?: string | null;
        pdf_template?: EmailOverlay | null;
        pdf_attach_email?: boolean | null;
        smtp_account_id?: string | null;
      } | null;

      questions = (questionRows ?? []) as EmailMergeQuestion[];
      resolvedTitle = row?.title || resolvedTitle;
      resolvedSubject = resolvedSubject || row?.email_subject || "";
      resolvedBody = resolvedBody || row?.email_body || "";
      resolvedQrStyle = resolvedQrStyle ?? (row?.checkin_theme as { qr?: QRBranding } | null)?.qr;
      providerOverride = providerOverride ?? row?.email_provider ?? null;
      pdfTemplate = row?.pdf_template ?? null;
      pdfAttach = !!row?.pdf_attach_email;
      smtpAccountId = row?.smtp_account_id ?? null;
      // The saved registration is authoritative, including callers that guessed
      // a name before loading question labels (e.g. payment confirmations).
      resolvedName = findAttendeeName(resolvedAnswers, questions);
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
    const detail = resolvedEmail ? `Địa chỉ email không hợp lệ: ${resolvedEmail}` : "Đăng ký này chưa có email.";
    await markEmailStatus(responseId, "failed", detail);
    return { ok: false, messageId: null, provider: resolveProvider(providerOverride), error: detail };
  }

  const isReminder = mode === "reminder";
  const template = parseEmailTemplate(resolvedBody);
  const qrUrl = `${origin}${buildQrImagePath(String(checkinUrl), 220, resolvedQrStyle, "png")}`;
  // Outlook on Windows cannot render SVG, and blocks remote images by default,
  // so attach the QR inline (CID) whenever the email actually uses it.
  const usesQr =
    !resolvedBody.trim() ||
    template.blocks.some((block) => block.type === "qr") ||
    /\{\{qr_image\}\}/.test(resolvedBody);
  let inlineQr: ResendAttachment | null = null;
  let qrImgUrl = qrUrl;
  if (usesQr) {
    try {
      const qrBuffer = await renderQrPng(String(checkinUrl), 220, qrStyleFromBranding(resolvedQrStyle));
      inlineQr = {
        filename: "qr-checkin.png",
        content: qrBuffer.toString("base64"),
        contentId: QR_INLINE_CONTENT_ID,
        contentType: "image/png",
      };
      qrImgUrl = `cid:${QR_INLINE_CONTENT_ID}`;
    } catch (error) {
      console.error("QR inline render failed:", error instanceof Error ? error.message : error);
    }
  }
  const mergeInput = {
    name: resolvedName,
    email: resolvedEmail,
    hall: resolvedHall,
    surveyTitle: resolvedTitle,
    checkinUrl: String(checkinUrl),
    qrImgUrl,
    answers: resolvedAnswers,
    questions,
  };
  const htmlValues = buildMergeValues(mergeInput, true);
  const textValues = buildMergeValues(mergeInput, false);
  // Plain-text version keeps a real URL instead of the CID reference.
  textValues.qr_image = qrUrl;

  let html = await renderCheckinEmailHtml(resolvedBody, htmlValues, qrImgUrl);
  const attachments: ResendAttachment[] = [];
  if (hasOverlayImage(resolvedBody) && template.overlay) {
    try {
      const jpeg = await composeInviteImage(template.overlay, textValues, String(checkinUrl));
      attachments.push(...overlayEmailPayload(jpeg).attachments);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Ghép ảnh thiệp thất bại";
      await markEmailStatus(responseId, "failed", detail);
      return { ok: false, messageId: null, provider: resolveProvider(providerOverride), error: detail };
    }
  }
  if (template.attachments && template.attachments.length > 0) {
    try {
      attachments.push(...await fetchFileAttachments(template.attachments));
    } catch (error) {
      // Never send an invitation silently missing the program/agenda file.
      const detail = error instanceof Error ? error.message : "Không tải được tệp đính kèm.";
      await markEmailStatus(responseId, "failed", detail);
      return { ok: false, messageId: null, provider: resolveProvider(providerOverride), error: detail };
    }
  }

  // Personalized invitation PDF (background + name + QR) attached per recipient.
  if (pdfAttach && pdfTemplate?.imageUrl) {
    try {
      const pdfBuffer = await composeInvitePdf(pdfTemplate, textValues, String(checkinUrl));
      attachments.push({
        filename: `${sanitizePdfName(textValues.name || resolvedName)}.pdf`,
        content: pdfBuffer.toString("base64"),
        contentType: "application/pdf",
      });
    } catch (error) {
      console.error("Invite PDF attach failed:", error);
      const detail = error instanceof Error ? error.message : "Không tạo được PDF thiệp mời.";
      await markEmailStatus(responseId, "failed", detail);
      return { ok: false, messageId: null, provider: resolveProvider(providerOverride), error: detail };
    }
  }
  if (!html && attachments.length === 0) {
    html = defaultHtml({
      heading: isReminder ? "🔔 Nhắc lịch sự kiện" : "✅ Xác nhận đăng ký thành công",
      intro: isReminder
        ? "Sự kiện sắp diễn ra. Vui lòng mang theo mã QR check-in bên dưới khi tham dự."
        : "Đăng ký của bạn đã được ghi nhận. Vui lòng xuất trình mã QR bên dưới khi đến sự kiện.",
      title: htmlValues.survey_title,
      name: htmlValues.name,
      qrImgUrl: htmlValues.qr_image,
      checkinUrl: htmlValues.checkin_url,
    });
  }
  if (inlineQr) attachments.push(inlineQr);

  const subject = resolvedSubject
    ? fillMergeTokens(resolvedSubject, textValues).trim()
    : isReminder
      ? `🔔 Nhắc lịch: ${resolvedTitle}`
      : `✅ Mã check-in: ${resolvedTitle}`;

  const text = stripHtml(html) || [
    isReminder ? "Nhắc lịch sự kiện" : "Xác nhận đăng ký thành công",
    resolvedTitle,
    `Xin chào ${textValues.name}`,
    `Link check-in: ${checkinUrl}`,
  ].join("\n");

  await markEmailStatus(responseId, "pending");

  let fromOverride = input.from?.trim() || null;
  let replyToOverride: string | null = null;
  // Per-event sender works with Resend (verified domain). SMTP relays (e.g.
  // Gmail) only allow sending as the authenticated account, so skip it there.
  if (supabase && resolvedSurveyId && resolveProvider(providerOverride) === "resend") {
    const sender = await resolveEventSender(supabase, resolvedSurveyId);
    if (sender.from) {
      fromOverride = sender.from;
      replyToOverride = sender.replyTo;
    }
  }

  // Tài khoản SMTP riêng của khách (ví dụ Microsoft 365) — mật khẩu giải mã
  // ở server, không bao giờ gửi xuống trình duyệt.
  let smtpAccount: SmtpAccount | null = null;
  if (supabase && smtpAccountId && resolveProvider(providerOverride) === "smtp") {
    smtpAccount = await loadSmtpAccountById(supabase, smtpAccountId);
    if (!smtpAccount) {
      const detail = "Không mở được tài khoản SMTP đã chọn. Vào Cài đặt → Tài khoản SMTP để nhập lại mật khẩu.";
      await markEmailStatus(responseId, "failed", detail);
      return { ok: false, messageId: null, provider: "smtp", error: detail };
    }
  }

  // Với SMTP (nhất là Outlook/M365), nhiều nơi chặn ảnh inline: đính thêm QR
  // dưới dạng file PNG để khách vẫn mở và quét được.
  if (smtpAccount || resolveProvider(providerOverride) === "smtp") {
    const qrFile = attachments.find((item) => item.contentId === QR_INLINE_CONTENT_ID);
    if (qrFile) {
      attachments.push({ ...qrFile, filename: "ma-qr-check-in.png", contentId: undefined });
    }
  }

  const result = await sendEmail({
    ...(fromOverride ? { from: fromOverride } : {}),
    ...(replyToOverride ? { replyTo: replyToOverride } : {}),
    to: resolvedEmail,
    subject,
    html,
    text,
    ...(attachments.length > 0 ? { attachments } : {}),
    headers: { "X-Entity-Ref-ID": `form-cme-${Date.now()}` },
  }, providerOverride, { smtpAccount });

  if (!result.ok) {
    await markEmailStatus(responseId, "failed", result.error, null, result.provider);
    return result;
  }

  await markEmailStatus(responseId, "sent", undefined, result.messageId, result.provider);
  return result;
}
