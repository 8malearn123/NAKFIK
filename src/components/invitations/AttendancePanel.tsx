import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Download, Heart, ScanLine } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import StatCard from "@/components/app/StatCard";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { computeStay, formatDuration } from "@/lib/attendance";
import { formatNumber, formatPercent, percent } from "@/lib/format";
import { exportGuests } from "@/lib/invitationExport";
import { GUEST_TIERS, TIER_TONES, formatStamp, isEnded, tierOf, type Guest, type Inv } from "@/lib/invitations";
import { choiceCls } from "./ui";

interface Scan { guest_id: string; day_id: string | null; scan_type: string; scanned_at: string }
interface Day { id: string; day_number: number; day_date: string; title: string | null }

interface AttendancePanelProps {
  inv: Inv;
  guests: Guest[];
  onOpenCheckIn: () => void;
  onThanks: () => void;
}

/** من حضر ومتى: تُعبأ تلقائياً من مسح رموز المدعوين عند الباب */
const AttendancePanel = ({ inv, guests, onOpenCheckIn, onThanks }: AttendancePanelProps) => {
  const [scans, setScans] = useState<Scan[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [day, setDay] = useState("all");

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from("invitation_guest_scans" as any).select("guest_id, day_id, scan_type, scanned_at").eq("invitation_id", inv.id).order("scanned_at"),
      supabase.from("invitation_days" as any).select("id, day_number, day_date, title").eq("invitation_id", inv.id).order("day_number"),
    ]).then(([scansRes, daysRes]) => {
      if (!alive) return;
      setScans(scansRes.error ? [] : (((scansRes.data as any) || []) as Scan[]));
      setDays(daysRes.error ? [] : (((daysRes.data as any) || []) as Day[]));
    });
    return () => { alive = false; };
    // الحضور يتغير مع كل تحديث لقائمة المدعوين
  }, [inv.id, guests]);

  // المعتذرون لا يدخلون في قائمة الحضور إلا إذا حضروا فعلاً
  const expected = useMemo(() => guests.filter((g) => g.rsvp_status !== "declined" || g.checked_in_at), [guests]);

  // أول دخول وآخر خروج ضمن اليوم المختار
  const timesOf = (g: Guest): { entry: string | null; exit: string | null } => {
    let entry: string | null = null;
    let exit: string | null = null;
    for (const sc of scans) {
      if (sc.guest_id !== g.id || (day !== "all" && sc.day_id !== day)) continue;
      if (sc.scan_type === "entry" && !entry) entry = sc.scanned_at;
      if (sc.scan_type === "exit") exit = sc.scanned_at;
    }
    if (day === "all") {
      entry = entry || g.checked_in_at;
      exit = exit || g.checked_out_at || null;
    }
    return { entry, exit };
  };

  const rows = expected
    .map((g) => ({ g, ...timesOf(g) }))
    .sort((a, b) => (a.entry && b.entry ? a.entry.localeCompare(b.entry) : a.entry ? -1 : b.entry ? 1 : a.g.guest_name.localeCompare(b.g.guest_name, "ar")));
  const entered = rows.filter((r) => r.entry).length;
  const inside = rows.filter((r) => r.entry && !r.exit).length;
  const left = rows.filter((r) => r.exit).length;
  const ended = isEnded(inv);
  // تسجيل الخروج اختياري: من لا يستخدمه لا يرى «بالداخل الآن» ولا أعمدة الخروج الفارغة
  const tracksExit = left > 0;

  if (guests.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState icon={ClipboardList} title="لا يوجد حضور بعد" description="أضف المدعوين أولاً، وستظهر هنا أوقات دخولهم يوم المناسبة" />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
        <StatCard label="المتوقع حضورهم" value={formatNumber(rows.length)} note="أكّدوا أو لم يردّوا" />
        <StatCard label="حضروا" value={formatNumber(entered)} note={`${formatPercent(percent(entered, rows.length))} من المتوقعين`} />
        {tracksExit ? (
          <>
            <StatCard label={ended ? "لم يُسجَّل خروجهم" : "بالداخل الآن"} value={formatNumber(inside)} />
            <StatCard label="غادروا" value={formatNumber(left)} />
          </>
        ) : (
          <>
            <StatCard label={ended ? "لم يحضروا" : "لم يحضروا بعد"} value={formatNumber(rows.length - entered)} />
            <StatCard label="مرافقو الحاضرين" value={formatNumber(rows.filter((r) => r.entry).reduce((sum, r) => sum + (r.g.companions_count || 0), 0))} note="كما سجّلوا عند التأكيد" />
          </>
        )}
      </div>

      <section className="overflow-hidden rounded-2xl bg-card shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold leading-6">قائمة الحضور</h2>
            <p className="text-[13px] leading-5 text-muted-foreground">تُسجَّل تلقائياً عند مسح رمز المدعو أو اختيار اسمه في شاشة تسجيل الحضور</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" title="تنزيل القائمة (إكسل)" aria-label="تنزيل القائمة (إكسل)" onClick={() => exportGuests(inv, guests)}><Download className="h-4 w-4" /></Button>
            {ended && entered > 0 && inv.status !== "cancelled" && (
              <Button variant="soft" onClick={onThanks}><Heart className="h-4 w-4" /> اشكر الحاضرين</Button>
            )}
            {!ended && <Button onClick={onOpenCheckIn}><ScanLine className="h-4 w-4" /> افتح تسجيل الحضور</Button>}
          </div>
        </div>

        {days.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-4 sm:px-6">
            <button type="button" aria-pressed={day === "all"} onClick={() => setDay("all")} className={`${choiceCls(day === "all")} h-8 rounded-lg px-3 text-[13px] font-semibold`}>كامل المناسبة</button>
            {days.map((d) => (
              <button key={d.id} type="button" aria-pressed={day === d.id} onClick={() => setDay(d.id)} className={`${choiceCls(day === d.id)} h-8 rounded-lg px-3 text-[13px] font-semibold`}>
                {d.title || `اليوم ${d.day_number}`}
              </button>
            ))}
          </div>
        )}

        <div className="border-t border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4 sm:ps-6">المدعو</TableHead>
                <TableHead className="hidden sm:table-cell">التصنيف</TableHead>
                <TableHead>الدخول</TableHead>
                {tracksExit && <TableHead className="hidden sm:table-cell">الخروج</TableHead>}
                {tracksExit && <TableHead className="hidden pe-6 md:table-cell">مدة البقاء</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ g, entry, exit }) => {
                const tier = tierOf(g);
                const stay = computeStay(entry, exit);
                return (
                  <TableRow key={g.id}>
                    <TableCell className="ps-4 font-semibold sm:ps-6">{g.guest_name}</TableCell>
                    <TableCell className="hidden sm:table-cell"><StatusBadge tone={TIER_TONES[tier]}><bdi>{GUEST_TIERS[tier].label}</bdi></StatusBadge></TableCell>
                    <TableCell className="whitespace-nowrap">
                      {entry ? formatStamp(entry) : <span className="text-xs text-muted-foreground">{ended ? "لم يحضر" : "لم يحضر بعد"}</span>}
                    </TableCell>
                    {tracksExit && (
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        {exit ? formatStamp(exit) : entry && !ended ? <StatusBadge tone="primary">بالداخل</StatusBadge> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                    )}
                    {tracksExit && (
                      <TableCell className="hidden whitespace-nowrap pe-6 md:table-cell">{stay ? <span className="font-semibold">{formatDuration(stay)}</span> : <span className="text-muted-foreground">—</span>}</TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
};

export default AttendancePanel;
