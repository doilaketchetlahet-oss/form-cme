"use client";

import React, { useState } from "react";
import { CheckCircle2, CreditCard, Loader2, PlusCircle, Sparkles, AlertTriangle } from "lucide-react";
import { createItemId } from "@/lib/landing/defaults";
import type {
  AboutSection,
  AboutSectionData,
  AgendaDay,
  AgendaItem,
  AgendaSection,
  AgendaSectionData,
  AgendaSessionTag,
  CountdownSection,
  CountdownSectionData,
  HeroSection,
  HeroSectionData,
  HighlightFeatureItem,
  HighlightsSection,
  HighlightsSectionData,
  HighlightStatItem,
  LandingSection,
  LandingSurveySummary,
  RegistrationSection,
  RegistrationSectionData,
  SpeakerItem,
  SpeakersSection,
  SpeakersSectionData,
  TicketActionType,
  TicketsSection,
  TicketsSectionData,
  TicketTierItem,
} from "@/lib/landing/types";
import {
  CtaLinkField,
  DateTimeIsoField,
  IconPickerField,
  ImageUploadField,
  InspectorGroup,
  RepeatableList,
  SegmentedControl,
  SelectField,
  StringListField,
  TextAreaField,
  TextField,
  ToggleField,
  VariantCardsField,
} from "./InspectorFields";

export type BlockGroupASection =
  | HeroSection
  | CountdownSection
  | HighlightsSection
  | AboutSection
  | AgendaSection
  | SpeakersSection
  | TicketsSection
  | RegistrationSection;

export interface ContentInspectorsAProps {
  section: BlockGroupASection;
  surveys: LandingSurveySummary[];
  primarySurveyId: string | null;
  onUpdateSection: (updater: (prev: LandingSection) => LandingSection) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
  onQuickCreateForm?: () => Promise<void> | void;
}

const AGENDA_TAG_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Không gắn nhãn" },
  { value: "keynote", label: "Báo cáo chính (Keynote)" },
  { value: "session", label: "Phiên chuyên đề" },
  { value: "registration", label: "Đón tiếp & Check-in" },
  { value: "break", label: "Giải lao / Triển lãm" },
  { value: "gala", label: "Tiệc Gala / Kết nối" },
];

const AGENDA_TAG_LABELS: Record<string, string> = {
  keynote: "Keynote",
  session: "Chuyên đề",
  registration: "Đón tiếp",
  break: "Giải lao",
  gala: "Gala",
};

const ACADEMIC_TITLE_PRESETS = ["GS.TS.BS", "PGS.TS.BS", "TS.BS.CKII", "TS.BS", "BS.CKII", "ThS.BS"];

function formatVnd(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "";
  return `${new Intl.NumberFormat("vi-VN").format(amount)}đ`;
}

// ─── Registration Quick-Create Wrapper ───────────────────────────────────────

