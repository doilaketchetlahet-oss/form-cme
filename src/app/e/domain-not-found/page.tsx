import type { Metadata } from "next";
import { Globe, CalendarX2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Trang sự kiện chưa sẵn sàng",
  description: "Tên miền này chưa được kết nối tới một trang sự kiện đang xuất bản.",
  robots: { index: false, follow: false },
};

export default function EventDomainNotFoundPage() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-slate-50 via-white to-sky-50/40 px-4 py-16 flex items-center justify-center">
      <section className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 border border-sky-100">
          <CalendarX2 size={30} />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Trang sự kiện chưa được xuất bản
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-slate-600">
          Tên miền này hiện chưa gắn với sự kiện nào đang hoạt động, hoặc Ban tổ chức đang cập nhật nội dung trang.
        </p>
        <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-left text-xs leading-5 text-slate-500">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1">
            <Globe size={13} /> Dành cho Ban tổ chức
          </div>
          Kiểm tra lại trạng thái <span className="font-semibold text-slate-700">Xuất bản (Published)</span> và cấu hình tên miền trong trang quản trị sự kiện.
        </div>
      </section>
    </main>
  );
}
