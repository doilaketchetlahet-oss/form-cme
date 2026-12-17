import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, FileText, QrCode, ShieldCheck } from "lucide-react";
import {
  formatBusinessRegLine,
  formatWebsiteUrl,
  getLegalConfig,
  LEGAL_POLICY_LINKS,
  normalizeWebsiteDomain,
} from "@/lib/legal-config";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";

export function generateMetadata(): Metadata {
  const config = getLegalConfig();
  const domain = normalizeWebsiteDomain(config.websiteDomain);
  const siteUrl = formatWebsiteUrl(domain);
  return {
    title: `Chính sách & Quy định | ${domain}`,
    description: `Tổng hợp điều kiện giao dịch chung, chính sách thanh toán, cung cấp dịch vụ, hoàn hủy và bảo mật thông tin áp dụng cho website ${siteUrl}.`,
    alternates: {
      canonical: `${siteUrl}chinh-sach`,
    },
  };
}

export default function LegalPoliciesIndexPage() {
  const config = getLegalConfig();
  const domain = normalizeWebsiteDomain(config.websiteDomain);
  const siteUrl = formatWebsiteUrl(domain);

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 hover:text-sky-700"
          >
            <QrCode size={20} className="text-sky-700" />
            <span>{domain}</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <ArrowLeft size={14} />
            Về trang chủ
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
            <ShieldCheck size={14} />
            Công bố thông tin theo quy định Bộ Công Thương
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Chính sách &amp; Quy định sử dụng
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Toàn bộ quy định giao dịch, thanh toán, cung cấp mã QR/chứng chỉ CME, hoàn hủy và bảo mật
            dữ liệu cá nhân áp dụng cho website chính thức{" "}
            <a
              href={siteUrl}
              className="font-semibold text-sky-700 underline-offset-2 hover:underline"
            >
              {siteUrl}
            </a>
            .
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {LEGAL_POLICY_LINKS.map((item) => (
            <Link
              key={item.slug}
              href={item.href}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-sky-300 hover:shadow-sm"
            >
              <div>
                <div className="flex items-center gap-2 text-sky-700">
                  <FileText size={17} />
                  <h2 className="text-base font-bold text-slate-900 group-hover:text-sky-800">
                    {item.label}
                  </h2>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-600">{item.summary}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                Xem chi tiết <ArrowRight size={13} />
              </span>
            </Link>
          ))}
        </div>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">
            Thông tin đơn vị chủ quản website
          </h2>
          <dl className="mt-3 grid gap-2 text-xs leading-5 text-slate-700 sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-slate-500">Đơn vị sở hữu</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">{config.ownerName}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Giấy chứng nhận ĐKKD / MST</dt>
              <dd className="mt-0.5">{formatBusinessRegLine(config)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Địa chỉ trụ sở</dt>
              <dd className="mt-0.5">{config.address}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Người đại diện &amp; Liên hệ</dt>
              <dd className="mt-0.5">
                {config.representative} · Hotline: {config.hotline} · Email: {config.email}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Website chính thức áp dụng</dt>
              <dd className="mt-0.5 font-semibold text-sky-700">
                <a href={siteUrl} className="hover:underline">
                  {siteUrl}
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