function RegistrationBlockInspector({
  data,
  surveys,
  primarySurveyId,
  patch,
  onQuickCreateForm,
}: {
  data: RegistrationSectionData;
  surveys: LandingSurveySummary[];
  primarySurveyId: string | null;
  patch: (p: Partial<RegistrationSectionData>) => void;
  onQuickCreateForm?: () => Promise<void> | void;
}) {
  const [creating, setCreating] = useState(false);

  const primarySurvey = surveys.find((s) => s.id === primarySurveyId) ?? null;
  const effectiveSurveyId = data.surveyId ?? primarySurveyId;
  const effectiveSurvey = surveys.find((s) => s.id === effectiveSurveyId) ?? null;

  const surveyOptions = surveys.map((s) => {
    const tags: string[] = [];
    if (s.id === primarySurveyId) tags.push("Form chính");
    if (s.paymentEnabled) tags.push("PayOS");
    if (s.isClosed) tags.push("Đã đóng");
    const suffix = tags.length > 0 ? ` (${tags.join(" · ")})` : "";
    return { value: s.id, label: `${s.title}${suffix}` };
  });

  const handleQuickCreate = async () => {
    if (!onQuickCreateForm || creating) return;
    setCreating(true);
    try {
      await onQuickCreateForm();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      <InspectorGroup title="Bố cục & Tiêu đề">
        <VariantCardsField<RegistrationSectionData["variant"]>
          value={data.variant}
          onChange={(variant) => patch({ variant })}
          columns={3}
          options={[
            { value: "split", label: "Chia 2 cột", description: "Thông tin + Form" },
            { value: "centered_card", label: "Thẻ giữa", description: "Tập trung Form" },
            { value: "modal_trigger", label: "Mở hộp thoại", description: "Nút bấm mở Form" },
          ]}
        />
        <TextField
          label="Nhãn nhỏ (Eyebrow)"
          value={data.eyebrow}
          onChange={(eyebrow) => patch({ eyebrow })}
          placeholder="ĐĂNG KÝ TRỰC TUYẾN"
          maxLength={80}
        />
        <TextField
          label="Tiêu đề chính"
          value={data.heading}
          onChange={(heading) => patch({ heading })}
          placeholder="Hoàn tất đăng ký & nhận mã QR Check-in"
          maxLength={180}
        />
        <TextAreaField
          label="Mô tả ngắn"
          value={data.subheading}
          onChange={(subheading) => patch({ subheading })}
          rows={3}
          maxLength={500}
        />
        {data.variant === "modal_trigger" && (
          <TextField
            label="Nhãn nút mở hộp thoại đăng ký"
            value={data.modalButtonLabel ?? ""}
            onChange={(modalButtonLabel) => patch({ modalButtonLabel })}
            placeholder="Mở biểu mẫu đăng ký"
            maxLength={80}
          />
        )}
      </InspectorGroup>

      <InspectorGroup
        title="Biểu mẫu đăng ký & PayOS"
        description="Gắn trực tiếp biểu mẫu đăng ký của sự kiện vào khối này"
      >
        <SelectField
          label="Biểu mẫu hiển thị"
          value={data.surveyId ?? ""}
          onChange={(val) => patch({ surveyId: val || null })}
          placeholder={
            primarySurvey
              ? `Dùng Form chính của Sự kiện (${primarySurvey.title})`
              : "Dùng Form chính của Sự kiện"
          }
          options={surveyOptions}
        />

        {effectiveSurvey ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 text-[12px]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">
                  {effectiveSurvey.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {effectiveSurvey.paymentEnabled ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                      <CreditCard className="h-3 w-3" />
                      PayOS bật
                      {effectiveSurvey.pricingMode === "by_choice"
                        ? " · Theo hạng vé"
                        : effectiveSurvey.paymentAmount
                          ? ` · ${formatVnd(effectiveSurvey.paymentAmount)}`
                          : ""}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                      <CheckCircle2 className="h-3 w-3 text-[#0284C7]" />
                      Miễn phí / Không thu phí
                    </span>
                  )}
                  {effectiveSurvey.isClosed && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                      <AlertTriangle className="h-3 w-3" />
                      Form đang đóng
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[12px] text-amber-800">
            Sự kiện chưa có Form đăng ký chính. Chọn một form ở trên hoặc tạo nhanh bên dưới.
          </div>
        )}

        {onQuickCreateForm && (
          <button
            type="button"
            disabled={creating}
            onClick={handleQuickCreate}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#0284C7] bg-sky-50/70 px-3 text-[12px] font-semibold text-[#0284C7] transition-colors hover:bg-sky-100/70 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PlusCircle className="h-3.5 w-3.5" />
            )}
            {creating ? "Đang tạo biểu mẫu..." : "Tạo nhanh Form đăng ký mới"}
          </button>
        )}

        <ToggleField
          label="Ẩn phần đầu mặc định của biểu mẫu"
          description="Tránh lặp lại tiêu đề & mô tả khi đã hiển thị trên khối Landing Page"
          checked={data.hideFormHeader}
          onChange={(hideFormHeader) => patch({ hideFormHeader })}
        />
      </InspectorGroup>

      <InspectorGroup title="Cam kết, Thanh toán & Hỗ trợ" collapsible defaultOpen={false}>
        <StringListField
          label="Điểm tin cậy (Trust badges)"
          items={data.trustBadges}
          onChange={(trustBadges) => patch({ trustBadges })}
          placeholder="Ví dụ: Xác nhận tức thì kèm mã QR qua Email"
          addLabel="Thêm dòng cam kết"
          maxItems={6}
        />
        <TextAreaField
          label="Ghi chú thanh toán / hóa đơn"
          value={data.paymentNote}
          onChange={(paymentNote) => patch({ paymentNote })}
          rows={3}
          maxLength={600}
        />
        <div className="grid grid-cols-2 gap-2">
          <TextField
            label="Hotline hỗ trợ"
            value={data.supportHotline}
            onChange={(supportHotline) => patch({ supportHotline })}
            placeholder="0900 000 000"
            type="tel"
            maxLength={60}
          />
          <TextField
            label="Email hỗ trợ"
            value={data.supportEmail}
            onChange={(supportEmail) => patch({ supportEmail })}
            placeholder="banthuky@hoithao.vn"
            type="email"
            maxLength={120}
          />
        </div>
        <TextField
          label="Liên kết Zalo hỗ trợ"
          value={data.supportZaloUrl ?? ""}
          onChange={(val) => patch({ supportZaloUrl: val.trim() ? val : null })}
          placeholder="https://zalo.me/..."
          type="url"
        />
      </InspectorGroup>
    </div>
  );
}

// ─── Main Dispatcher for Blocks 1–8 ──────────────────────────────────────────

