"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminAccess } from "@/components/auth/AdminAccessProvider";
import { Command } from "cmdk";
import {
  Activity,
  ClipboardList,
  Dices,
  Gamepad2,
  HeartHandshake,
  LayoutDashboard,
  Layers,
  Mail,
  Send,
  Settings,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { listRegistrationForms, type RegistrationFormSummary } from "@/lib/forms";
import { listEvents, type EventRecord } from "@/lib/events";

const PAGES = [
  { label: "Tổng quan", href: "/admin", icon: LayoutDashboard },
  { label: "Sự kiện & Website Hội nghị", href: "/admin/events", icon: Layers },
  { label: "Quản lý form", href: "/admin/forms", icon: ClipboardList },
  { label: "Template thư", href: "/admin/templates", icon: Mail },
  { label: "Chiến dịch email", href: "/admin/campaigns", icon: Send },
  { label: "Phân quyền", href: "/admin/permissions", icon: ShieldCheck },
  { label: "Bốc thăm gian hàng", href: "/admin/tools/booth-draw", icon: Dices },
  { label: "Vòng quay nhận quà", href: "/admin/tools/prize-draw", icon: Dices },
  { label: "Gửi mail theo trường (SMTP)", href: "/admin/tools/mail-merge", icon: Mail },
  { label: "Thư viện game", href: "/games", icon: Gamepad2 },
  { label: "Trò chơi hợp lực (Lắc điện thoại)", href: "/admin/tools/flap", icon: Activity },
  { label: "Trao lời chúc, nhận yêu thương", href: "/admin/tools/wish-wall", icon: HeartHandshake },
  { label: "Mini-game sự kiện (Quiz / Lì xì / Ghi nhớ)", href: "/admin/tools/event-games", icon: Trophy },
  { label: "Cài đặt", href: "/admin/settings", icon: Settings },
];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
}) {
  const router = useRouter();
  const access = useAdminAccess();
  const [forms, setForms] = useState<RegistrationFormSummary[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open || loaded) return;
    let active = true;
    // listRegistrationForms() now reads the compact ~2KB server summary API (no full response table scan).
    Promise.all([listRegistrationForms(), listEvents()]).then(([formList, eventList]) => {
      if (!active) return;
      setForms(formList);
      setEvents(eventList);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [open, loaded]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Tìm kiếm"
      overlayClassName="fixed inset-0 z-[89] bg-sky-900/40 backdrop-blur-sm"
      contentClassName="fixed left-1/2 top-[12%] z-[90] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-2xl"
    >
      <Command.Input
        autoFocus
        placeholder="Tìm trang, form, sự kiện, Portal Sự kiện…"
        className="w-full border-b border-slate-100 px-4 py-3.5 text-sm text-slate-800 outline-none placeholder:text-slate-400"
      />
      <Command.List className="max-h-[60vh] overflow-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-slate-500">
          Không tìm thấy.
        </Command.Empty>

        <Command.Group
          heading="Trang"
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-slate-400"
        >
          {PAGES.filter(
            (page) => page.href !== "/admin/tools/prize-draw" || access.canAccessPrizeDraw,
          ).map((page) => (
            <Command.Item
              key={page.href}
              value={`${page.label} ${page.href}`}
              onSelect={() => go(page.href)}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 aria-selected:bg-sky-50 aria-selected:text-sky-800"
            >
              <page.icon size={15} className="text-sky-500" />
              {page.label}
            </Command.Item>
          ))}
        </Command.Group>

        {events.length > 0 && (
          <Command.Group
            heading="Dashboard Sự kiện"
            className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-slate-400"
          >
            {events.map((event) => (
              <Command.Item
                key={`portal-${event.id}`}
                value={`portal dashboard website landing page su kien ${event.name} ${event.slug ?? ""} ${event.custom_domain ?? ""}`}
                onSelect={() => go(`/admin/events/${event.id}/portal`)}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 aria-selected:bg-sky-50 aria-selected:text-sky-800"
              >
                <LayoutDashboard size={15} className="text-sky-600" />
                <span className="truncate">{event.name}</span>
                <span className="ml-auto shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                  {event.landing_status === "published" ? "Đang xuất bản" : "Bản nháp"}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {forms.length > 0 && (
          <Command.Group
            heading="Form"
            className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-slate-400"
          >
            {forms.map((form) => (
              <Command.Item
                key={form.id}
                value={`form ${form.title} ${form.id}`}
                onSelect={() => go(`/admin/forms/${form.id}`)}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 aria-selected:bg-sky-50 aria-selected:text-sky-800"
              >
                <ClipboardList size={15} className="text-sky-500" />
                <span className="truncate">{form.title}</span>
                <span className="ml-auto shrink-0 text-[11px] text-slate-400">
                  {form.responseCount.toLocaleString("vi-VN")} đăng ký
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {events.length > 0 && (
          <Command.Group
            heading="Sự kiện"
            className="mt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-slate-400"
          >
            {events.map((event) => (
              <Command.Item
                key={event.id}
                value={`event su kien ${event.name}`}
                onSelect={() => go("/admin/events")}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 aria-selected:bg-sky-50 aria-selected:text-sky-800"
              >
                <Layers size={15} className="text-indigo-500" />
                <span className="truncate">{event.name}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
