"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  formatBusinessRegLine,
  formatHotlineHref,
  getLegalConfig,
  LEGAL_POLICY_LINKS,
  normalizeWebsiteDomain,
  type SiteLegalConfig,
} from "@/lib/legal-config";

export interface SiteLegalFooterProps {
  /**
   * - `subpage-light`: Footer độc lập sáng cho các trang con (/s/[id], /payment/*, /checkin/[id], /chinh-sach/*).
   * - `embedded-hscc`: Thanh pháp lý & chính sách gắn liền phía dưới HsccSiteFooter (dùng @container query).
   * - `landing-builder`: Thanh pháp lý & chính sách gắn phía dưới FooterBlock của Landing Page builder.
   */
  variant?: "subpage-light" | "embedded-hscc" | "landing-builder";
  /** Ngăn điều hướng khi đang ở chế độ click-to-edit / editor preview */
  disableNavigation?: boolean;
  /** Tuỳ chọn đè cấu hình cho test */
  configOverride?: SiteLegalConfig;
}

export function MoitComplianceBadge({
  config,
  tone = "light",
  disableNavigation = false,
}: {
  config: SiteLegalConfig;
  tone?: "light" | "dark";
  disableNavigation?: boolean;
}) {
  if (!config.moitNotificationUrl) return null;

  const isRegister = config.moitBadgeType === "register";
  const badgeTitle = isRegister ? "ĐÃ ĐĂNG KÝ" : "ĐÃ THÔNG BÁO";
  const badgeColor = isRegister ? "#dc2626" : "#0284c7";
  const badgeBg = tone === "dark" ? "rgba(255,255,255,0.96)" : "#ffffff";

  return (
    <a
      href={config.moitNotificationUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${badgeTitle} Bộ Công Thương (mở trang xác nhận online.gov.vn)`}
      onClick={(e) => {
        if (disableNavigation) e.preventDefault();
      }}
      className="inline-flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left no-underline transition hover:opacity-90"
      style={{
        backgroundColor: badgeBg,
        borderColor: isRegister ? "rgba(220,38,38,0.35)" : "rgba(2,132,199,0.35)",
      }}
    >
      {config.moitBadgeImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={config.moitBadgeImageUrl}
          alt={`${badgeTitle} Bộ Công Thương`}
          className="h-10 w-auto max-w-[148px] object-contain"
          loading="lazy"
        />
      ) : (
        <>
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: badgeColor, color: "#ffffff" }}
            aria-hidden="true"
          >
            <ShieldCheck size={17} />
          </span>
          <span className="leading-tight">
            <span
              className="block text-[11px] font-extrabold uppercase tracking-wide"
              style={{ color: badgeColor }}
            >
              {badgeTitle}
            </span>
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-700">
              BỘ CÔNG THƯƠNG
            </span>
          </span>
        </>
      )}
    </a>
  );
}

export function SiteLegalFooter({
  variant = "subpage-light",
  disableNavigation = false,
  configOverride,
}: SiteLegalFooterProps) {
  const config = configOverride ?? getLegalConfig();
  const hotlineHref = formatHotlineHref(config.hotline);
  const regLine = formatBusinessRegLine(config);
  const companyWebsiteLabel = (config.companyWebsite || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const companyWebsiteHref = companyWebsiteLabel ? `https://${companyWebsiteLabel}` : "";
  const facebookLabel = (config.facebookUrl || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const facebookHref = facebookLabel ? `https://${facebookLabel}` : "";

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (disableNavigation) {
      e.preventDefault();
    }
  };

  if (variant === "embedded-hscc") {
    return (
      <div
        data-moit-footer="embedded-hscc"
        className="border-t border-white/20 bg-black/15 text-white"
      >
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 @2xl:px-6 @5xl:px-8">
          <nav
            aria-label="Chính sách và quy định"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold"
          >
            {LEGAL_POLICY_LINKS.map((item) => (
              <Link
                key={item.slug}
                href={item.href}
                onClick={handleLinkClick}
                className="text-white/90 underline-offset-4 transition hover:text-white hover:underline"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex flex-col gap-3 border-t border-white/15 pt-3.5 text-[11px] leading-relaxed text-white/80 @3xl:flex-row @3xl:items-end @3xl:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-white/95">
                Đơn vị vận hành nền tảng đăng ký: {config.ownerName}
              </p>
              <p className="break-words">{regLine}</p>
              <p className="break-words">
                Trụ sở: {config.address} · Người đại diện: {config.representative}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  Hotline:{" "}
                  {hotlineHref ? (
                    <a
                      href={hotlineHref}
                      onClick={handleLinkClick}
                      className="font-semibold text-white underline-offset-2 hover:underline"
                    >
                      {config.hotline}
                    </a>
                  ) : (
                    <span className="font-semibold text-white">{config.hotline}</span>
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Email:{" "}
                  <a
                    href={`mailto:${config.email}`}
                    onClick={handleLinkClick}
                    className="font-semibold text-white underline-offset-2 hover:underline"
                  >
                    {config.email}
                  </a>
                </span>
                {companyWebsiteHref ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Website:{" "}
                      <a
                        href={companyWebsiteHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleLinkClick}
                        className="font-semibold text-white underline-offset-2 hover:underline"
                      >
                        {companyWebsiteLabel}
                      </a>
                    </span>
                  </>
                ) : null}
                {facebookHref ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Facebook:{" "}
                      <a
                        href={facebookHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleLinkClick}
                        className="font-semibold text-white underline-offset-2 hover:underline"
                      >
                        {facebookLabel}
                      </a>
                    </span>
                  </>
                ) : null}
              </p>
            </div>

            {config.moitNotificationUrl ? (
              <div className="shrink-0">
                <MoitComplianceBadge
                  config={config}
                  tone="dark"
                  disableNavigation={disableNavigation}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (variant === "landing-builder") {
    return (
      <div
        data-moit-footer="landing-builder"
        className="mt-8 border-t pt-5 text-xs"
        style={{ borderColor: "currentColor", borderTopWidth: "1px", opacity: 0.9 }}
      >
        <nav
          aria-label="Chính sách và quy định"
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-medium"
        >
          {LEGAL_POLICY_LINKS.map((item) => (
            <Link
              key={item.slug}
              href={item.href}
              onClick={handleLinkClick}
              className="underline-offset-4 hover:underline"
              style={{ color: "inherit" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mt-3 flex flex-col gap-3 text-[11px] leading-relaxed opacity-85 @2xl:flex-row @2xl:items-end @2xl:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              Đơn vị chủ quản nền tảng: {config.ownerName}
            </p>
            <p className="break-words">{regLine}</p>
            <p className="break-words">
              Trụ sở: {config.address} · Hotline: {config.hotline} · Email: {config.email}
            </p>
          </div>
          {config.moitNotificationUrl ? (
            <div className="shrink-0">
              <MoitComplianceBadge
                config={config}
                tone="dark"
                disableNavigation={disableNavigation}
              />
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Default: `subpage-light` for /s/[id], /payment/*, /checkin/[id], /chinh-sach/*
  return (
    <footer
      data-moit-footer="subpage-light"
      className="w-full border-t border-slate-200 bg-white text-slate-600"
    >
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] md:gap-8">
          <div className="min-w-0 space-y-1.5 text-xs leading-5">
            <p className="text-sm font-bold text-slate-900">{config.ownerName}</p>
            <p className="text-slate-600 break-words">{regLine}</p>
            <p className="text-slate-600 break-words">
              <span className="font-semibold text-slate-700">Trụ sở:</span> {config.address}
            </p>
            <p className="text-slate-600">
              <span className="font-semibold text-slate-700">Người đại diện pháp luật:</span>{" "}
              {config.representative}
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-slate-600">
              <span>
                <span className="font-semibold text-slate-700">Hotline:</span>{" "}
                {hotlineHref ? (
                  <a
                    href={hotlineHref}
                    onClick={handleLinkClick}
                    className="font-medium text-sky-700 hover:underline"
                  >
                    {config.hotline}
                  </a>
                ) : (
                  <span className="font-medium text-slate-800">{config.hotline}</span>
                )}
              </span>
              <span aria-hidden="true" className="text-slate-300">|</span>
              <span>
                <span className="font-semibold text-slate-700">Email:</span>{" "}
                <a
                  href={`mailto:${config.email}`}
                  onClick={handleLinkClick}
                  className="font-medium text-sky-700 hover:underline"
                >
                  {config.email}
                </a>
              </span>
              {companyWebsiteHref ? (
                <>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                  <span>
                    <span className="font-semibold text-slate-700">Website:</span>{" "}
                    <a
                      href={companyWebsiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="font-medium text-sky-700 hover:underline"
                    >
                      {companyWebsiteLabel}
                    </a>
                  </span>
                </>
              ) : null}
              {facebookHref ? (
                <>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                  <span>
                    <span className="font-semibold text-slate-700">Facebook:</span>{" "}
                    <a
                      href={facebookHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="font-medium text-sky-700 hover:underline"
                    >
                      {facebookLabel}
                    </a>
                  </span>
                </>
              ) : null}
            </p>
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-900">
                Chính sách &amp; Quy định
              </p>
              <ul className="space-y-1.5 text-xs">
                {LEGAL_POLICY_LINKS.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={item.href}
                      onClick={handleLinkClick}
                      className="text-slate-600 transition hover:text-sky-700 hover:underline"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {config.moitNotificationUrl ? (
              <div>
                <MoitComplianceBadge
                  config={config}
                  tone="light"
                  disableNavigation={disableNavigation}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-1.5 border-t border-slate-100 pt-4 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {config.copyrightYear} {config.ownerName}
          </span>
          <Link href="/" onClick={handleLinkClick} className="font-medium text-slate-600 hover:text-sky-700">
            Trang chủ {normalizeWebsiteDomain(config.websiteDomain)}
          </Link>
        </div>
      </div>
    </footer>
  );
}
