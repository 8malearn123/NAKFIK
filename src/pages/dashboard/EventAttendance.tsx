import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Copy, DoorOpen, Download, LogIn, LogOut, ScanLine, Search, Users, X } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { copyText } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEventPage, type EventRow } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { computeStay, formatDuration } from "@/lib/attendance";
import { ATTENDEE_CLASS_META, classifyAttendee, type AttendeeClass } from "@/lib/attendeeClass";
import { describeError } from "@/lib/errors";
import { formatDateShort, formatNumber, formatTime } from "@/lib/format";

// قائمة الحضور تُعبأ من عمليات المسح عند البوابات:
// الدخول = أول مسحة دخول، الخروج = آخر مسحة خروج، والمدة تُحسب بينهما.

interface ScanRow {
  registration_id: string | null;
  scan_type: string;
  scanned_at: string;
  event_day_id?: string | null;
}

interface EventDay {
  id: string;
  day_number: number;
  day_date: string;
  title: string | null;
}

interface BaseRow {
  regId: string;
  name: string;
  tier: AttendeeClass;
  ticketName: string;
  ticketType: string | null;
  status: string;
  fallbackEntry: string | null;
}

interface Row extends BaseRow {
  entry: string | null;
  exit: string | null;
}

interface RegistrationRow {
  id: string;
  attendee_id: string;
  checked_in_at: string | null;
  status: string;
  ticket: { name_ar: string | null; name_en: string | null; type: string | null } | null;
}

type Presence = "all" | "inside" | "left" | "absent";

const PRESENCE: { key: Presence; label: string }[] = [
  { key: "all", label: "كل المسجلين" },
  { key: "inside", label: "بالداخل الآن" },
  { key: "left", label: "غادروا" },
  { key: "absent", label: "لم يحضروا بعد" },
];

const TIER_TONES: Record<AttendeeClass, StatusTone> = {
  vvip: "warning",
  vip: "primary",
  speaker: "primary",
  organizer: "neutral",
  regular: "neutral",
};

const REGISTRATION_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  confirmed: { label: "مؤكد", tone: "primary" },
  checked_in: { label: "حضر", tone: "success" },
  pending: { label: "بانتظار التأكيد", tone: "warning" },
  cancelled: { label: "ملغي", tone: "neutral" },
};

const TICKET_TYPES: Record<string, string> = { free: "مجانية", paid: "مدفوعة", vip: "VIP" };

const fmtTime = (iso: string) => `${formatDateShort(iso)}، ${formatTime(iso)}`;
const statusOf = (status: string) => REGISTRATION_STATUS[status] ?? { label: status, tone: "neutral" as StatusTone };
// القيمة التي فيها فاصلة أو علامة تنصيص تُحاط بتنصيص حتى لا تنزاح الأعمدة
const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

