import { HSCC_FONT_CLASS_NAME } from "@/lib/hscc/fonts";
import "@/components/hscc-portal/hscc-portal.css";
import { EventPortalProvider } from "@/components/hscc-portal/admin/PortalContext";
import { EventPortalShell } from "@/components/hscc-portal/admin/EventPortalShell";

export default async function EventPortalLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className={HSCC_FONT_CLASS_NAME}>
      <EventPortalProvider eventId={id}>
        <EventPortalShell>{children}</EventPortalShell>
      </EventPortalProvider>
    </div>
  );
}
