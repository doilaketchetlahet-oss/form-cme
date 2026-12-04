"use client";

import React, { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { createItemId } from "@/lib/landing/defaults";
import type {
  CtaBannerSection,
  CtaBannerSectionData,
  CustomBlockSection,
  CustomBlockSectionData,
  CustomCardItem,
  CustomDocumentItem,
  FaqItem,
  FaqSection,
  FaqSectionData,
  FooterSection,
  FooterSectionData,
  GalleryMediaItem,
  GallerySection,
  GallerySectionData,
  LandingNavItem,
  LandingSection,
  SponsorLogoItem,
  SponsorsSection,
  SponsorsSectionData,
  SponsorTier,
  VenueSection,
  VenueSectionData,
  VenueTravelNote,
} from "@/lib/landing/types";
import {
  CtaLinkField,
  IconPickerField,
  ImageUploadField,
  InspectorGroup,
  RepeatableList,
  SegmentedControl,
  STUDIO_INPUT_CLASS,
  TextAreaField,
  TextField,
  ToggleField,
  VariantCardsField,
} from "./InspectorFields";

export type BlockGroupBSection =
  | VenueSection
  | SponsorsSection
  | GallerySection
  | FaqSection
  | CtaBannerSection
  | FooterSection
  | CustomBlockSection;

export interface ContentInspectorsBProps {
  section: BlockGroupBSection;
  onUpdateSection: (updater: (prev: LandingSection) => LandingSection) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
}

const SPONSOR_SIZE_LABELS: Record<SponsorTier["size"], string> = {
  lg: "Lớn",
  md: "Vừa",
  sm: "Nhỏ",
};

// ─── Venue Gallery URLs Sub-Editor (Upload + URL Paste + Reorder) ────────────

function VenueGalleryEditor({
  urls,
  onChange,
  onUploadAsset,
}: {
  urls: string[];
  onChange: (next: string[]) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maxItems = 8;
  const canAdd = urls.length < maxItems;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !canAdd) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const uploaded = await onUploadAsset(file, "gallery");
      if (uploaded) {
        onChange([...urls, uploaded].slice(0, maxItems));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message ? err.message : "Tải ảnh địa điểm thất bại.",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleAddUrl = () => {
    const clean = urlDraft.trim();
    if (!clean || !canAdd) return;
    onChange([...urls, clean].slice(0, maxItems));
    setUrlDraft("");
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= urls.length) return;
    const copy = [...urls];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-slate-800">
          Ảnh không gian / hội trường
          <span className="ml-1.5 font-normal text-slate-500">
            ({urls.length}/{maxItems})
          </span>
        </span>
      </div>

      {urls.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2.5 text-center text-[12px] text-slate-500">
          Chưa có ảnh hội trường. Tải ảnh hoặc dán liên kết bên dưới.
        </p>
      ) : (
        <div className="space-y-1.5">
          {urls.map((url, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-1.5"
            >
              <div className="h-10 w-14 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`Ảnh địa điểm ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <input
                type="url"
                value={url}
                onChange={(e) => {
                  const copy = [...urls];
                  copy[idx] = e.target.value;
                  onChange(copy);
                }}
                className={`${STUDIO_INPUT_CLASS} h-8 min-w-0 flex-1 py-1 text-[12px]`}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  aria-label="Di chuyển lên"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === urls.length - 1}
                  onClick={() => move(idx, 1)}
                  aria-label="Di chuyển xuống"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(urls.filter((_, i) => i !== idx))}
                  aria-label="Xóa ảnh"
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {canAdd && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-800 hover:border-[#0284C7] hover:bg-sky-50/70 hover:text-[#0284C7] disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0284C7]" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? "Đang tải..." : "Tải ảnh"}
            </button>
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddUrl();
                }
              }}
              placeholder="Hoặc dán URL ảnh rồi bấm +"
              className={`${STUDIO_INPUT_CLASS} h-8 min-w-0 flex-1 py-1 text-[12px]`}
            />
            <button
              type="button"
              onClick={handleAddUrl}
              disabled={!urlDraft.trim()}
              aria-label="Thêm liên kết ảnh"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#0284C7] hover:border-[#0284C7] hover:bg-sky-50 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          {errorMsg && (
            <p className="text-[11px] font-medium text-rose-600" role="alert">
              {errorMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Dispatcher for Blocks 9–15 ─────────────────────────────────────────

export function ContentInspectorsB({
  section,
  onUpdateSection,
  onUploadAsset,
}: ContentInspectorsBProps) {
  switch (section.type) {
    // ── 9. VENUE ─────────────────────────────────────────────────────────────
    case "venue": {
      const data = section.data;
      const patch = (p: Partial<VenueSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "venue" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Thông tin địa điểm">
            <VariantCardsField<VenueSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "split_map", label: "2 cột + Map" },
                { value: "stacked_map", label: "Xếp dọc" },
                { value: "cards", label: "Thẻ chỉ dẫn" },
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
            <TextField
              label="Tên hội trường / Trung tâm"
              value={data.venueName}
              onChange={(venueName) => patch({ venueName })}
              placeholder="Trung tâm Hội nghị Quốc tế"
              maxLength={200}
            />
            <TextAreaField
              label="Địa chỉ chi tiết"
              value={data.address}
              onChange={(address) => patch({ address })}
              rows={2}
              maxLength={300}
            />
            <TextField
              label="Tóm tắt ngày giờ"
              value={data.dateTimeSummary}
              onChange={(dateTimeSummary) => patch({ dateTimeSummary })}
              placeholder="15/08/2026 · 08:00 – 17:30"
              maxLength={160}
            />
          </InspectorGroup>

          <InspectorGroup title="Bản đồ Google Maps & Chỉ đường">
            <TextField
              label="Liên kết nhúng Google Maps (Embed URL)"
              value={data.mapsEmbedUrl ?? ""}
              onChange={(val) => patch({ mapsEmbedUrl: val.trim() ? val : null })}
              placeholder="https://www.google.com/maps/embed?pb=..."
              type="url"
              hint="Để trống hệ thống sẽ tự tạo bản đồ theo Địa chỉ chi tiết ở trên."
            />
            <TextField
              label="Liên kết nút Chỉ đường (Google Maps)"
              value={data.directionsUrl ?? ""}
              onChange={(val) => patch({ directionsUrl: val.trim() ? val : null })}
              placeholder="https://maps.google.com/?q=..."
              type="url"
            />
          </InspectorGroup>

          <InspectorGroup title="Hướng dẫn di chuyển & Lưu ý">
            <RepeatableList<VenueTravelNote>
              items={data.travelNotes}
              onChange={(travelNotes) => patch({ travelNotes })}
              maxItems={8}
              addLabel="Thêm hướng dẫn di chuyển"
              emptyText="Chưa có ghi chú hướng dẫn nào."
              createItem={() => ({
                id: createItemId("note"),
                icon: "map-pin",
                title: "Lưu ý di chuyển",
                detail: "Mô tả hướng dẫn gửi xe, đón tiếp hoặc lưu trú.",
              })}
              getItemTitle={(note) => note.title}
              getItemSubtitle={(note) => note.detail}
              renderItem={(note, _idx, update) => (
                <>
                  <IconPickerField
                    label="Biểu tượng"
                    value={note.icon}
                    onChange={(icon) => update({ icon })}
                  />
                  <TextField
                    label="Tiêu đề lưu ý"
                    value={note.title}
                    onChange={(title) => update({ title })}
                    maxLength={120}
                  />
                  <TextAreaField
                    label="Nội dung chi tiết"
                    value={note.detail}
                    onChange={(detail) => update({ detail })}
                    rows={2}
                    maxLength={400}
                  />
                </>
              )}
            />
          </InspectorGroup>

          <InspectorGroup title="Thư viện ảnh địa điểm" collapsible defaultOpen={data.galleryUrls.length > 0}>
            <VenueGalleryEditor
              urls={data.galleryUrls}
              onChange={(galleryUrls) => patch({ galleryUrls })}
              onUploadAsset={onUploadAsset}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 10. SPONSORS ─────────────────────────────────────────────────────────
    case "sponsors": {
      const data = section.data;
      const patch = (p: Partial<SponsorsSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "sponsors" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<SponsorsSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "tiered", label: "Phân hạng" },
                { value: "unified_grid", label: "Lưới đồng đều" },
                { value: "marquee", label: "Chạy ngang" },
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
            <ToggleField
              label="Hiệu ứng logo đơn sắc (Grayscale)"
              description="Đồng bộ màu logo tinh tế, tự hiện màu gốc khi di chuột vào"
              checked={data.grayscale}
              onChange={(grayscale) => patch({ grayscale })}
            />
          </InspectorGroup>

          <InspectorGroup title="Nhóm hạng tài trợ & Logo">
            <RepeatableList<SponsorTier>
              items={data.tiers}
              onChange={(tiers) => patch({ tiers })}
              maxItems={10}
              defaultOpenFirst
              addLabel="Thêm hạng tài trợ"
              emptyText="Chưa có hạng tài trợ nào."
              createItem={() => ({
                id: createItemId("stier"),
                tierName: "Đơn vị Đồng hành",
                size: "md",
                items: [],
              })}
              getItemTitle={(tier) => tier.tierName}
              getItemSubtitle={(tier) =>
                `Cỡ ${SPONSOR_SIZE_LABELS[tier.size]} · ${tier.items.length} logo`
              }
              renderItem={(tier, _tIdx, updateTier) => (
                <>
                  <TextField
                    label="Tên hạng tài trợ"
                    value={tier.tierName}
                    onChange={(tierName) => updateTier({ tierName })}
                    placeholder="Nhà Tài trợ Kim Cương"
                    maxLength={100}
                  />
                  <SegmentedControl<SponsorTier["size"]>
                    label="Kích thước logo"
                    value={tier.size}
                    onChange={(size) => updateTier({ size })}
                    options={[
                      { value: "lg", label: "Lớn (LG)" },
                      { value: "md", label: "Vừa (MD)" },
                      { value: "sm", label: "Nhỏ (SM)" },
                    ]}
                  />
                  <div className="pt-1">
                    <RepeatableList<SponsorLogoItem>
                      label="Logo nhà tài trợ"
                      items={tier.items}
                      onChange={(items) => updateTier({ items })}
                      maxItems={30}
                      compact
                      addLabel="Thêm logo đơn vị"
                      emptyText="Chưa có logo nào trong hạng này."
                      createItem={() => ({
                        id: createItemId("sp"),
                        name: "Tên đơn vị tài trợ",
                        logoUrl: "",
                        websiteUrl: null,
                      })}
                      getItemTitle={(item) => item.name}
                      getItemSubtitle={(item) =>
                        item.logoUrl ? "Đã gắn logo" : "Chưa có logo"
                      }
                      renderItem={(item, _iIdx, updateLogo) => (
                        <>
                          <TextField
                            label="Tên đơn vị"
                            value={item.name}
                            onChange={(name) => updateLogo({ name })}
                            maxLength={120}
                          />
                          <ImageUploadField
                            label="Logo (PNG nền trong suốt tốt nhất)"
                            value={item.logoUrl}
                            onChange={(url) => updateLogo({ logoUrl: url ?? "" })}
                            onUploadAsset={onUploadAsset}
                            slot="logo"
                          />
                          <TextField
                            label="Website đơn vị (tùy chọn)"
                            value={item.websiteUrl ?? ""}
                            onChange={(val) =>
                              updateLogo({ websiteUrl: val.trim() ? val : null })
                            }
                            placeholder="https://..."
                            type="url"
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

    // ── 11. GALLERY ──────────────────────────────────────────────────────────
    case "gallery": {
      const data = section.data;
      const patch = (p: Partial<GallerySectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "gallery" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<GallerySectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "uniform_grid", label: "Lưới đều" },
                { value: "masonry_grid", label: "Masonry" },
                { value: "carousel", label: "Trình chiếu" },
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
              label="Số cột hiển thị"
              value={data.columns}
              onChange={(columns) => patch({ columns })}
              options={[
                { value: 2, label: "2 cột" },
                { value: 3, label: "3 cột" },
                { value: 4, label: "4 cột" },
              ]}
            />
          </InspectorGroup>

          <InspectorGroup title="Danh sách Hình ảnh & Video YouTube">
            <RepeatableList<GalleryMediaItem>
              items={data.items}
              onChange={(items) => patch({ items })}
              maxItems={36}
              addLabel="Thêm ảnh hoặc video YouTube"
              emptyText="Chưa có hình ảnh hoặc video nào."
              createItem={() => ({
                id: createItemId("gal"),
                mediaType: "image",
                url: "",
                caption: "",
                alt: "",
              })}
              getItemTitle={(item, idx) =>
                item.caption || (item.mediaType === "youtube" ? `Video YouTube #${idx + 1}` : `Hình ảnh #${idx + 1}`)
              }
              getItemSubtitle={(item) =>
                item.mediaType === "youtube"
                  ? item.url || "Chưa dán link YouTube"
                  : item.url
                    ? "Ảnh đã gắn"
                    : "Chưa tải ảnh"
              }
              renderItem={(item, _idx, update) => (
                <>
                  <SegmentedControl<GalleryMediaItem["mediaType"]>
                    label="Loại nội dung"
                    value={item.mediaType}
                    onChange={(mediaType) => update({ mediaType })}
                    options={[
                      { value: "image", label: "Hình ảnh" },
                      { value: "youtube", label: "Video YouTube" },
                    ]}
                  />
                  {item.mediaType === "image" ? (
                    <ImageUploadField
                      label="Tải ảnh hoặc dán URL"
                      value={item.url}
                      onChange={(url) => update({ url: url ?? "" })}
                      onUploadAsset={onUploadAsset}
                      slot="gallery"
                    />
                  ) : (
                    <TextField
                      label="Liên kết YouTube"
                      value={item.url}
                      onChange={(url) => update({ url })}
                      placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..."
                      type="url"
                      hint="Hệ thống tự chuyển sang khung nhúng YouTube an toàn."
                    />
                  )}
                  <TextField
                    label="Chú thích hiển thị (Caption)"
                    value={item.caption ?? ""}
                    onChange={(val) => update({ caption: val || undefined })}
                    placeholder="Khoảnh khắc phiên toàn thể..."
                    maxLength={180}
                  />
                  <TextField
                    label="Mô tả thay thế (Alt text)"
                    value={item.alt ?? ""}
                    onChange={(val) => update({ alt: val || undefined })}
                    placeholder="Mô tả ngắn cho SEO & trình đọc màn hình"
                    maxLength={180}
                  />
                </>
              )}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 12. FAQ ──────────────────────────────────────────────────────────────
    case "faq": {
      const data = section.data;
      const patch = (p: Partial<FaqSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "faq" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Tiêu đề">
            <VariantCardsField<FaqSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "accordion", label: "Đóng mở (Accordion)", description: "Gọn gàng 1 cột" },
                { value: "two_column", label: "Chia 2 cột", description: "Đọc nhanh toàn bộ" },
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
          </InspectorGroup>

          <InspectorGroup title="Danh sách Câu hỏi & Giải đáp">
            <RepeatableList<FaqItem>
              items={data.items}
              onChange={(items) => patch({ items })}
              maxItems={30}
              addLabel="Thêm câu hỏi thường gặp"
              emptyText="Chưa có câu hỏi nào."
              createItem={() => ({
                id: createItemId("faq"),
                question: "Câu hỏi mới của đại biểu?",
                answer: "Nhập câu trả lời chi tiết tại đây.",
              })}
              getItemTitle={(item) => item.question}
              getItemSubtitle={(item) => item.answer}
              renderItem={(item, _idx, update) => (
                <>
                  <TextField
                    label="Câu hỏi"
                    value={item.question}
                    onChange={(question) => update({ question })}
                    maxLength={240}
                  />
                  <TextAreaField
                    label="Câu trả lời"
                    value={item.answer}
                    onChange={(answer) => update({ answer })}
                    rows={4}
                    maxLength={1500}
                  />
                </>
              )}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 13. CTA BANNER ───────────────────────────────────────────────────────
    case "cta_banner": {
      const data = section.data;
      const patch = (p: Partial<CtaBannerSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "cta_banner" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Nội dung Banner">
            <VariantCardsField<CtaBannerSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              columns={3}
              options={[
                { value: "centered", label: "Canh giữa" },
                { value: "split", label: "2 cột ngang" },
                { value: "floating_card", label: "Thẻ nổi" },
              ]}
            />
            <TextField
              label="Nhãn nhỏ (Eyebrow)"
              value={data.eyebrow}
              onChange={(eyebrow) => patch({ eyebrow })}
              maxLength={80}
            />
            <TextAreaField
              label="Tiêu đề kêu gọi"
              value={data.heading}
              onChange={(heading) => patch({ heading })}
              rows={2}
              maxLength={200}
            />
            <TextAreaField
              label="Mô tả bổ trợ"
              value={data.subheading}
              onChange={(subheading) => patch({ subheading })}
              rows={2}
              maxLength={400}
            />
          </InspectorGroup>

          <InspectorGroup title="Nút hành động (CTA)">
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
              defaultValue={{ label: "Xem lịch trình", href: "#chuong-trinh" }}
              onChange={(secondaryCta) => patch({ secondaryCta })}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 14. FOOTER ───────────────────────────────────────────────────────────
    case "footer": {
      const data = section.data;
      const patch = (p: Partial<FooterSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "footer" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Bố cục & Ban Tổ chức">
            <VariantCardsField<FooterSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "columns", label: "Nhiều cột", description: "Thông tin + Liên kết nhanh" },
                { value: "minimal_centered", label: "Tối giản giữa", description: "Gọn nhẹ, thanh lịch" },
              ]}
            />
            <ImageUploadField
              label="Logo Ban Tổ chức"
              value={data.logoUrl}
              onChange={(logoUrl) => patch({ logoUrl })}
              onUploadAsset={onUploadAsset}
              slot="logo"
            />
            <TextField
              label="Tên đơn vị / Ban Tổ chức"
              value={data.organizerName}
              onChange={(organizerName) => patch({ organizerName })}
              maxLength={180}
            />
            <TextAreaField
              label="Mô tả ngắn Ban Tổ chức"
              value={data.organizerDescription}
              onChange={(organizerDescription) => patch({ organizerDescription })}
              rows={3}
              maxLength={500}
            />
          </InspectorGroup>

          <InspectorGroup title="Thông tin liên hệ & Mạng xã hội">
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label="Email liên hệ"
                value={data.contactEmail}
                onChange={(contactEmail) => patch({ contactEmail })}
                type="email"
                maxLength={120}
              />
              <TextField
                label="Số điện thoại / Hotline"
                value={data.contactPhone}
                onChange={(contactPhone) => patch({ contactPhone })}
                type="tel"
                maxLength={60}
              />
            </div>
            <TextAreaField
              label="Địa chỉ văn phòng / Ban Thư ký"
              value={data.contactAddress}
              onChange={(contactAddress) => patch({ contactAddress })}
              rows={2}
              maxLength={260}
            />
            <TextField
              label="Liên kết Zalo"
              value={data.zaloUrl ?? ""}
              onChange={(val) => patch({ zaloUrl: val.trim() ? val : null })}
              placeholder="https://zalo.me/..."
              type="url"
            />
            <TextField
              label="Liên kết Facebook"
              value={data.facebookUrl ?? ""}
              onChange={(val) => patch({ facebookUrl: val.trim() ? val : null })}
              placeholder="https://facebook.com/..."
              type="url"
            />
            <TextField
              label="Website chính thức"
              value={data.websiteUrl ?? ""}
              onChange={(val) => patch({ websiteUrl: val.trim() ? val : null })}
              placeholder="https://..."
              type="url"
            />
          </InspectorGroup>

          <InspectorGroup title="Liên kết nhanh (Quick Links)" collapsible defaultOpen={false}>
            <RepeatableList<LandingNavItem>
              items={data.quickLinks}
              onChange={(quickLinks) => patch({ quickLinks })}
              maxItems={10}
              compact
              addLabel="Thêm liên kết nhanh"
              emptyText="Chưa có liên kết nhanh nào."
              createItem={() => ({
                id: createItemId("ql"),
                label: "Mục mới",
                href: "#dang-ky",
              })}
              getItemTitle={(item) => item.label}
              getItemSubtitle={(item) => item.href}
              renderItem={(item, _idx, update) => (
                <>
                  <TextField
                    label="Nhãn hiển thị"
                    value={item.label}
                    onChange={(label) => update({ label })}
                    maxLength={60}
                  />
                  <TextField
                    label="Đích đến (#anchor hoặc URL)"
                    value={item.href}
                    onChange={(href) => update({ href })}
                    placeholder="#chuong-trinh"
                  />
                </>
              )}
            />
          </InspectorGroup>

          <InspectorGroup title="Bản quyền & Thương hiệu">
            <TextField
              label="Dòng bản quyền (Copyright)"
              value={data.copyright}
              onChange={(copyright) => patch({ copyright })}
              maxLength={200}
            />
            <ToggleField
              label="Hiển thị 'Powered by I-solution'"
              checked={data.showPoweredBy}
              onChange={(showPoweredBy) => patch({ showPoweredBy })}
            />
          </InspectorGroup>
        </div>
      );
    }

    // ── 15. CUSTOM BLOCK ─────────────────────────────────────────────────────
    case "custom_block": {
      const data = section.data;
      const patch = (p: Partial<CustomBlockSectionData>) =>
        onUpdateSection((prev) =>
          prev.type === "custom_block" ? { ...prev, data: { ...prev.data, ...p } } : prev,
        );

      return (
        <div className="space-y-3">
          <InspectorGroup title="Chế độ khối & Tiêu đề">
            <VariantCardsField<CustomBlockSectionData["variant"]>
              value={data.variant}
              onChange={(variant) => patch({ variant })}
              options={[
                { value: "cards_grid", label: "Lưới thẻ tin", description: "Thông báo, bài viết, hướng dẫn" },
                { value: "pdf_downloads", label: "Tải tài liệu PDF", description: "Brochure, thông báo số 1,2" },
                { value: "embed_video", label: "Nhúng Video", description: "YouTube hoặc Vimeo" },
                { value: "iframe_embed", label: "Nhúng Iframe", description: "Google Slides, Canva, Maps..." },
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
          </InspectorGroup>

          {data.variant === "cards_grid" && (
            <InspectorGroup title="Cấu hình Lưới thẻ nội dung">
              <SegmentedControl<1 | 2 | 3>
                label="Số cột hiển thị"
                value={data.columns}
                onChange={(columns) => patch({ columns })}
                options={[
                  { value: 1, label: "1 cột" },
                  { value: 2, label: "2 cột" },
                  { value: 3, label: "3 cột" },
                ]}
              />
              <RepeatableList<CustomCardItem>
                label="Danh sách thẻ"
                items={data.cards}
                onChange={(cards) => patch({ cards })}
                maxItems={12}
                addLabel="Thêm thẻ nội dung"
                emptyText="Chưa có thẻ nào."
                createItem={() => ({
                  id: createItemId("card"),
                  title: "Tiêu đề thẻ mới",
                  body: "Nhập nội dung thông báo hoặc hướng dẫn chi tiết.",
                  imageUrl: null,
                  linkLabel: "Xem chi tiết",
                  linkUrl: "#dang-ky",
                })}
                getItemTitle={(card) => card.title}
                getItemSubtitle={(card) => card.body}
                renderItem={(card, _idx, update) => (
                  <>
                    <TextField
                      label="Tiêu đề thẻ"
                      value={card.title}
                      onChange={(title) => update({ title })}
                      maxLength={140}
                    />
                    <TextAreaField
                      label="Nội dung thẻ"
                      value={card.body}
                      onChange={(body) => update({ body })}
                      rows={3}
                      maxLength={800}
                    />
                    <ImageUploadField
                      label="Ảnh minh họa (tùy chọn)"
                      value={card.imageUrl}
                      onChange={(imageUrl) => update({ imageUrl })}
                      onUploadAsset={onUploadAsset}
                      slot="section"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <TextField
                        label="Nhãn liên kết"
                        value={card.linkLabel ?? ""}
                        onChange={(val) => update({ linkLabel: val || undefined })}
                        placeholder="Xem chi tiết"
                        maxLength={60}
                      />
                      <TextField
                        label="Đường dẫn đích"
                        value={card.linkUrl ?? ""}
                        onChange={(val) => update({ linkUrl: val.trim() ? val : null })}
                        placeholder="#dang-ky hoặc https://..."
                      />
                    </div>
                  </>
                )}
              />
            </InspectorGroup>
          )}

          {(data.variant === "embed_video" || data.variant === "iframe_embed") && (
            <InspectorGroup
              title={data.variant === "embed_video" ? "Cấu hình Video nhúng" : "Cấu hình Iframe nhúng"}
            >
              <TextField
                label={data.variant === "embed_video" ? "Liên kết Video (YouTube / Vimeo)" : "Liên kết nhúng an toàn (HTTPS)"}
                value={data.embedUrl ?? ""}
                onChange={(val) => patch({ embedUrl: val.trim() ? val : null })}
                placeholder={
                  data.variant === "embed_video"
                    ? "https://www.youtube.com/watch?v=..."
                    : "https://docs.google.com/presentation/... hoặc Canva / Maps"
                }
                type="url"
                hint="Hỗ trợ nguồn nhúng an toàn: YouTube, Vimeo, Google Maps, Google Docs/Forms/Slides, Canva, Figma."
              />
              <SegmentedControl<CustomBlockSectionData["embedAspect"]>
                label="Tỷ lệ khung hiển thị"
                value={data.embedAspect}
                onChange={(embedAspect) => patch({ embedAspect })}
                options={[
                  { value: "16/9", label: "16:9 (Rộng)" },
                  { value: "4/3", label: "4:3 (Chuẩn)" },
                  { value: "tall", label: "Cao (Tài liệu)" },
                ]}
              />
            </InspectorGroup>
          )}

          {data.variant === "pdf_downloads" && (
            <InspectorGroup title="Danh sách Tài liệu PDF tải xuống">
              <RepeatableList<CustomDocumentItem>
                items={data.documents}
                onChange={(documents) => patch({ documents })}
                maxItems={20}
                addLabel="Thêm tài liệu PDF"
                emptyText="Chưa có tài liệu nào. Tải PDF lên hoặc dán liên kết."
                createItem={() => ({
                  id: createItemId("doc"),
                  title: "Thông báo / Tài liệu hội nghị",
                  fileSizeLabel: "",
                  fileUrl: "",
                })}
                getItemTitle={(doc) => doc.title}
                getItemSubtitle={(doc) =>
                  [doc.fileSizeLabel, doc.fileUrl ? "Đã gắn tệp" : "Chưa có tệp PDF"]
                    .filter(Boolean)
                    .join(" · ")
                }
                renderItem={(doc, _idx, update) => (
                  <>
                    <TextField
                      label="Tên tài liệu hiển thị"
                      value={doc.title}
                      onChange={(title) => update({ title })}
                      placeholder="Thông báo số 1 — Thể lệ tham dự"
                      maxLength={180}
                    />
                    <ImageUploadField
                      label="Tệp PDF (tối đa 10 MB)"
                      kind="pdf"
                      slot="brochure"
                      value={doc.fileUrl}
                      onChange={(url) => update({ fileUrl: url ?? "" })}
                      onUploadAsset={onUploadAsset}
                      onUploadedFileMeta={({ name, sizeLabel }) => {
                        const patchMeta: Partial<CustomDocumentItem> = {};
                        if (sizeLabel) patchMeta.fileSizeLabel = sizeLabel;
                        if (
                          !doc.title.trim() ||
                          doc.title === "Thông báo / Tài liệu hội nghị"
                        ) {
                          patchMeta.title = name;
                        }
                        if (Object.keys(patchMeta).length > 0) {
                          update(patchMeta);
                        }
                      }}
                    />
                    <TextField
                      label="Dung lượng hiển thị (tùy chọn)"
                      value={doc.fileSizeLabel ?? ""}
                      onChange={(val) => update({ fileSizeLabel: val || undefined })}
                      placeholder="Ví dụ: 2.4 MB"
                      maxLength={40}
                    />
                  </>
                )}
              />
            </InspectorGroup>
          )}
        </div>
      );
    }
  }
}