const EventAttendance = () => {
  const { eventId } = useParams();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const [base, setBase] = useState<BaseRow[]>([]);
  const [scans, setScans] = useState<ScanRow[]>([]);
  const [eventDays, setEventDays] = useState<EventDay[]>([]);
  const [dayFilter, setDayFilter] = useState("all");
  const [presence, setPresence] = useState<Presence>("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!ownedId) return;
    const [regsRes, scansRes, daysRes] = await Promise.all([
      supabase.from("registrations").select("id, attendee_id, checked_in_at, status, ticket:tickets(name_ar, name_en, type)").eq("event_id", ownedId),
      supabase.from("scan_events").select("registration_id, scan_type, scanned_at, event_day_id").eq("event_id", ownedId).order("scanned_at"),
      supabase.from("event_days" as never).select("id, day_number, day_date, title").eq("event_id", ownedId).order("day_number"),
    ]);
    if (regsRes.error) {
      describeError(regsRes.error);
      setLoadError(true);
      setLoading(false);
      return;
    }

    // حساب لم يُفعَّل له تقسيم الأيام: عمليات المسح فيه بلا يوم، فنقرؤها بدونه
    let scanRows = (scansRes.data ?? []) as unknown as ScanRow[];
    if (scansRes.error) {
      const plain = await supabase.from("scan_events").select("registration_id, scan_type, scanned_at").eq("event_id", ownedId).order("scanned_at");
      if (plain.error) {
        describeError(plain.error);
        setLoadError(true);
        setLoading(false);
        return;
      }
      scanRows = (plain.data ?? []) as ScanRow[];
    }

    const regs = ((regsRes.data ?? []) as unknown as (Omit<RegistrationRow, "ticket"> & { ticket: RegistrationRow["ticket"] | RegistrationRow["ticket"][] })[]).map(
      (r): RegistrationRow => ({ ...r, ticket: Array.isArray(r.ticket) ? r.ticket[0] ?? null : r.ticket }),
    );

    const ids = [...new Set(regs.map((r) => r.attendee_id))];
    const names: Record<string, string> = {};
    if (ids.length) {
      const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      for (const p of profiles ?? []) names[p.id] = p.full_name || "";
    }

    setScans(scanRows);
    setEventDays(daysRes.error ? [] : ((daysRes.data ?? []) as unknown as EventDay[]));
    setBase(
      regs.map((r) => ({
        regId: r.id,
        name: names[r.attendee_id] || "بلا اسم",
        tier: classifyAttendee(r.ticket?.name_ar, r.ticket?.name_en, r.ticket?.type),
        ticketName: r.ticket?.name_ar || "بلا تذكرة",
        ticketType: r.ticket?.type ?? null,
        status: r.status,
        fallbackEntry: r.checked_in_at || null,
      })),
    );
    setLoadError(false);
    setLoading(false);
  }, [ownedId]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  // أول دخول وآخر خروج ضمن اليوم المختار، ومن دخل أولاً يظهر أولاً
  const rows = useMemo<Row[]>(() => {
    const scoped = dayFilter === "all" ? scans : scans.filter((sc) => sc.event_day_id === dayFilter);
    const firstEntry: Record<string, string> = {};
    const lastExit: Record<string, string> = {};
    for (const sc of scoped) {
      if (!sc.registration_id) continue;
      if (sc.scan_type === "entry" && !firstEntry[sc.registration_id]) firstEntry[sc.registration_id] = sc.scanned_at;
      if (sc.scan_type === "exit") lastExit[sc.registration_id] = sc.scanned_at;
    }
    return base
      .map((b) => ({
        ...b,
        entry: firstEntry[b.regId] || (dayFilter === "all" ? b.fallbackEntry : null),
        exit: lastExit[b.regId] || null,
      }))
      .sort((a, b) => (a.entry && b.entry ? a.entry.localeCompare(b.entry) : a.entry ? -1 : b.entry ? 1 : a.name.localeCompare(b.name, "ar")));
  }, [base, scans, dayFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (presence === "inside" && !(r.entry && !r.exit)) return false;
      if (presence === "left" && !r.exit) return false;
      if (presence === "absent" && (r.entry || r.status === "cancelled")) return false;
      return !q || r.name.toLowerCase().includes(q) || r.ticketName.toLowerCase().includes(q);
    });
  }, [rows, search, presence]);

  const stats = useMemo(() => {
    const cancelled = rows.filter((r) => r.status === "cancelled" && !r.entry).length;
    return {
      total: rows.length - cancelled,
      cancelled,
      entered: rows.filter((r) => r.entry).length,
      inside: rows.filter((r) => r.entry && !r.exit).length,
      left: rows.filter((r) => r.exit).length,
    };
  }, [rows]);

  const ticketLine = (r: Row) => (r.ticketType && TICKET_TYPES[r.ticketType] ? `${r.ticketName} · ${TICKET_TYPES[r.ticketType]}` : r.ticketName);
  const filtering = !!search.trim() || presence !== "all";
  const clearFilters = () => {
    setSearch("");
    setPresence("all");
  };

  const exportCSV = () => {
    const header = ["الاسم", "التصنيف", "التذكرة", "نوع التذكرة", "حالة التسجيل", "وقت الدخول", "وقت الخروج", "مدة البقاء"];
    const lines = filtered.map((r) => {
      const stay = computeStay(r.entry, r.exit);
      return [
        r.name,
        ATTENDEE_CLASS_META[r.tier].label,
        r.ticketName,
        (r.ticketType && TICKET_TYPES[r.ticketType]) || "",
        statusOf(r.status).label,
        r.entry ? fmtTime(r.entry) : "",
        r.exit ? fmtTime(r.exit) : "",
        stay ? formatDuration(stay) : "",
      ];
    });
    const csv = [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\n");
    // علامة BOM في أول الملف تجعل Excel يقرأ العربية صحيحة
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `قائمة-الحضور-${(page.event?.title_ar ?? "").replace(/[\\/:*?"<>|]/g, " ").trim() || "الفعالية"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(filtering ? `نُزّلت النتائج المعروضة (${formatNumber(filtered.length)})` : "نُزّلت قائمة الحضور");
  };

  const copyEventLink = async (event: EventRow) => {
    const link = `${window.location.origin}/events/${event.id}`;
    if (await copyText(link)) toast.success("نُسخ رابط الفعالية");
    else toast.error(`تعذّر النسخ. الرابط: ${link}`);
  };

  const emptyState = (event: EventRow) =>
    event.type === "private" ? (
      <EmptyState
        icon={Users}
        title="لا يوجد مسجلون بعد"
        description="هذه فعالية خاصة. أضف المدعوين وأرسل لهم دعواتهم من تبويب «المدعوون»."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button asChild><Link to={`/dashboard/events/${event.id}/guests`}><Users className="h-4 w-4" /> فتح قائمة المدعوين</Link></Button>
            <Button asChild variant="outline"><Link to={`/dashboard/check-in?event=${event.id}`}><ScanLine className="h-4 w-4" /> فتح تسجيل الحضور</Link></Button>
          </div>
        }
      />
    ) : (
      <EmptyState
        icon={Users}
        title="لا يوجد مسجلون بعد"
        description={
          event.status === "published"
            ? "شارك رابط الفعالية ليبدأ التسجيل. يظهر كل مسجل هنا، ثم وقت دخوله وخروجه يوم الفعالية."
            : "رابط الفعالية يعمل بعد نشرها. وحين يبدأ التسجيل يظهر كل مسجل هنا، ثم وقت دخوله وخروجه."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button onClick={() => copyEventLink(event)}><Copy className="h-4 w-4" /> نسخ رابط الفعالية</Button>
            <Button asChild variant="outline"><Link to={`/dashboard/check-in?event=${event.id}`}><ScanLine className="h-4 w-4" /> فتح تسجيل الحضور</Link></Button>
          </div>
        }
      />
    );

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="attendance"
      title="قائمة الحضور"
      description="تُعبأ تلقائياً من عمليات المسح عند البوابات: وقت الدخول والخروج ومدة البقاء"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      actions={
        <Button variant="outline" onClick={exportCSV} disabled={filtered.length === 0}>
          <Download className="h-4 w-4" /> تنزيل (CSV)
        </Button>
      }
      skeleton={
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
          <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />
        </>
      }
    >
      {(event) => (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
            <StatCard
              label="إجمالي المسجلين"
              value={formatNumber(stats.total)}
              icon={Users}
              note={stats.cancelled > 0 ? `لا يشمل الملغاة (${formatNumber(stats.cancelled)})` : undefined}
            />
            <StatCard label="دخلوا الفعالية" value={formatNumber(stats.entered)} icon={LogIn} />
            <StatCard label="بالداخل الآن" value={formatNumber(stats.inside)} icon={DoorOpen} />
            <StatCard label="غادروا" value={formatNumber(stats.left)} icon={LogOut} />
          </div>

          {rows.length === 0 ? (
            <div className="rounded-2xl bg-card shadow-soft">{emptyState(event)}</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="ابحث بالاسم أو التذكرة"
                    aria-label="ابحث في المسجلين"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="px-9"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="مسح البحث"
                      className="absolute end-0 top-0 grid h-10 w-10 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <Select value={presence} onValueChange={(v) => setPresence(v as Presence)}>
                  <SelectTrigger aria-label="تصفية بالحضور" className="w-auto min-w-[150px] flex-1 gap-2 font-medium sm:flex-none"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRESENCE.map((p) => <SelectItem key={p.key} value={p.key}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {eventDays.length > 0 && (
                  <Select value={dayFilter} onValueChange={setDayFilter}>
                    <SelectTrigger aria-label="عرض حسب اليوم" className="w-auto min-w-[150px] flex-1 gap-2 font-medium sm:flex-none"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كامل الفعالية</SelectItem>
                      {eventDays.map((d) => <SelectItem key={d.id} value={d.id}>{d.title || `اليوم ${d.day_number}`}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-2xl bg-card shadow-soft">
                  <EmptyState
                    icon={Search}
                    title={search.trim() ? "لا يوجد مسجل يطابق بحثك" : "لا يوجد مسجلون بهذه الحالة"}
                    action={<Button variant="outline" onClick={clearFilters}>عرض كل المسجلين</Button>}
                  />
                </div>
              ) : (
                <Panel
                  flush
                  title="المسجلون"
                  description={filtering ? `${formatNumber(filtered.length)} من أصل ${formatNumber(rows.length)}` : undefined}
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">الاسم</TableHead>
                        <TableHead className="hidden lg:table-cell">التصنيف</TableHead>
                        <TableHead className="hidden sm:table-cell">حالة التسجيل</TableHead>
                        <TableHead className="pe-6 sm:pe-4">الدخول</TableHead>
                        <TableHead className="hidden sm:table-cell">الخروج</TableHead>
                        <TableHead className="hidden pe-6 md:table-cell">مدة البقاء</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((r) => {
                        const status = statusOf(r.status);
                        const stay = computeStay(r.entry, r.exit);
                        return (
                          <TableRow key={r.regId}>
                            <TableCell className="ps-6">
                              <p className="font-semibold leading-[22px]">{r.name}</p>
                              <p className="text-xs leading-[18px] text-muted-foreground"><bdi>{ticketLine(r)}</bdi></p>
                              {/* الجوال: الأعمدة المخفية تنزل تحت الاسم */}
                              <div className="mt-1.5 sm:hidden"><StatusBadge tone={status.tone}>{status.label}</StatusBadge></div>
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              <StatusBadge tone={TIER_TONES[r.tier]}><bdi>{ATTENDEE_CLASS_META[r.tier].label}</bdi></StatusBadge>
                            </TableCell>
                            <TableCell className="hidden sm:table-cell"><StatusBadge tone={status.tone}>{status.label}</StatusBadge></TableCell>
                            <TableCell className="pe-6 sm:pe-4">
                              {r.entry ? <span className="whitespace-nowrap">{fmtTime(r.entry)}</span> : <span className="whitespace-nowrap text-xs text-muted-foreground">لم يحضر بعد</span>}
                              {r.entry && (
                                <p className="mt-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                                  {r.exit ? `خرج ${formatTime(r.exit)}${stay ? `، بقي ${formatDuration(stay)}` : ""}` : "بالداخل الآن"}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">
                              {r.exit ? fmtTime(r.exit) : r.entry ? <StatusBadge tone="success">بالداخل</StatusBadge> : null}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap pe-6 md:table-cell">
                              {stay ? <span className="font-semibold">{formatDuration(stay)}</span> : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </Panel>
              )}
            </>
          )}
        </>
      )}
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventAttendancePage = () => {
  const { eventId } = useParams();
  return <EventAttendance key={eventId} />;
};

export default EventAttendancePage;
