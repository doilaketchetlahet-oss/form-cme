import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ConfirmProvider } from "@/lib/ui/confirm";
import { AppToaster } from "@/components/ui/AppToaster";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

function resolveSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withScheme);
      return parsed.origin;
    } catch {
      continue;
    }
  }
  return "http://localhost:3000";
}

const SITE_URL = resolveSiteUrl();

export const metadata: Metadata = {
  title: "I-solution Manager - Đăng ký, Landing Page & Check-in sự kiện",
  description:
    "Tự động tạo Landing Page sự kiện kéo thả với tên miền riêng, biểu mẫu đăng ký & thanh toán PayOS, QR check-in, dashboard khách tham dự và face check-in VIP cho hội thảo CME.",
  metadataBase: new URL(SITE_URL),
  openGraph: {
    title: "I-solution Manager",
    description:
      "Landing Page sự kiện tên miền riêng, form đăng ký & thanh toán PayOS, QR check-in và face check-in VIP.",
    url: SITE_URL,
    siteName: "I-solution Manager",
    locale: "vi_VN",
    type: "website",
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "I-solution Manager" }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      className={cn(beVietnamPro.variable, "font-sans")}
      style={{ ["--font-display" as string]: "var(--font-sans)" }}
    >
      <body style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}>
        <ConfirmProvider>
          {children}
          <AppToaster />
        </ConfirmProvider>
      </body>
    </html>
  );
}
