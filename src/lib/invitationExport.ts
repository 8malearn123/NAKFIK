// تنزيل قائمة المدعوين ملف إكسل: أسماء وأرقام وحالات وروابط، جاهزة للطباعة أو المشاركة
import { formatDate, formatTime } from "@/lib/format";
import { GUEST_TIERS, guestTracking, inviteUrl, tierOf, type Guest, type Inv } from "@/lib/invitations";

const stamp = (value: string | null | undefined) => (value ? `${formatDate(value)} ${formatTime(value)}` : "");

export const exportGuests = async (inv: Pick<Inv, "title">, guests: Guest[]) => {
  const XLSX = await import("xlsx");
  const rows = guests.map((g, i) => ({
    "م": i + 1,
    "الاسم": g.guest_name,
    "الجوال": g.guest_phone || "",
    "التصنيف": GUEST_TIERS[tierOf(g)].label,
    "الحالة": guestTracking(g).label,
    "المرافقون": g.rsvp_status === "confirmed" ? g.companions_count || 0 : "",
    "وقت الرد": stamp(g.confirmed_at),
    "وقت الدخول": stamp(g.checked_in_at),
    "وقت الخروج": stamp(g.checked_out_at),
    "رابط الدعوة": inviteUrl(g.token),
  }));
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [{ wch: 5 }, { wch: 28 }, { wch: 16 }, { wch: 10 }, { wch: 24 }, { wch: 10 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 60 }];
  // ورقة من اليمين إلى اليسار
  (sheet as any)["!views"] = [{ RTL: true }];
  const book = XLSX.utils.book_new();
  book.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(book, sheet, "المدعوون");
  XLSX.writeFile(book, `مدعوو-${inv.title.replace(/[\\/:*?"<>|]/g, " ").trim() || "المناسبة"}.xlsx`);
};
