"use client";

import { useId, useState, type CSSProperties } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import type { FaqItem, FaqSection } from "@/lib/landing";
import type { LandingRenderContext } from "../renderer/context";

function FaqDisclosureItem({
  item,
  index,
  isOpen,
  onToggle,
  idPrefix,
  isSectionPrimary,
}: {
  item: FaqItem;
  index: number;
  isOpen: boolean;
  onToggle: () => void;
  idPrefix: string;
  isSectionPrimary: boolean;
}) {
  const triggerId = `${idPrefix}-trigger-${item.id}`;
  const panelId = `${idPrefix}-panel-${item.id}`;

  const cardStyle: CSSProperties = {
    backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
    border: isOpen
      ? isSectionPrimary
        ? "1px solid color-mix(in srgb, var(--lp-section-fg, #ffffff) 42%, transparent)"
        : "1px solid color-mix(in srgb, var(--lp-primary, #0f4c5c) 45%, var(--lp-section-border, #dce7f0))"
      : "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
    borderRadius: "var(--lp-radius-md, 12px)",
    color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
  };

  const indexBadgeStyle: CSSProperties = {
    backgroundColor: isOpen
      ? isSectionPrimary
        ? "var(--lp-section-fg, #ffffff)"
        : "var(--lp-primary, #0f4c5c)"
      : isSectionPrimary
        ? "color-mix(in srgb, var(--lp-section-fg, #ffffff) 14%, transparent)"
        : "color-mix(in srgb, var(--lp-primary, #0f4c5c) 10%, transparent)",
    color: isOpen
      ? isSectionPrimary
        ? "var(--lp-primary, #0f4c5c)"
        : "var(--lp-primary-fg, #ffffff)"
      : isSectionPrimary
        ? "var(--lp-section-fg, #ffffff)"
        : "var(--lp-primary, #0f4c5c)",
    borderRadius: "var(--lp-radius-sm, 8px)",
  };

  return (
    <div
      className="overflow-hidden text-left transition-colors duration-200"
      style={cardStyle}
    >
      <h3 className="m-0">
        <button
          id={triggerId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 @2xl:px-6 @2xl:py-5 text-left transition-opacity hover:opacity-90"
          style={{
            color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
            backgroundColor: "transparent",
          }}
        >
          <span className="flex min-w-0 items-start gap-3.5">
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-[11px] font-bold tabular-nums transition-colors duration-200"
              style={indexBadgeStyle}
              aria-hidden
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <span
              className="text-sm @2xl:text-base font-semibold leading-snug"
              style={{
                fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
              }}
            >
              {item.question}
            </span>
          </span>

          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-200"
            style={{
              backgroundColor: isSectionPrimary
                ? "color-mix(in srgb, var(--lp-section-fg, #ffffff) 12%, transparent)"
                : "color-mix(in srgb, var(--lp-section-fg, #0f172a) 6%, transparent)",
              color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
              transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
            }}
            aria-hidden
          >
            <ChevronDown size={16} />
          </span>
        </button>
      </h3>

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        className="grid transition-[grid-template-rows,opacity] duration-200 ease-out"
        style={{
          gridTemplateRows: isOpen ? "1fr" : "0fr",
          opacity: isOpen ? 1 : 0,
        }}
      >
        <div className="overflow-hidden">
          <div
            className="border-t px-5 py-4 @2xl:px-6 @2xl:py-5"
            style={{
              borderColor: "var(--lp-section-border, var(--lp-border, #dce7f0))",
            }}
          >
            <p
              className="pl-0 @2xl:pl-9.5 text-sm @2xl:text-[15px] leading-relaxed whitespace-pre-line"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              {item.answer || "Nội dung giải đáp đang được cập nhật."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FaqBlock({
  section,
  ctx,
}: {
  section: FaqSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isCentered = style.align === "center";
  const isSectionPrimary = style.backgroundType === "primary";
  const idPrefix = useId();

  const [openIds, setOpenIds] = useState<Set<string>>(
    () => new Set(data.items[0] ? [data.items[0].id] : []),
  );

  const toggleItem = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <div className="space-y-8 @3xl:space-y-10">
      {/* Header */}
      {data.eyebrow || data.heading || data.subheading ? (
        <div
          className={`space-y-2.5 ${
            isCentered ? "mx-auto max-w-2xl text-center" : "max-w-2xl text-left"
          }`}
        >
          {data.eyebrow ? (
            <div
              className={`inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] ${
                isCentered ? "justify-center" : ""
              }`}
              style={{
                color: isSectionPrimary
                  ? "var(--lp-section-fg, #ffffff)"
                  : "var(--lp-accent, var(--lp-primary, #0f4c5c))",
              }}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: isSectionPrimary
                    ? "var(--lp-section-fg, #ffffff)"
                    : "var(--lp-accent, var(--lp-primary, #0f4c5c))",
                }}
                aria-hidden
              />
              <span>{data.eyebrow}</span>
            </div>
          ) : null}

          {data.heading ? (
            <h2
              className="text-2xl @2xl:text-3xl @4xl:text-4xl font-bold tracking-tight leading-tight"
              style={{
                fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
              }}
            >
              {data.heading}
            </h2>
          ) : null}

          {data.subheading ? (
            <p
              className="text-sm @2xl:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Empty State */}
      {data.items.length === 0 ? (
        <div
          className="mx-auto flex max-w-xl flex-col items-center gap-2 px-6 py-8 text-center text-sm"
          style={{
            borderRadius: "var(--lp-radius-md, 12px)",
            border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
            backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
            color: "var(--lp-section-muted, var(--lp-muted, #475569))",
          }}
        >
          <HelpCircle size={22} aria-hidden />
          <p>
            {ctx.editorMode
              ? "Chưa có câu hỏi nào. Thêm câu hỏi thường gặp ở bảng Nội dung bên phải."
              : "Danh sách câu hỏi thường gặp đang được cập nhật."}
          </p>
        </div>
      ) : data.variant === "two_column" ? (
        <div className="grid grid-cols-1 items-start gap-3.5 @3xl:grid-cols-2 @3xl:gap-4">
          {data.items.map((item, idx) => (
            <FaqDisclosureItem
              key={item.id}
              item={item}
              index={idx}
              isOpen={openIds.has(item.id)}
              onToggle={() => toggleItem(item.id)}
              idPrefix={idPrefix}
              isSectionPrimary={isSectionPrimary}
            />
          ))}
        </div>
      ) : (
        <div
          className={`space-y-3 @2xl:space-y-3.5 ${
            isCentered ? "mx-auto max-w-3xl" : "max-w-3xl"
          }`}
        >
          {data.items.map((item, idx) => (
            <FaqDisclosureItem
              key={item.id}
              item={item}
              index={idx}
              isOpen={openIds.has(item.id)}
              onToggle={() => toggleItem(item.id)}
              idPrefix={idPrefix}
              isSectionPrimary={isSectionPrimary}
            />
          ))}
        </div>
      )}
    </div>
  );
}
