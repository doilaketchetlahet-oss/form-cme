"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  QrCode,
  Sparkles,
} from "lucide-react";
import {
  formatVnd,
  type NormalizedBankTransferInfo,
} from "@/lib/payment-pricing";
import { findBankByBin, sanitizeVietQRPurpose, tryBuildVietQRPayload } from "@/lib/vietqr";

export interface BankTransferVietQRCardProps {
  bankInfo: NormalizedBankTransferInfo;
  amount: number;
  tierName?: string | null;
  transferContent: string;
  deadlineLabel?: string | null;
  isEarlyBird?: boolean;
  afterDeadlineAmount?: number | null;
  compact?: boolean;
  mode?: "in_form" | "confirmed";
  surfaceTone?: "light" | "dark";
  accentColor?: string;
}

type CopyFieldKey = "account" | "amount" | "content";

export function BankTransferVietQRCard({
  bankInfo,
  amount,
  tierName = null,
  transferContent,
  deadlineLabel = null,
  isEarlyBird = false,
  afterDeadlineAmount = null,
  compact = false,
  mode = "in_form",
  surfaceTone = "light",
  accentColor,
}: BankTransferVietQRCardProps) {
  const isDark = surfaceTone === "dark";
  const isConfirmed = mode === "confirmed";
  const safeAmount = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
  const safeAfterAmount =
    afterDeadlineAmount !== null &&
    afterDeadlineAmount !== undefined &&
    Number.isFinite(afterDeadlineAmount) &&
    afterDeadlineAmount > 0
      ? Math.round(afterDeadlineAmount)
      : null;
  const showAfterComparison =
    Boolean(isEarlyBird) && safeAfterAmount !== null && safeAfterAmount > safeAmount;

  const cleanContent = sanitizeVietQRPurpose(transferContent) || "Dang ky tham du";

  const vietQrPayload = useMemo(
    () =>
      tryBuildVietQRPayload({
        bankBin: bankInfo.bankBin,
        accountNumber: bankInfo.accountNumber,
        amount: safeAmount > 0 ? safeAmount : undefined,
        purpose: cleanContent,
      }),
    [bankInfo.bankBin, bankInfo.accountNumber, safeAmount, cleanContent],
  );

  const [qrResult, setQrResult] = useState<{
    payload: string;
    url: string | null;
    failed: boolean;
  }>({ payload: "", url: null, failed: false });
  const [copiedKey, setCopiedKey] = useState<CopyFieldKey | null>(null);
  const [downloading, setDownloading] = useState(false);

  const bankCatalogMatch = useMemo(
    () => findBankByBin(bankInfo.bankBin),
    [bankInfo.bankBin],
  );
  const bankShortCode = bankInfo.bankCode || bankCatalogMatch?.shortName || "";

  useEffect(() => {
    if (!vietQrPayload) return;
    let cancelled = false;

    QRCode.toDataURL(vietQrPayload, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: compact ? 220 : 280,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrResult({ payload: vietQrPayload, url, failed: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrResult({ payload: vietQrPayload, url: null, failed: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [vietQrPayload, compact]);

  const qrDataUrl = vietQrPayload ? qrResult.url : null;
  const qrFailed =
    !vietQrPayload || (qrResult.payload === vietQrPayload && qrResult.failed);

  const handleCopy = async (key: CopyFieldKey, text: string) => {
    if (!text) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (typeof document !== "undefined") {
        const el = document.createElement("textarea");
        el.value = text;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleDownloadQr = async () => {
    if (!vietQrPayload || downloading) return;
    setDownloading(true);
    try {
      const hiResUrl = await QRCode.toDataURL(vietQrPayload, {
        errorCorrectionLevel: "M",
        margin: 3,
        width: 640,
        color: {
          dark: "#0f172a",
          light: "#ffffff",
        },
      });
      const link = document.createElement("a");
      const safeAcc = bankInfo.accountNumber.replace(/[^A-Za-z0-9]/g, "");
      const amountTag = safeAmount > 0 ? `-${safeAmount}` : "";
      link.href = hiResUrl;
      link.download = `vietqr-${safeAcc}${amountTag}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      if (qrDataUrl) {
        const link = document.createElement("a");
        link.href = qrDataUrl;
        link.download = `vietqr-${bankInfo.accountNumber}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } finally {
      setDownloading(false);
    }
  };

  // Explicit theme palette so globals.css !important overrides never clobber contrast
  const primaryAccent = accentColor || (isConfirmed ? "#059669" : "#0369a1");
  const cardBg = isDark
    ? isConfirmed
      ? "rgba(6, 78, 59, 0.28)"
      : "rgba(15, 23, 42, 0.86)"
    : isConfirmed
      ? "#f0fdf4"
      : "#f8fbff";
  const cardBorder = isDark
    ? isConfirmed
      ? "rgba(52, 211, 153, 0.38)"
      : "rgba(56, 189, 248, 0.34)"
    : isConfirmed
      ? "#86efac"
      : "#bae6fd";
  const headerBg = isDark
    ? isConfirmed
      ? "rgba(6, 95, 70, 0.42)"
      : "rgba(12, 74, 110, 0.42)"
    : isConfirmed
      ? "#dcfce7"
      : "#e0f2fe";
  const headingColor = isDark ? "#f8fafc" : "#0f172a";
  const labelColor = isDark ? "#94a3b8" : "#475569";
  const valueColor = isDark ? "#f1f5f9" : "#0f172a";
  const rowBg = isDark ? "rgba(15, 23, 42, 0.72)" : "#ffffff";
  const rowBorder = isDark ? "rgba(148, 163, 184, 0.22)" : "#e2e8f0";
  const copyBtnBg = isDark ? "rgba(30, 41, 59, 0.9)" : "#f1f5f9";
  const copyBtnColor = isDark ? "#e2e8f0" : "#0f172a";
  const copiedBg = isDark ? "rgba(16, 185, 129, 0.25)" : "#dcfce7";
  const copiedColor = isDark ? "#6ee7b7" : "#047857";

  const qrDisplaySize = compact ? 156 : 188;

  return (
    <div
      data-vietqr-card="true"
      data-vietqr-mode={mode}
      className="@container w-full min-w-0 overflow-hidden rounded-2xl border shadow-sm"
      style={{
        backgroundColor: cardBg,
        borderColor: cardBorder,
        color: valueColor,
      }}
    >
      {/* Card Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b ${
          compact ? "px-3.5 py-2.5" : "px-4 py-3"
        }`}
        style={{
          backgroundColor: headerBg,
          borderColor: cardBorder,
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            style={{
              backgroundColor: isDark ? "rgba(15, 23, 42, 0.85)" : "#ffffff",
              color: isConfirmed ? (isDark ? "#34d399" : "#059669") : (isDark ? "#38bdf8" : "#0369a1"),
            }}
          >
            {isConfirmed ? <CheckCircle2 size={16} /> : <QrCode size={16} />}
          </span>
          <div className="min-w-0">
            <div
              className="text-xs font-bold uppercase tracking-wide"
              style={{
                color: isConfirmed
                  ? isDark
                    ? "#6ee7b7"
                    : "#047857"
                  : isDark
                    ? "#7dd3fc"
                    : "#0369a1",
              }}
            >
              {isConfirmed
                ? "Thông tin chuyển khoản VietQR"
                : "Chuyển khoản ngân hàng · VietQR 24/7"}
            </div>
            {tierName && (
              <div
                className="truncate text-xs font-semibold"
                style={{ color: headingColor }}
              >
                {tierName}
              </div>
            )}
          </div>
        </div>

        {isEarlyBird && (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
            style={{
              backgroundColor: isDark ? "rgba(16, 185, 129, 0.24)" : "#d1fae5",
              color: isDark ? "#6ee7b7" : "#065f46",
              border: `1px solid ${isDark ? "rgba(52, 211, 153, 0.4)" : "#6ee7b7"}`,
            }}
          >
            <Sparkles size={11} />
            {deadlineLabel ? `Ưu đãi sớm · ${deadlineLabel}` : "Ưu đãi đăng ký sớm"}
          </span>
        )}
      </div>

      {/* Main Content */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          compact ? "p-3.5" : "p-4"
        } @lg:grid-cols-[204px_1fr] @lg:items-start`}
      >
        {/* Left: Local EMVCo VietQR Image + Download */}
        <div className="flex flex-col items-center">
          <div
            className="flex flex-col items-center rounded-2xl border p-3 shadow-xs"
            style={{
              backgroundColor: "#ffffff",
              borderColor: "#dbeafe",
            }}
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Mã VietQR chuyển khoản ${bankInfo.accountNumber}`}
                width={qrDisplaySize}
                height={qrDisplaySize}
                className="block rounded-lg"
                style={{ width: qrDisplaySize, height: qrDisplaySize }}
              />
            ) : qrFailed ? (
              <div
                className="flex flex-col items-center justify-center rounded-lg p-3 text-center text-xs"
                style={{
                  width: qrDisplaySize,
                  height: qrDisplaySize,
                  backgroundColor: "#f8fafc",
                  color: "#64748b",
                }}
              >
                <QrCode size={28} className="mb-1.5 opacity-60" />
                <span>Không tạo được mã QR. Vui lòng dùng số tài khoản bên cạnh.</span>
              </div>
            ) : (
              <div
                className="animate-pulse rounded-lg"
                style={{
                  width: qrDisplaySize,
                  height: qrDisplaySize,
                  backgroundColor: "#f1f5f9",
                }}
              />
            )}

            <div className="mt-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase">
              <span style={{ color: "#0369a1" }}>VietQR</span>
              <span style={{ color: "#cbd5e1" }}>•</span>
              <span style={{ color: "#0f766e" }}>NAPAS 247</span>
              {bankShortCode && (
                <>
                  <span style={{ color: "#cbd5e1" }}>•</span>
                  <span style={{ color: "#334155" }}>{bankShortCode}</span>
                </>
              )}
            </div>
          </div>

          {vietQrPayload && (
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={downloading || !qrDataUrl}
              className="mt-2.5 inline-flex w-full max-w-[214px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-60"
              style={{
                backgroundColor: isDark ? "rgba(30, 41, 59, 0.9)" : "#ffffff",
                borderColor: cardBorder,
                color: isDark ? "#e2e8f0" : "#0f172a",
              }}
            >
              <Download size={13} />
              {downloading ? "Đang tải..." : "Tải mã VietQR"}
            </button>
          )}

          <p
            className="mt-2 max-w-[220px] text-center text-[11px] leading-4"
            style={{ color: labelColor }}
          >
            Quét bằng ứng dụng Ngân hàng để tự điền số tiền &amp; nội dung
          </p>
        </div>

        {/* Right: Structured Transfer Details with 1-Click Copy */}
        <div className="min-w-0 space-y-2.5">
          {/* Bank + Account Name */}
          <div
            className="rounded-xl border px-3.5 py-2.5"
            style={{ backgroundColor: rowBg, borderColor: rowBorder }}
          >
            <div className="flex items-start gap-2">
              <Building2
                size={15}
                className="mt-0.5 shrink-0"
                style={{ color: isDark ? "#38bdf8" : "#0369a1" }}
              />
              <div className="min-w-0 flex-1">
                <div
                  className="text-[11px] font-medium"
                  style={{ color: labelColor }}
                >
                  Ngân hàng thụ hưởng
                </div>
                <div
                  className="mt-0.5 break-words text-xs font-bold leading-5"
                  style={{ color: valueColor }}
                >
                  {bankInfo.bankName}
                </div>
              </div>
            </div>

            <div
              className="mt-2 border-t pt-2"
              style={{ borderColor: rowBorder }}
            >
              <div
                className="text-[11px] font-medium"
                style={{ color: labelColor }}
              >
                Tên tài khoản
              </div>
              <div
                className="mt-0.5 break-words text-sm font-bold tracking-tight"
                style={{ color: headingColor }}
              >
                {bankInfo.accountName}
              </div>
            </div>
          </div>

          {/* Account Number */}
          <div
            className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
            style={{ backgroundColor: rowBg, borderColor: rowBorder }}
          >
            <div className="min-w-0 flex-1">
              <div
                className="text-[11px] font-medium"
                style={{ color: labelColor }}
              >
                Số tài khoản
              </div>
              <div
                className="mt-0.5 break-all font-mono text-base font-extrabold tracking-wide tabular-nums"
                style={{ color: headingColor }}
              >
                {bankInfo.accountNumber}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("account", bankInfo.accountNumber)}
              aria-label="Sao chép số tài khoản"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-95"
              style={{
                backgroundColor: copiedKey === "account" ? copiedBg : copyBtnBg,
                color: copiedKey === "account" ? copiedColor : copyBtnColor,
              }}
            >
              {copiedKey === "account" ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === "account" ? "Đã chép" : "Sao chép"}
            </button>
          </div>

          {/* Exact Transfer Amount */}
          <div
            className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
            style={{
              backgroundColor: isDark ? "rgba(12, 74, 110, 0.25)" : "#f0f9ff",
              borderColor: isDark ? "rgba(56, 189, 248, 0.35)" : "#7dd3fc",
            }}
          >
            <div className="min-w-0 flex-1">
              <div
                className="text-[11px] font-medium"
                style={{ color: labelColor }}
              >
                Số tiền chính xác
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span
                  data-vietqr-amount="true"
                  className="text-lg font-extrabold tabular-nums"
                  style={{ color: isDark ? "#38bdf8" : primaryAccent }}
                >
                  {safeAmount > 0 ? formatVnd(safeAmount) : "Miễn phí (0đ)"}
                </span>
                {showAfterComparison && safeAfterAmount !== null && (
                  <span
                    className="text-xs font-medium line-through tabular-nums"
                    style={{ color: labelColor }}
                  >
                    {formatVnd(safeAfterAmount)}
                  </span>
                )}
              </div>
              {showAfterComparison && safeAfterAmount !== null && (
                <div
                  className="mt-0.5 text-[11px] font-medium"
                  style={{ color: isDark ? "#6ee7b7" : "#047857" }}
                >
                  Tiết kiệm {formatVnd(safeAfterAmount - safeAmount)} khi đăng ký sớm
                  {deadlineLabel ? ` (${deadlineLabel})` : ""}
                </div>
              )}
            </div>
            {safeAmount > 0 && (
              <button
                type="button"
                onClick={() => handleCopy("amount", String(safeAmount))}
                aria-label="Sao chép số tiền"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-95"
                style={{
                  backgroundColor: copiedKey === "amount" ? copiedBg : copyBtnBg,
                  color: copiedKey === "amount" ? copiedColor : copyBtnColor,
                }}
              >
                {copiedKey === "amount" ? <Check size={13} /> : <Copy size={13} />}
                {copiedKey === "amount" ? "Đã chép" : "Sao chép"}
              </button>
            )}
          </div>

          {/* Transfer Content */}
          <div
            className="flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5"
            style={{ backgroundColor: rowBg, borderColor: rowBorder }}
          >
            <div className="min-w-0 flex-1">
              <div
                className="text-[11px] font-medium"
                style={{ color: labelColor }}
              >
                Nội dung chuyển khoản
              </div>
              <div
                data-vietqr-content="true"
                className="mt-0.5 break-words font-mono text-xs font-bold leading-5"
                style={{ color: headingColor }}
              >
                {cleanContent}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("content", cleanContent)}
              aria-label="Sao chép nội dung chuyển khoản"
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-95"
              style={{
                backgroundColor: copiedKey === "content" ? copiedBg : copyBtnBg,
                color: copiedKey === "content" ? copiedColor : copyBtnColor,
              }}
            >
              {copiedKey === "content" ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === "content" ? "Đã chép" : "Sao chép"}
            </button>
          </div>
        </div>
      </div>

      {/* Optional Sponsor / Organizer Note Callout */}
      {bankInfo.note && (
        <div
          className={`flex items-start gap-2 border-t ${
            compact ? "px-3.5 py-2.5" : "px-4 py-3"
          }`}
          style={{
            backgroundColor: isDark ? "rgba(120, 53, 15, 0.25)" : "#fffbeb",
            borderColor: isDark ? "rgba(251, 191, 36, 0.28)" : "#fde68a",
          }}
        >
          <Info
            size={15}
            className="mt-0.5 shrink-0"
            style={{ color: isDark ? "#fbbf24" : "#b45309" }}
          />
          <p
            className="min-w-0 flex-1 whitespace-pre-line break-words text-xs leading-5"
            style={{ color: isDark ? "#fde68a" : "#78350f" }}
          >
            {bankInfo.note}
          </p>
        </div>
      )}
    </div>
  );
}
