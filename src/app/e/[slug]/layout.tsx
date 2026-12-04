import { LANDING_FONTS_CLASS_NAME } from "@/lib/landing/fonts";
import { HSCC_FONT_CLASS_NAME } from "@/lib/hscc/fonts";
import "@/components/hscc-portal/hscc-portal.css";

export default function PublicEventLandingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={`${LANDING_FONTS_CLASS_NAME} ${HSCC_FONT_CLASS_NAME}`}>
      {children}
    </div>
  );
}
