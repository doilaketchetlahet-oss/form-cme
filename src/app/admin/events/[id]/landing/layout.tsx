import type { Metadata } from "next";
import { LANDING_FONTS_CLASS_NAME } from "@/lib/landing/fonts";

export const metadata: Metadata = {
  title: "Thiết kế Landing Page | I-solution Manager",
  description: "Trình thiết kế Landing Page sự kiện kéo thả theo module, gắn form đăng ký và thanh toán PayOS.",
};

export default function EventLandingStudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className={LANDING_FONTS_CLASS_NAME}>{children}</div>;
}