export function ContentInspectorsA({
  section,
  surveys,
  primarySurveyId,
  onUpdateSection,
  onUploadAsset,
  onQuickCreateForm,
}: ContentInspectorsAProps) {
  switch (section.type) {
    // ── 1. HERO ──────────────────────────────────────────────────────────────
    case "hero": {
      const data = section.data;
      const patch = (p: Partial<HeroSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "hero" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Nội dung chính">
            <VariantCardsField<HeroSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "split", label: "Chia 2 cột", description: "Chữ trái · Ảnh/Thẻ phải" },
                { value: "centered", label: "Canh giữa", description: "Nổi bật tiêu đề trung tâm" },
                { value: "fullbleed", label: "Toàn màn hình", description: "Banner sự kiện lớn" },
                { value: "editorial", label: "Biên tập", description: "Phong cách tạp chí học thuật" },
              ]}
            />
            <TextField
              label="Nhãn sự kiện (Badge)"
              value={data.badge}
              onChange={(badge) => patch({ badge })}
              placeholder="HỘI NGHỊ KHOA HỌC · CẤP CHỨNG CHỈ CME"
              maxLength={120}
            />
            <TextAreaField
              label="Tiêu đề chính (Headline)"
              value={data.headline}
              onChange={(headline) => patch({ headline })}
              rows={2}
              maxLength={220}
            />
            <TextAreaField
              label="Mô tả ngắn (Subheadline)"
              value={data.subheadline}
              onChange={(subheadline) => patch({ subheadline })}
              rows={3}
              maxLength={600}
            />
          </InspectorGroup>

          <InspectorGroup title="Thời gian, Địa điểm & Đếm ngược">
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label="Ngày diễn ra"
                value={data.eventDateLabel}
                onChange={(eventDateLabel) => patch({ eventDateLabel })}
                placeholder="15/08/2026"
                maxLength={100}
              />
              <TextField
                label="Khung giờ"
                value={data.eventTimeLabel}
                onChange={(eventTimeLabel) => patch({ eventTimeLabel })}
                placeholder="08:00 – 17:30"
                maxLength={100}
              />
            </div>
            <TextField
              label="Địa điểm tổ chức"
              value={data.venueLabel}
              onChange={(venueLabel) => patch({ venueLabel })}
              placeholder="Trung tâm Hội nghị Quốc tế, TP. HCM"
              maxLength={200}
            />
            <ToggleField
              label="Hiển thị đồng hồ đếm ngược"
              description="Đếm ngược trực tiếp ngay trong khối Hero"
              checked={data.showCountdown}
              onChange={(showCountdown) => patch({ showCountdown })}
            />
            {data.showCountdown && (
              <DateTimeIsoField
                label="Thời điểm khai mạc (ISO)"
                value={data.countdownTargetIso}
                onChange={(countdownTargetIso) => patch({ countdownTargetIso })}
              />
            )}
            <StringListField
              label="Thẻ điểm nổi bật (Chips)"
              items={data.highlightChips}
              onChange={(highlightChips) => patch({ highlightChips })}
              placeholder="Ví dụ: Cấp chứng chỉ CME"
              addLabel="Thêm thẻ điểm nhấn"
              maxItems={6}
            />
          </InspectorGroup>

          <InspectorGroup title="Nút kêu gọi hành động (CTA)">
            <CtaLinkField
              label="Nút hành động chính"
              value={data.primaryCta}
              onChange={(next) => {
                if (next) patch({ primaryCta: next });
              }}
            />
            <CtaLinkField
              label="Nút hành động phụ"
              optional
              value={data.secondaryCta}
              defaultValue={{ label: "Xem chương trình", href: "#chuong-trinh" }}
              onChange={(secondaryCta) => patch({ secondaryCta })}
            />
          </InspectorGroup>

          <InspectorGroup title="Hình ảnh / Video Hero">
            <SegmentedControl<HeroSectionData["mediaType"]>
              label="Loại khung truyền thông"
              value={data.mediaType}
              onChange={(mediaType) => patch({ mediaType })}
              options={[
                { value: "image", label: "Ảnh" },
                { value: "video", label: "Video" },
                { value: "card", label: "Thẻ tin" },
                { value: "none", label: "Ẩn" },
              ]}
            />
            {data.mediaType === "image" && (
              <>
                <ImageUploadField
                  label="Ảnh Hero"
                  value={data.mediaUrl}
                  onChange={(mediaUrl) => patch({ mediaUrl })}
                  onUploadAsset={onUploadAsset}
                  slot="hero"
                  hint="Tỷ lệ 16:10 hoặc 4:3, rõ nét trên cả desktop và di động."
                />
                <TextField
                  label="Mô tả ảnh (Alt text)"
                  value={data.mediaAlt}
                  onChange={(mediaAlt) => patch({ mediaAlt })}
                  placeholder="Ảnh hội nghị khoa học"
                  maxLength={180}
                />
              </>
            )}
            {data.mediaType === "video" && (
              <>
                <TextField
                  label="Liên kết Video (YouTube hoặc MP4)"
                  value={data.mediaUrl ?? ""}
                  onChange={(val) => patch({ mediaUrl: val.trim() ? val : null })}
                  placeholder="https://www.youtube.com/watch?v=... hoặc https://.../video.mp4"
                  type="url"
                />
                <ImageUploadField
                  label="Ảnh bìa Video (Poster)"
                  value={data.videoPosterUrl}
                  onChange={(videoPosterUrl) => patch({ videoPosterUrl })}
                  onUploadAsset={onUploadAsset}
                  slot="hero"
                />
                <TextField
                  label="Mô tả video (Alt text)"
                  value={data.mediaAlt}
                  onChange={(mediaAlt) => patch({ mediaAlt })}
                  maxLength={180}
                />
              </>
            )}
            {data.mediaType === "card" && (
              <>
                <ImageUploadField
                  label="Ảnh minh họa thẻ sự kiện (tùy chọn)"
                  value={data.mediaUrl}
                  onChange={(mediaUrl) => patch({ mediaUrl })}
                  onUploadAsset={onUploadAsset}
                  slot="hero"
                  hint="Để trống để hiển thị thẻ tóm tắt ngày giờ & địa điểm tự động."
                />
                <TextField
                  label="Mô tả ảnh (Alt text)"
                  value={data.mediaAlt}
                  onChange={(mediaAlt) => patch({ mediaAlt })}
                  maxLength={180}
                />
              </>
            )}
          </InspectorGroup>
        </div>
      );
    }

    // ── 2. COUNTDOWN ─────────────────────────────────────────────────────────
    case "countdown": {
      const data = section.data;
      const patch = (p: Partial<CountdownSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "countdown" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );
      const hasCta = Boolean((data.ctaLabel ?? "").trim());

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Đồng hồ đếm ngược">
            <VariantCardsField<CountdownSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "bar", label: "Thanh ngang" },
                { value: "cards", label: "Thẻ ô số" },
                { value: "minimal", label: "Tối giản" },
              ]}
            />
            <TextField
              label="Tiêu đề"
              value={data.title}
              onChange={(title) => patch({ title })}
              placeholder="Đếm ngược tới ngày khai mạc"
              maxLength={160}
            />
            <TextField
              label="Phụ đề"
              value={data.subtitle}
              onChange={(subtitle) => patch({ subtitle })}
              placeholder="15/08/2026 · Trung tâm Hội nghị"
              maxLength={240}
            />
            <DateTimeIsoField
              label="Mốc thời gian mục tiêu"
              value={data.targetIso}
              onChange={(targetIso) => patch({ targetIso })}
            />
            <TextField
              label="Thông báo khi đã tới giờ"
              value={data.expiredMessage}
              onChange={(expiredMessage) => patch({ expiredMessage })}
              placeholder="Sự kiện đang diễn ra — Chào mừng Quý đại biểu!"
              maxLength={200}
            />
          </InspectorGroup>

          <InspectorGroup title="Nút hành động (Tùy chọn)">
            <CtaLinkField
              label="Hiển thị nút CTA đi kèm"
              optional
              value={
                hasCta
                  ? { label: data.ctaLabel ?? "", href: data.ctaHref ?? "#dang-ky" }
                  : null
              }
              defaultValue={{ label: "Giữ chỗ ngay", href: "#dang-ky" }}
              onChange={(next) =>
                patch({
                  ctaLabel: next ? next.label : undefined,
                  ctaHref: next ? next.href : undefined,
                })
              }
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 3. HIGHLIGHTS ────────────────────────────────────────────────────────
    case "highlights": {
      const data = section.data;
      const patch = (p: Partial<HighlightsSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "highlights" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<HighlightsSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "stats_and_cards", label: "Số liệu + Thẻ" },
                { value: "stats_only", label: "Chỉ số liệu" },
                { value: "cards_only", label: "Chỉ thẻ" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextField
              label="Tiêu đề chính"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              maxLength={180}
            />
            <TextAreaField
              label="Mô tả ngắn"
              value={data.subheading}
              onChange={(subheading) => patch({ subheading })}
              rows={2}
              maxLength={400}
            />
            <SegmentedControl<2 | 3 | 4>
              label="Số cột hiển thị trên Desktop"
              value={data.columns}
              onChange={(columns) => patch({ columns })}
              options={[
                { value: 2, label: "2 cột" },
                { value: 3, label: "3 cột" },
                { value: 4, label: "4 cột" },
              ]}
            />
          </InspectorGroup>

          {data.variant !== "cards_only" && (
            <InspectorGroup title="Con số nổi bật (Stats)">
              <RepeatableList<HighlightStatItem>
                items={data.stats}
                onChange={(stats) => patch({ stats })}
                maxItems={8}
                addLabel="Thêm chỉ số"
                emptyText="Chưa có số liệu nào."
                createItem={() => ({
                  id: createItemId("stat"),
                  value: "100",
                  suffix: "+",
                  label: "Chỉ số mới",
                })}
                getItemTitle={(item) => `${item.value}${item.suffix ?? ""}`}
                getItemSubtitle={(item) => item.label}
                renderItem={(item, _idx, update) => (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <TextField
                        label="Giá trị"
                        value={item.value}
                        onChange={(value) => update({ value })}
                        placeholder="500"
                        maxLength={24}
                      />
                      <TextField
                        label="Hậu tố (tùy chọn)"
                        value={item.suffix ?? ""}
                        onChange={(suffix) => update({ suffix: suffix || undefined })}
                        placeholder="+ hoặc tiết"
                        maxLength={24}
                      />
                    </div>
                    <TextField
                      label="Nhãn mô tả"
                      value={item.label}
                      onChange={(label) => update({ label })}
                      placeholder="Đại biểu tham dự"
                      maxLength={80}
                    />
                  </>
                )}
              />
            </InspectorGroup>
          )}

          {data.variant !== "stats_only" && (
            <InspectorGroup title="Thẻ điểm nhấn (Features)">
              <RepeatableList<HighlightFeatureItem>
                items={data.features}
                onChange={(features) => patch({ features })}
                maxItems={12}
                addLabel="Thêm thẻ điểm nhấn"
                emptyText="Chưa có thẻ tính năng nào."
                createItem={() => ({
                  id: createItemId("feat"),
                  icon: "sparkles",
                  title: "Điểm nổi bật mới",
                  description: "Mô tả ngắn gọn giá trị dành cho đại biểu.",
                })}
                getItemTitle={(item) => item.title}
                getItemSubtitle={(item) => item.description}
                renderItem={(item, _idx, update) => (
                  <>
                    <IconPickerField
                      label="Biểu tượng"
                      value={item.icon}
                      onChange={(icon) => update({ icon })}
                    />
                    <TextField
                      label="Tiêu đề thẻ"
                      value={item.title}
                      onChange={(title) => update({ title })}
                      maxLength={120}
                    />
                    <TextAreaField
                      label="Mô tả"
                      value={item.description}
                      onChange={(description) => update({ description })}
                      rows={3}
                      maxLength={400}
                    />
                  </>
                )}
              />
            </InspectorGroup>
          )}
        </div>
      );
    }

    // ── 4. ABOUT ─────────────────────────────────────────────────────────────
    case "about": {
      const data = section.data;
      const patch = (p: Partial<AboutSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "about" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Nội dung giới thiệu">
            <VariantCardsField<AboutSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "split_image_right", label: "Ảnh bên phải", description: "Chữ trái · Ảnh phải" },
                { value: "split_image_left", label: "Ảnh bên trái", description: "Ảnh trái · Chữ phải" },
                { value: "single_column", label: "Một cột", description: "Tập trung văn bản" },
                { value: "editorial_callout", label: "Kèm khung CME", description: "Nổi bật thông tin CME" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextField
              label="Tiêu đề chính"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              maxLength={200}
            />
            <StringListField
              label="Các đoạn văn giới thiệu"
              items={data.paragraphs}
              onChange={(paragraphs) => patch({ paragraphs })}
              placeholder="Nhập đoạn văn mô tả sự kiện..."
              addLabel="Thêm đoạn văn"
              maxItems={10}
              multiline
            />
            <StringListField
              label="Danh sách gạch đầu dòng"
              items={data.bullets}
              onChange={(bullets) => patch({ bullets })}
              placeholder="Ý chính nổi bật..."
              addLabel="Thêm gạch đầu dòng"
              maxItems={12}
            />
          </InspectorGroup>

          <InspectorGroup title="Hình ảnh minh họa">
            <ImageUploadField
              label="Ảnh giới thiệu"
              value={data.imageUrl}
              onChange={(imageUrl) => patch({ imageUrl })}
              onUploadAsset={onUploadAsset}
              slot="section"
            />
            <TextField
              label="Chú thích ảnh"
              value={data.imageCaption}
              onChange={(imageCaption) => patch({ imageCaption })}
              placeholder="Trung tâm Hội nghị"
              maxLength={180}
            />
          </InspectorGroup>

          <InspectorGroup title="Khung nhấn CME / Lưu ý quan trọng">
            <ToggleField
              label="Hiển thị khung thông tin CME"
              checked={data.callout.enabled}
              onChange={(enabled) =>
                patch({ callout: { ...data.callout, enabled } })
              }
            />
            {data.callout.enabled && (
              <>
                <TextField
                  label="Nhãn khung (Badge)"
                  value={data.callout.badge}
                  onChange={(badge) =>
                    patch({ callout: { ...data.callout, badge } })
                  }
                  placeholder="THÔNG TIN CẤP CME"
                  maxLength={80}
                />
                <TextField
                  label="Tiêu đề khung"
                  value={data.callout.title}
                  onChange={(title) =>
                    patch({ callout: { ...data.callout, title } })
                  }
                  maxLength={180}
                />
                <TextAreaField
                  label="Nội dung chi tiết"
                  value={data.callout.body}
                  onChange={(body) =>
                    patch({ callout: { ...data.callout, body } })
                  }
                  rows={3}
                  maxLength={800}
                />
              </>
            )}
          </InspectorGroup>

          <InspectorGroup title="Nút hành động (Tùy chọn)">
            <CtaLinkField
              label="Nút CTA"
              optional
              value={data.cta}
              defaultValue={{ label: "Đăng ký tham dự", href: "#dang-ky" }}
              onChange={(cta) => patch({ cta })}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 5. AGENDA ────────────────────────────────────────────────────────────
    case "agenda": {
      const data = section.data;
      const patch = (p: Partial<AgendaSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "agenda" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tài liệu chương trình">
            <VariantCardsField<AgendaSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "timeline", label: "Timeline" },
                { value: "cards", label: "Thẻ phiên" },
                { value: "compact_table", label: "Bảng gọn" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextField
              label="Tiêu đề chính"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              maxLength={180}
            />
            <TextAreaField
              label="Mô tả ngắn"
              value={data.subheading}
              onChange={(subheading) => patch({ subheading })}
              rows={2}
              maxLength={400}
            />
            <ImageUploadField
              label="Tài liệu chương trình (PDF Brochure)"
              kind="pdf"
              slot="brochure"
              value={data.brochurePdfUrl}
              onChange={(brochurePdfUrl) => patch({ brochurePdfUrl })}
              onUploadAsset={onUploadAsset}
              hint="Tải tệp PDF tối đa 10 MB hoặc dán đường dẫn PDF để đại biểu tải về."
            />
          </InspectorGroup>

          <InspectorGroup
            title="Lịch trình theo ngày"
            description="Quản lý từng ngày, bộ lọc hội trường và danh sách phiên báo cáo"
          >
            <RepeatableList<AgendaDay>
              items={data.days}
              onChange={(days) => patch({ days })}
              maxItems={7}
              defaultOpenFirst
              addLabel="Thêm ngày chương trình"
              emptyText="Chưa có ngày lịch trình nào."
              createItem={() => ({
                id: createItemId("day"),
                label: `Ngày ${data.days.length + 1}`,
                dateLabel: "",
                tracks: [],
                items: [
                  {
                    id: createItemId("ag"),
                    startTime: "08:00",
                    endTime: "09:00",
                    title: "Phiên báo cáo mới",
                    hall: "Hội trường A",
                    tag: "session",
                  },
                ],
              })}
              getItemTitle={(day) => day.label}
              getItemSubtitle={(day) =>
                [day.dateLabel, `${day.items.length} phiên`].filter(Boolean).join(" · ")
              }
              renderItem={(day, _dayIdx, updateDay) => (
                <>
                  <TextField
                    label="Tên ngày / Tab"
                    value={day.label}
                    onChange={(label) => updateDay({ label })}
                    placeholder="Ngày 1 · Toàn thể & Chuyên đề"
                    maxLength={80}
                  />
                  <TextField
                    label="Ngày hiển thị"
                    value={day.dateLabel}
                    onChange={(dateLabel) => updateDay({ dateLabel })}
                    placeholder="15/08/2026"
                    maxLength={60}
                  />
                  <StringListField
                    label="Nhóm lọc / Hội trường (Tracks)"
                    items={day.tracks}
                    onChange={(tracks) => updateDay({ tracks })}
                    placeholder="Ví dụ: Hội trường A"
                    addLabel="Thêm hội trường / track"
                    maxItems={10}
                    hint="Hiển thị các nút lọc nhanh phía trên danh sách phiên của ngày này."
                  />

                  <div className="pt-1">
                    <RepeatableList<AgendaItem>
                      label="Danh sách phiên / mốc thời gian"
                      items={day.items}
                      onChange={(items) => updateDay({ items })}
                      maxItems={40}
                      compact
                      addLabel="Thêm phiên báo cáo"
                      emptyText="Chưa có phiên nào trong ngày này."
                      createItem={() => ({
                        id: createItemId("ag"),
                        startTime: "09:00",
                        endTime: "10:00",
                        title: "Phiên chuyên đề",
                        hall: day.tracks[0] || "",
                        track: day.tracks[0] || undefined,
                        tag: "session",
                      })}
                      getItemTitle={(it) => it.title}
                      getItemSubtitle={(it) => {
                        const time = [it.startTime, it.endTime].filter(Boolean).join(" – ");
                        const tagText = it.tag ? AGENDA_TAG_LABELS[it.tag] : "";
                        return [time, it.hall, tagText].filter(Boolean).join(" · ");
                      }}
                      renderItem={(it, _itIdx, updateItem) => (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <TextField
                              label="Bắt đầu"
                              value={it.startTime}
                              onChange={(startTime) => updateItem({ startTime })}
                              placeholder="08:00"
                              maxLength={20}
                            />
                            <TextField
                              label="Kết thúc"
                              value={it.endTime}
                              onChange={(endTime) => updateItem({ endTime })}
                              placeholder="09:00"
                              maxLength={20}
                            />
                          </div>
                          <TextField
                            label="Tên phiên / bài báo cáo"
                            value={it.title}
                            onChange={(title) => updateItem({ title })}
                            maxLength={220}
                          />
                          <SelectField
                            label="Phân loại phiên (Tag)"
                            value={it.tag ?? ""}
                            onChange={(val) =>
                              updateItem({
                                tag: (val || undefined) as AgendaSessionTag | undefined,
                              })
                            }
                            options={AGENDA_TAG_OPTIONS}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <TextField
                              label="Hội trường / Phòng"
                              value={it.hall ?? ""}
                              onChange={(val) => updateItem({ hall: val || undefined })}
                              placeholder="Hội trường A"
                              maxLength={80}
                            />
                            <TextField
                              label="Nhánh lọc (Track)"
                              value={it.track ?? ""}
                              onChange={(val) => updateItem({ track: val || undefined })}
                              placeholder="Hội trường A"
                              maxLength={80}
                            />
                          </div>
                          {day.tracks.filter(Boolean).length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {day.tracks.filter(Boolean).map((tr) => (
                                <button
                                  key={tr}
                                  type="button"
                                  onClick={() => updateItem({ track: tr, hall: it.hall || tr })}
                                  className={`rounded-md border px-1.5 py-0.5 text-[11px] ${
                                    it.track === tr
                                      ? "border-[#0284C7] bg-sky-50 font-medium text-[#0284C7]"
                                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                                  }`}
                                >
                                  {tr}
                                </button>
                              ))}
                            </div>
                          )}
                          <TextField
                            label="Báo cáo viên / Chủ tọa"
                            value={it.speakerNames ?? ""}
                            onChange={(val) => updateItem({ speakerNames: val || undefined })}
                            placeholder="GS.TS Nguyễn Văn A..."
                            maxLength={200}
                          />
                          <TextAreaField
                            label="Mô tả ngắn"
                            value={it.description ?? ""}
                            onChange={(val) => updateItem({ description: val || undefined })}
                            rows={2}
                            maxLength={800}
                          />
                        </>
                      )}
                    />
                  </div>
                </>
              )}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 6. SPEAKERS ──────────────────────────────────────────────────────────
    case "speakers": {
      const data = section.data;
      const patch = (p: Partial<SpeakersSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "speakers" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<SpeakersSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "grid", label: "Lưới thẻ" },
                { value: "featured_keynotes", label: "Nổi bật chính" },
                { value: "compact_list", label: "Danh sách" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextField
              label="Tiêu đề chính"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              maxLength={180}
            />
            <TextAreaField
              label="Mô tả ngắn"
              value={data.subheading}
              onChange={(subheading) => patch({ subheading })}
              rows={2}
              maxLength={400}
            />
            <SegmentedControl<2 | 3 | 4>
              label="Số cột trên Desktop"
              value={data.columns}
              onChange={(columns) => patch({ columns })}
              options={[
                { value: 2, label: "2 cột" },
                { value: 3, label: "3 cột" },
                { value: 4, label: "4 cột" },
              ]}
            />
            <ToggleField
              label="Mở hộp thoại xem tiểu sử đầy đủ"
              description="Cho phép đại biểu bấm vào thẻ diễn giả để đọc tiểu sử chi tiết"
              checked={data.showBioModal}
              onChange={(showBioModal) => patch({ showBioModal })}
            />
          </InspectorGroup>

          <InspectorGroup title="Danh sách Báo cáo viên & Chủ tọa">
            <RepeatableList<SpeakerItem>
              items={data.items}
              onChange={(items) => patch({ items })}
              maxItems={60}
              addLabel="Thêm diễn giả"
              emptyText="Chưa có diễn giả nào."
              createItem={() => ({
                id: createItemId("spk"),
                name: "Báo cáo viên mới",
                academicTitle: "TS.BS",
                role: "Báo cáo viên chuyên đề",
                organization: "Bệnh viện / Đơn vị công tác",
                topic: "",
                bio: "",
                avatarUrl: null,
                featured: false,
              })}
              getItemTitle={(sp) =>
                [sp.academicTitle, sp.name].filter(Boolean).join(" ") || "Diễn giả"
              }
              getItemSubtitle={(sp) =>
                [sp.role, sp.organization, sp.featured ? "Nổi bật" : ""]
                  .filter(Boolean)
                  .join(" · ")
              }
              renderItem={(sp, _idx, update) => (
                <>
                  <ImageUploadField
                    label="Ảnh chân dung"
                    value={sp.avatarUrl}
                    onChange={(avatarUrl) => update({ avatarUrl })}
                    onUploadAsset={onUploadAsset}
                    slot="avatar"
                    hint="Ảnh vuông (1:1) sẽ hiển thị cân đối nhất."
                  />
                  <div>
                    <TextField
                      label="Học hàm / Học vị"
                      value={sp.academicTitle}
                      onChange={(academicTitle) => update({ academicTitle })}
                      placeholder="GS.TS.BS / PGS.TS / TS.BS.CKII"
                      maxLength={60}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {ACADEMIC_TITLE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => update({ academicTitle: preset })}
                          className={`rounded-md border px-1.5 py-0.5 text-[11px] ${
                            sp.academicTitle === preset
                              ? "border-[#0284C7] bg-sky-50 font-medium text-[#0284C7]"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <TextField
                    label="Họ và tên"
                    value={sp.name}
                    onChange={(name) => update({ name })}
                    maxLength={120}
                  />
                  <TextField
                    label="Vai trò / Chức danh"
                    value={sp.role}
                    onChange={(role) => update({ role })}
                    placeholder="Chủ tọa / Báo cáo viên chính"
                    maxLength={120}
                  />
                  <TextField
                    label="Đơn vị công tác"
                    value={sp.organization}
                    onChange={(organization) => update({ organization })}
                    placeholder="Bệnh viện Đại học Y Dược"
                    maxLength={160}
                  />
                  <TextField
                    label="Chuyên đề báo cáo"
                    value={sp.topic ?? ""}
                    onChange={(val) => update({ topic: val || undefined })}
                    maxLength={240}
                  />
                  <TextAreaField
                    label="Tiểu sử ngắn (Bio)"
                    value={sp.bio ?? ""}
                    onChange={(val) => update({ bio: val || undefined })}
                    rows={3}
                    maxLength={1200}
                  />
                  <ToggleField
                    label="Đánh dấu diễn giả nổi bật (Keynote)"
                    checked={Boolean(sp.featured)}
                    onChange={(featured) => update({ featured })}
                  />
                </>
              )}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 7. TICKETS ───────────────────────────────────────────────────────────
    case "tickets": {
      const data = section.data;
      const patch = (p: Partial<TicketsSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "tickets" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      const surveyOptions = surveys.map((s) => ({
        value: s.id,
        label: `${s.title}${s.paymentEnabled ? " (PayOS)" : ""}`,
      }));

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<TicketsSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "cards", label: "Thẻ gói phí", description: "Các cột so sánh rõ ràng" },
                { value: "comparison_strip", label: "Dải ngang", description: "Gọn cho nhiều hạng vé" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextField
              label="Tiêu đề chính"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              maxLength={180}
            />
            <TextAreaField
              label="Mô tả ngắn"
              value={data.subheading}
              onChange={(subheading) => patch({ subheading })}
              rows={2}
              maxLength={400}
            />
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">
                <TextField
                  label="Đơn vị tiền"
                  value={data.currency}
                  onChange={(currency) => patch({ currency })}
                  placeholder="VNĐ"
                  maxLength={16}
                />
              </div>
              <div className="col-span-2">
                <TextField
                  label="Chú thích chân mục"
                  value={data.footnote}
                  onChange={(footnote) => patch({ footnote })}
                  placeholder="Hỗ trợ thanh toán VietQR / PayOS..."
                  maxLength={400}
                />
              </div>
            </div>
          </InspectorGroup>

          <InspectorGroup title="Danh sách Gói phí / Hạng vé">
            <RepeatableList<TicketTierItem>
              items={data.tiers}
              onChange={(tiers) => patch({ tiers })}
              maxItems={12}
              addLabel="Thêm gói tham dự"
              emptyText="Chưa có gói phí nào."
              createItem={() => ({
                id: createItemId("tier"),
                name: "Gói tham dự mới",
                badge: "",
                priceLabel: "500.000đ",
                originalPriceLabel: "",
                description: "Quyền lợi tham dự hội nghị.",
                features: ["Tham dự toàn bộ phiên khoa học", "Mã QR check-in tự động"],
                highlighted: false,
                soldOut: false,
                ctaLabel: "Chọn gói này",
                actionType: "scroll_registration",
                targetSurveyId: null,
                prefillQuestionId: null,
                prefillOptionValue: null,
                externalUrl: null,
              })}
              getItemTitle={(tier) => tier.name}
              getItemSubtitle={(tier) =>
                [
                  tier.priceLabel,
                  tier.highlighted ? "Nổi bật" : "",
                  tier.soldOut ? "Hết suất" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              }
              renderItem={(tier, _idx, update) => {
                const linkedSurvey =
                  surveys.find((s) => s.id === (tier.targetSurveyId || primarySurveyId)) ?? null;
                const choiceEntries =
                  linkedSurvey?.pricingMode === "by_choice" && linkedSurvey.tierQuestionId
                    ? Object.entries(linkedSurvey.tierAmounts ?? {})
                    : [];

                return (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <TextField
                        label="Tên gói"
                        value={tier.name}
                        onChange={(name) => update({ name })}
                        maxLength={120}
                      />
                      <TextField
                        label="Nhãn nhỏ (Badge)"
                        value={tier.badge ?? ""}
                        onChange={(val) => update({ badge: val || undefined })}
                        placeholder="Khuyên dùng / Phổ biến"
                        maxLength={48}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <TextField
                        label="Giá hiển thị"
                        value={tier.priceLabel}
                        onChange={(priceLabel) => update({ priceLabel })}
                        placeholder="900.000đ"
                        maxLength={48}
                      />
                      <TextField
                        label="Giá gốc (gạch ngang)"
                        value={tier.originalPriceLabel ?? ""}
                        onChange={(val) => update({ originalPriceLabel: val || undefined })}
                        placeholder="1.200.000đ"
                        maxLength={48}
                      />
                    </div>
                    <TextAreaField
                      label="Mô tả ngắn"
                      value={tier.description}
                      onChange={(description) => update({ description })}
                      rows={2}
                      maxLength={320}
                    />
                    <StringListField
                      label="Quyền lợi bao gồm"
                      items={tier.features}
                      onChange={(features) => update({ features })}
                      placeholder="Ví dụ: Hồ sơ & chứng chỉ CME"
                      addLabel="Thêm quyền lợi"
                      maxItems={15}
                    />
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2">
                      <ToggleField
                        label="Nổi bật"
                        checked={tier.highlighted}
                        onChange={(highlighted) => update({ highlighted })}
                      />
                      <ToggleField
                        label="Hết suất"
                        checked={Boolean(tier.soldOut)}
                        onChange={(soldOut) => update({ soldOut })}
                      />
                    </div>

                    <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5">
                      <TextField
                        label="Nhãn nút chọn gói"
                        value={tier.ctaLabel}
                        onChange={(ctaLabel) => update({ ctaLabel })}
                        placeholder="Chọn gói này"
                        maxLength={60}
                      />
                      <SelectField
                        label="Hành động khi bấm nút"
                        value={tier.actionType}
                        onChange={(val) =>
                          update({ actionType: val as TicketActionType })
                        }
                        options={[
                          {
                            value: "scroll_registration",
                            label: "Cuộn tới khu vực Đăng ký trên trang",
                          },
                          {
                            value: "switch_form",
                            label: "Chuyển sang Form đăng ký cụ thể",
                          },
                          {
                            value: "external_url",
                            label: "Mở liên kết ngoài (URL)",
                          },
                        ]}
                      />

                      {tier.actionType !== "external_url" ? (
                        <>
                          <SelectField
                            label={
                              tier.actionType === "switch_form"
                                ? "Biểu mẫu đích khi chọn gói"
                                : "Biểu mẫu liên kết (tùy chọn)"
                            }
                            value={tier.targetSurveyId ?? ""}
                            onChange={(val) => update({ targetSurveyId: val || null })}
                            placeholder="Dùng Form chính của Sự kiện"
                            options={surveyOptions}
                          />

                          {choiceEntries.length > 0 && linkedSurvey?.tierQuestionId && (
                            <div className="rounded-md border border-sky-200/80 bg-sky-50/60 p-2">
                              <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-[#0284C7]">
                                <Sparkles className="h-3 w-3" />
                                Tự động điền hạng phí PayOS từ biểu mẫu:
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {choiceEntries.map(([optionVal, amount]) => {
                                  const displayName =
                                    linkedSurvey.tierNames?.[optionVal] || optionVal;
                                  const selected =
                                    tier.prefillQuestionId === linkedSurvey.tierQuestionId &&
                                    tier.prefillOptionValue === optionVal;
                                  return (
                                    <button
                                      key={optionVal}
                                      type="button"
                                      onClick={() =>
                                        update({
                                          prefillQuestionId: linkedSurvey.tierQuestionId ?? null,
                                          prefillOptionValue: optionVal,
                                        })
                                      }
                                      className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                                        selected
                                          ? "border-[#0284C7] bg-[#0284C7] font-medium text-on-brand"
                                          : "border-slate-200 bg-white text-slate-700 hover:border-[#0284C7]"
                                      }`}
                                    >
                                      {displayName} ({formatVnd(amount)})
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <TextField
                              label="ID câu hỏi điền sẵn"
                              value={tier.prefillQuestionId ?? ""}
                              onChange={(val) =>
                                update({ prefillQuestionId: val.trim() ? val : null })
                              }
                              placeholder="q_tier"
                              maxLength={64}
                            />
                            <TextField
                              label="Giá trị chọn sẵn"
                              value={tier.prefillOptionValue ?? ""}
                              onChange={(val) =>
                                update({ prefillOptionValue: val.trim() ? val : null })
                              }
                              placeholder="Gói CME"
                              maxLength={200}
                            />
                          </div>
                        </>
                      ) : (
                        <TextField
                          label="Liên kết ngoài (URL)"
                          value={tier.externalUrl ?? ""}
                          onChange={(val) =>
                            update({ externalUrl: val.trim() ? val : null })
                          }
                          placeholder="https://..."
                          type="url"
                        />
                      )}
                    </div>
                  </>
                );
              }}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 8. REGISTRATION ──────────────────────────────────────────────────────
    case "registration": {
      const patch = (p: Partial<RegistrationSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "registration" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <RegistrationBlockInspector
          data={section.data}
          surveys={surveys}
          primarySurveyId={primarySurveyId}
          patch={patch}
          onQuickCreateForm={onQuickCreateForm}
        />
      );
    }
  }
}
