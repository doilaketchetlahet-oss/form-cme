import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, FileText, QrCode, ShieldCheck } from "lucide-react";
import {
  formatWebsiteUrl,
  getLegalConfig,
  LEGAL_POLICY_LINKS,
  normalizeWebsiteDomain,
} from "@/lib/legal-config";
import { getLegalPolicyDocument, isLegalPolicySlug } from "@/lib/legal-policies";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";

type PolicyPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return LEGAL_POLICY_LINKS.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: PolicyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const config = getLegalConfig();
  const domain = normalizeWebsiteDomain(config.websiteDomain);
  const siteUrl = formatWebsiteUrl(domain);
  if (!isLegalPolicySlug(slug)) {
    return { title: `Không tìm thấy chính sách | ${domain}` };
  }
  const doc = getLegalPolicyDocument(slug, config);
  return {
    title: `${doc.title} | ${domain}`,
    description: doc.subtitle,
    alternates: {
      canonical: `${siteUrl}chinh-sach/${slug}`,
    },
  };
}

export default async function LegalPolicyDetailPage({ params }: PolicyPageProps) {
  const { slug } = await params;
  if (!isLegalPolicySlug(slug)) {
    notFound();
  }

  const config = getLegalConfig();
  const domain = normalizeWebsiteDomain(config.websiteDomain);
  const siteUrl = formatWebsiteUrl(domain);
  const doc = getLegalPolicyDocument(slug, config);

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
          <div className="flex items-center gap-2">
            <Link
              href="/chinh-sach"
              className="hidden rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:inline-flex"
            >
              Tất cả chính sách
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <ArrowLeft size={14} />
              Trang chủ
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Sidebar policy navigation */}
          <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              Danh mục chính sách
            </p>
            <nav aria-label="Danh mục chính sách" className="flex flex-col gap-1">
              {LEGAL_POLICY_LINKS.map((item) => {
                const active = item.slug === doc.slug;
                return (
                  <Link
                    key={item.slug}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "bg-sky-700 text-white shadow-xs"
                        : "text-slate-700 hover:bg-white hover:text-sky-700"
                    }`}
                  >
                    <FileText size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>

          {/* Policy content */}
          <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="border-b border-slate-100 pb-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-800">
                <ShieldCheck size={13} />
                {doc.legalBasis}
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                {doc.title}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">{doc.subtitle}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays size={13} />
                  Cập nhật gần nhất: {config.policiesUpdatedAt}
                </span>
                <span>·</span>
                <span>
                  Website áp dụng:{" "}
                  <a href={siteUrl} className="font-semibold text-sky-700 hover:underline">
                    {siteUrl}
                  </a>
                </span>
                <span>·</span>
                <span>Đơn vị vận hành: {config.ownerName}</span>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              {doc.sections.map((section) => (
                <section key={section.id} id={section.id} className="space-y-2.5">
                  <h2 className="text-base font-bold text-slate-900">{section.heading}</h2>
                  {section.paragraphs?.map((paragraph, idx) => (
                    <p key={idx} className="text-sm leading-6 text-slate-700">
                      {paragraph}
                    </p>
                  ))}
                  {section.bullets && section.bullets.length > 0 ? (
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-slate-700">
                      {section.bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>
          </article>
        </div>
      </main>

      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
