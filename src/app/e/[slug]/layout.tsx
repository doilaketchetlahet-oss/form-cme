import { LANDING_FONTS_CLASS_NAME } from "@/lib/landing/fonts";

export default function PublicEventLandingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className={LANDING_FONTS_CLASS_NAME}>{children}</div>;
}
