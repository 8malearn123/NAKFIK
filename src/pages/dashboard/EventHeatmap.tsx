import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, DoorOpen, ScanLine, TrendingUp } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { CHART_COLORS } from "@/components/app/TrendChart";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { dateFromKey, localDateKey, untyped } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEventPage } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatDateShort, formatNumber, formatPercent, formatTimeWithSeconds, formatWeekday } from "@/lib/format";

interface Checkpoint {
  id: string;
  name_ar: string;
  capacity: number;
  color: string;
  checkpoint_type: string;
  is_active: boolean;
}

interface ScanRow {
  id: string;
  checkpoint_id: string | null;
  scanned_at: string;
  registration_id: string | null;
  attendee_id: string | null;
  scan_type: string;
}

// اسم الحاضر وتذكرته لكل تسجيل. القيمة null تعني أن التسجيل لم يعد متاحاً
interface RegMeta {
  ticket_name: string | null;
  attendee_name: string | null;
}

interface EventDay {
  id: string;
  day_number: number;
  day_date: string;
  title: string | null;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MAX_SCANS = 2000;
const NO_TICKET = "بدون تذكرة";

const pressureBucket = (pct: number): { label: string; tone: StatusTone; bar: string } => {
  if (pct >= 90) return { label: "ممتلئ", tone: "danger", bar: CHART_COLORS.danger };
  if (pct >= 75) return { label: "ضغط عالٍ", tone: "danger", bar: CHART_COLORS.danger };
  if (pct >= 50) return { label: "متوسط", tone: "warning", bar: CHART_COLORS.gold };
  if (pct >= 25) return { label: "منخفض", tone: "success", bar: CHART_COLORS.primary };
  return { label: "هادئ", tone: "neutral", bar: CHART_COLORS.primary };
};

// تدرج بلون واحد للكثافة: كل درجة أغمق من سابقتها، والنص يبقى مقروءاً بنسبة 4.5:1 على الأقل
const HEAT_STEPS = ["#EDE7F2", "#D5C8E0", "#B9A7C6", "#7A5C92", "#492C5A"];

const heatStyle = (pct: number) => {
  if (pct === 0) return undefined;
  const step = pct < 20 ? 0 : pct < 40 ? 1 : pct < 60 ? 2 : pct < 80 ? 3 : 4;
  return { background: HEAT_STEPS[step], color: step >= 3 ? "#FFFFFF" : "#1C1524" };
};

const feedLabel = (n: number) => {
  if (n === 1) return "آخر عملية";
  if (n === 2) return "آخر عمليتين";
  return `آخر ${formatNumber(n)} ${n <= 10 ? "عمليات" : "عملية"}`;
};

// روابط الاستعلام تطول مع كثرة المعرّفات، فنقسمها على طلبات
const chunked = <T,>(list: T[], size = 150) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const EventHeatmap = () => {
  const { eventId } = useParams();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [scans, setScans] = useState<ScanRow[]>([]);
  const [regs, setRegs] = useState<Record<string, RegMeta>>({});
  const [eventDays, setEventDays] = useState<EventDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // اليوم المختار للعرض بصيغة YYYY-MM-DD، أو null لليوم الأنسب تلقائياً
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const requested = useRef(new Set<string>());

  // اسم الحاضر وتذكرته لتسجيلات لم نجلبها بعد: عند التحميل، ومع كل مسحة تصل مباشرة
  const loadRegMeta = useCallback(async (ids: string[]) => {
    const fresh = [...new Set(ids)].filter((id) => !requested.current.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => requested.current.add(id));

    const found: { id: string; ticket_id: string | null; attendee_id: string }[] = [];
    for (const part of chunked(fresh)) {
      const { data, error } = await supabase.from("registrations").select("id, ticket_id, attendee_id").in("id", part);
      if (error) {
        // تعذّر الجلب: نسمح بمحاولة لاحقة بدل إظهارها «بدون تذكرة»
        part.forEach((id) => requested.current.delete(id));
        continue;
      }
      found.push(...(data ?? []));
    }

    const ticketIds = [...new Set(found.map((r) => r.ticket_id).filter((id): id is string => !!id))];
    const attendeeIds = [...new Set(found.map((r) => r.attendee_id).filter(Boolean))];
    const ticketNames = new Map<string, string>();
    const attendeeNames = new Map<string, string>();
    await Promise.all([
      ...chunked(ticketIds).map(async (part) => {
        const { data } = await supabase.from("tickets").select("id, name_ar").in("id", part);
        for (const t of data ?? []) ticketNames.set(t.id, t.name_ar);
      }),
      ...chunked(attendeeIds).map(async (part) => {
        const { data } = await supabase.from("profiles").select("id, full_name").in("id", part);
        for (const p of data ?? []) if (p.full_name) attendeeNames.set(p.id, p.full_name);
      }),
    ]);

    const meta: Record<string, RegMeta> = {};
    for (const r of found) {
      meta[r.id] = {
        ticket_name: r.ticket_id ? ticketNames.get(r.ticket_id) ?? null : NO_TICKET,
        attendee_name: attendeeNames.get(r.attendee_id) ?? null,
      };
    }
    // تسجيل لم يرجع من الخادم (حُذف مثلاً) يُعلَّم حتى لا يبقى بانتظار التحميل
    for (const id of fresh) if (requested.current.has(id) && !meta[id]) meta[id] = { ticket_name: null, attendee_name: null };
    setRegs((prev) => ({ ...prev, ...meta }));
  }, []);

  const load = useCallback(async () => {
    if (!ownedId) return;
    const [gatesRes, scansRes, daysRes] = await Promise.all([
      supabase.from("checkpoints").select("id, name_ar, capacity, color, checkpoint_type, is_active").eq("event_id", ownedId).order("display_order"),
      supabase
        .from("scan_events")
        .select("id, checkpoint_id, scanned_at, registration_id, attendee_id, scan_type")
        .eq("event_id", ownedId)
        .order("scanned_at", { ascending: false })
        .limit(MAX_SCANS),
      untyped("event_days").select("id, day_number, day_date, title").eq("event_id", ownedId).order("day_number"),
    ]);
    if (gatesRes.error || scansRes.error) {
      describeError(gatesRes.error ?? scansRes.error);
      setLoadError(true);
      setLoading(false);
      return;
    }
    const list = (scansRes.data ?? []) as ScanRow[];
    setCheckpoints((gatesRes.data ?? []).map((c) => ({ ...c, capacity: c.capacity ?? 0 })));
    // مسحة وصلت مباشرة أثناء التحميل تبقى مع القائمة
    setScans((prev) => [...prev.filter((s) => !list.some((x) => x.id === s.id)), ...list].sort((a, b) => b.scanned_at.localeCompare(a.scanned_at)).slice(0, MAX_SCANS));
    setEventDays(daysRes.error ? [] : ((daysRes.data ?? []) as unknown as EventDay[]));
    setLoadError(false);
    setLoading(false);
    loadRegMeta(list.map((s) => s.registration_id).filter((id): id is string => !!id));
  }, [ownedId, loadRegMeta]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  // التحديث المباشر: كل مسحة جديدة تدخل القائمة ويُجلب اسم صاحبها وتذكرته
  useEffect(() => {
    if (!ownedId) return;
    const channel = supabase
      .channel(`heatmap-${ownedId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scan_events", filter: `event_id=eq.${ownedId}` }, (payload) => {
        const row = payload.new as ScanRow;
        const scan: ScanRow = {
          id: row.id, checkpoint_id: row.checkpoint_id, scanned_at: row.scanned_at,
          registration_id: row.registration_id, attendee_id: row.attendee_id, scan_type: row.scan_type,
        };
        setScans((prev) => (prev.some((s) => s.id === scan.id) ? prev : [scan, ...prev].slice(0, MAX_SCANS)));
        if (scan.registration_id) loadRegMeta([scan.registration_id]);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [ownedId, loadRegMeta]);

  /* ======================= اليوم المعروض ======================= */

  // كل المقارنات بتاريخ الجهاز المحلي، فمسحة بعد منتصف الليل لا تُحسب على اليوم السابق
  const todayKey = localDateKey();
  const scanDays = useMemo(() => new Set(scans.map((s) => localDateKey(s.scanned_at))), [scans]);

  const dayOptions = useMemo(() => {
    const titles = new Map<string, string>();
    for (const d of eventDays) titles.set(d.day_date.slice(0, 10), d.title?.trim() || `اليوم ${d.day_number}`);
    for (const key of scanDays) if (!titles.has(key)) titles.set(key, "");
    if (!titles.has(todayKey)) titles.set(todayKey, "");
    return [...titles.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, title]) => {
        const date = dateFromKey(key);
        const today = key === todayKey;
        const label = title ? `${title}، ${formatDateShort(date)}${today ? " (اليوم)" : ""}` : today ? "اليوم" : formatWeekday(date);
        return { key, label };
      });
  }, [eventDays, scanDays, todayKey]);

  // اليوم إن كان فيه مسح أو كان من أيام الفعالية، وإلا آخر يوم جرى فيه مسح
  const defaultDay = useMemo(() => {
    if (scanDays.has(todayKey) || eventDays.some((d) => d.day_date.slice(0, 10) === todayKey)) return todayKey;
    return [...scanDays].sort().pop() ?? todayKey;
  }, [scanDays, eventDays, todayKey]);

  const day = pickedDay && dayOptions.some((o) => o.key === pickedDay) ? pickedDay : defaultDay;
  const live = day === todayKey;
  const dayLabel = dayOptions.find((o) => o.key === day)?.label ?? "اليوم";
  const dayEntries = useMemo(() => scans.filter((s) => s.scan_type === "entry" && localDateKey(s.scanned_at) === day), [scans, day]);

  /* ======================= الحسابات ======================= */

  const gateStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of dayEntries) if (s.checkpoint_id) counts.set(s.checkpoint_id, (counts.get(s.checkpoint_id) || 0) + 1);
    return checkpoints.map((c) => {
      const count = counts.get(c.id) || 0;
      return { ...c, count, pct: c.capacity > 0 ? Math.min(100, Math.round((count / c.capacity) * 100)) : 0 };
    });
  }, [dayEntries, checkpoints]);

  // وتيرة آخر 15 دقيقة لكل بوابة
  const recent = useMemo(() => {
    const cutoff = Date.now() - 15 * 60 * 1000;
    const counts = new Map<string, number>();
    for (const s of scans) {
      if (s.scan_type !== "entry" || !s.checkpoint_id || new Date(s.scanned_at).getTime() < cutoff) continue;
      counts.set(s.checkpoint_id, (counts.get(s.checkpoint_id) || 0) + 1);
    }
    return counts;
  }, [scans]);

  const hourMatrix = useMemo(() => {
    const grid: Record<string, number[]> = {};
    for (const c of checkpoints) grid[c.id] = Array(24).fill(0);
    for (const s of dayEntries) {
      if (s.checkpoint_id && grid[s.checkpoint_id]) grid[s.checkpoint_id][new Date(s.scanned_at).getHours()] += 1;
    }
    const max = Math.max(1, ...Object.values(grid).flat());
    return { grid, max };
  }, [dayEntries, checkpoints]);

  // توزيع الداخلين على التذاكر. من لم يصل اسم تذكرته بعد لا يُحسب «بدون تذكرة»
  const ticketBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of dayEntries) {
      const name = s.registration_id ? regs[s.registration_id]?.ticket_name : null;
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
    return [...counts.entries()].map(([name, count]) => ({ name, count, pct: Math.round((count / total) * 100) })).sort((a, b) => b.count - a.count);
  }, [dayEntries, regs]);

  // حصة كل بوابة عاملة من الفريق بنسبة ضغطها، دون افتراض عدد الموظفين
  const staffShares = useMemo(() => {
    const active = gateStats.filter((g) => g.is_active);
    if (!active.length) return [];
    const weights = active.map((g) => Math.max(g.pct, 5));
    const total = weights.reduce((a, b) => a + b, 0);
    const exact = weights.map((w) => (w / total) * 100);
    const shares = exact.map(Math.floor);
    // ما بقي من المئة يذهب لأصحاب أكبر الكسور، فيكون المجموع 100 تماماً
    const order = exact.map((v, i) => ({ i, rest: v - shares[i] })).sort((a, b) => b.rest - a.rest);
    const remaining = 100 - shares.reduce((a, b) => a + b, 0);
    for (let k = 0; k < remaining; k++) shares[order[k % order.length].i] += 1;
    return active.map((g, i) => ({ ...g, share: shares[i] }));
  }, [gateStats]);

  // على الجوال تتمرر الشبكة أفقياً وتبدأ من منتصف الليل: نقرّبها إلى أول ساعة فيها دخول
  const gridRef = useRef<HTMLDivElement>(null);
  const firstBusyHour = useMemo(() => {
    const rows = Object.values(hourMatrix.grid);
    return HOURS.find((h) => rows.some((row) => row[h] > 0)) ?? null;
  }, [hourMatrix]);

  useEffect(() => {
    if (firstBusyHour === null) return;
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-hour="${firstBusyHour}"]`);
    const gateColumn = gridRef.current?.querySelector<HTMLElement>("th");
    const scroller = cell?.closest<HTMLElement>(".overflow-auto");
    if (!cell || !gateColumn || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const hour = cell.getBoundingClientRect();
    const gates = gateColumn.getBoundingClientRect();
    // الساعة تقف بعد عمود أسماء البوابات بخانة واحدة، يميناً أو يساراً حسب اتجاه الصفحة
    const rtl = getComputedStyle(scroller).direction === "rtl";
    scroller.scrollBy({ left: rtl ? hour.right - (gates.left - hour.width) : hour.left - (gates.right + hour.width) });
  }, [firstBusyHour, day]);

  const liveFeed = scans.slice(0, 25);
  const critical = live ? gateStats.filter((g) => g.pct >= 85) : [];

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="heatmap"
      title="الخارطة الحرارية"
      description="ضغط البوابات يتحدّث مباشرة مع كل عملية مسح"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      skeleton={
        <>
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />
        </>
      }
    >
      {(event) =>
        gateStats.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={DoorOpen}
              title="لا توجد بوابات بعد"
              description="أضف بوابات الفعالية أولاً، فيظهر هنا ضغط كل بوابة مع بدء المسح"
              action={<Button asChild><Link to={`/dashboard/events/${event.id}/checkpoints`}>إضافة البوابات</Link></Button>}
            />
          </div>
        ) : (
          <>
            {dayOptions.length > 1 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Select value={day} onValueChange={setPickedDay}>
                  <SelectTrigger aria-label="اليوم المعروض" className="w-full gap-2 font-medium sm:w-auto sm:min-w-[220px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {dayOptions.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {!live && <p className="text-xs leading-[18px] text-muted-foreground">الأرقام لليوم المختار، وآخر عمليات المسح في الأسفل تبقى مباشرة.</p>}
              </div>
            )}

            {critical.length > 0 && (
              <div className="flex items-start gap-3 rounded-2xl bg-[#FBECEA] p-4" role="alert">
                <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-[#B42F24]" />
                <div className="min-w-0 flex-1 text-sm leading-6">
                  <p className="font-bold">بوابات قاربت سعتها</p>
                  <p className="text-muted-foreground">
                    {critical.map((g) => `${g.name_ar} (${formatPercent(g.pct)})`).join("، ")}. انقل إليها موظفين من البوابات الأهدأ.
                  </p>
                </div>
              </div>
            )}

            {/* ضغط كل بوابة */}
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))] sm:gap-6">
              {gateStats.map((g) => {
                const pressure = pressureBucket(g.pct);
                return (
                  <div key={g.id} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card px-6 py-5 shadow-soft">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                        <i className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: `#${g.color}` }} />
                        <span className="truncate">{g.name_ar}</span>
                      </span>
                      {g.capacity > 0 && <StatusBadge tone={pressure.tone}>{pressure.label}</StatusBadge>}
                    </div>
                    <div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[32px] font-bold leading-10">{formatNumber(g.count)}</span>
                        <span className="text-xs text-muted-foreground">{g.capacity > 0 ? `من ${formatNumber(g.capacity)}` : "دخول، بلا سعة محددة"}</span>
                        {g.capacity > 0 && <b className="ms-auto text-sm font-bold">{formatPercent(g.pct)}</b>}
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EFEDF2]">
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${g.pct}%`, background: pressure.bar }} />
                      </div>
                    </div>
                    {live && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <TrendingUp className="h-3.5 w-3.5" />
                        <span>آخر 15 دقيقة: <b className="font-semibold text-foreground">{formatNumber(recent.get(g.id) || 0)}</b> دخول</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* الدخول بالساعة لكل بوابة */}
            <Panel
              flush
              title="الدخول بالساعة لكل بوابة"
              description={dayLabel}
              actions={
                <div className="flex flex-none items-center gap-1 pt-1 text-xs text-muted-foreground">
                  <span className="me-1">هادئ</span>
                  {HEAT_STEPS.map((c) => <i key={c} className="h-3 w-3 rounded-[3px]" style={{ background: c }} />)}
                  <span className="ms-1">ذروة</span>
                </div>
              }
            >
              {/* عرض ثابت على الشاشات الضيقة حتى تتساوى الأعمدة، ويتم التمرير داخل البطاقة */}
              <div ref={gridRef} className="px-6 pb-6">
                <Table className="w-[44rem] table-fixed text-xs md:w-full">
                  <thead>
                    <tr>
                      <th className="sticky start-0 z-10 w-28 bg-card pb-1.5 pe-3 text-start font-medium text-muted-foreground xl:w-40">البوابة</th>
                      {HOURS.map((h) => <th key={h} data-hour={h} className="px-0.5 pb-1.5 text-center font-medium text-muted-foreground">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {checkpoints.map((c) => (
                      <tr key={c.id}>
                        <td className="sticky start-0 z-10 bg-card py-0.5 pe-3 text-sm font-medium">
                          <span className="flex min-w-0 items-center gap-2">
                            <i className="h-2 w-2 flex-none rounded-full" style={{ background: `#${c.color}` }} />
                            <span className="truncate" title={c.name_ar}>{c.name_ar}</span>
                          </span>
                        </td>
                        {HOURS.map((h) => {
                          const value = hourMatrix.grid[c.id]?.[h] || 0;
                          return (
                            <td key={h} className="p-0.5">
                              <div
                                className="flex h-8 items-center justify-center rounded-md bg-muted/50 text-xs font-semibold"
                                style={heatStyle((value / hourMatrix.max) * 100)}
                                title={`${c.name_ar}، الساعة ${h}:00، ${formatNumber(value)} دخول`}
                              >
                                {value > 0 ? formatNumber(value) : ""}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Panel>

            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="الداخلون حسب التذكرة" description={dayLabel}>
                {ticketBreakdown.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">لا يوجد دخول مسجَّل في هذا اليوم</p>
                ) : (
                  <div className="space-y-4">
                    {ticketBreakdown.map((t) => (
                      <div key={t.name}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-semibold"><bdi>{t.name}</bdi></span>
                          <span className="whitespace-nowrap text-xs text-muted-foreground">{formatNumber(t.count)}، {formatPercent(t.pct)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#EFEDF2]">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${t.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="توزيع الموظفين المقترح" description={`حصة كل بوابة من فريقك حسب ضغطها ${live ? "الآن" : "في هذا اليوم"}`}>
                {staffShares.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">لا توجد بوابات مفعّلة</p>
                ) : (
                  <div className="divide-y divide-border">
                    {staffShares.map((g) => (
                      <div key={g.id} className="flex items-center gap-2.5 py-3 first:pt-0 last:pb-0">
                        <i className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: `#${g.color}` }} />
                        <span className="min-w-0 truncate text-sm font-semibold">{g.name_ar}</span>
                        {g.capacity > 0 && <span className="flex-none text-xs text-muted-foreground">ضغط {formatPercent(g.pct)}</span>}
                        <span className="ms-auto flex-none whitespace-nowrap text-sm font-semibold">{formatPercent(g.share)} من الفريق</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>

            {/* آخر عمليات المسح، مباشرة */}
            <Panel flush title="آخر عمليات المسح" description={liveFeed.length > 0 ? feedLabel(liveFeed.length) : undefined} actions={<StatusBadge tone="success">مباشر</StatusBadge>}>
              {liveFeed.length === 0 ? (
                <EmptyState
                  icon={ScanLine}
                  title="لا توجد عمليات مسح بعد"
                  description="تظهر هنا كل مسحة فور تسجيلها من شاشة تسجيل الحضور"
                  action={<Button asChild><Link to={`/dashboard/check-in?event=${event.id}`}><ScanLine className="h-4 w-4" /> فتح تسجيل الحضور</Link></Button>}
                />
              ) : (
                <div className="max-h-80 overflow-auto [&>div]:overflow-visible">
                  <Table>
                    <TableHeader className="sticky top-0 z-10">
                      <TableRow>
                        <TableHead className="ps-6">الوقت</TableHead>
                        <TableHead>الحاضر</TableHead>
                        <TableHead className="hidden sm:table-cell">التذكرة</TableHead>
                        <TableHead className="pe-6">البوابة</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {liveFeed.map((s) => {
                        const gate = checkpoints.find((c) => c.id === s.checkpoint_id);
                        const reg = s.registration_id ? regs[s.registration_id] : undefined;
                        // undefined: الاسم في الطريق. null: التسجيل غير متاح
                        const attendee = !s.registration_id ? "بلا تسجيل" : reg === undefined ? "…" : reg.attendee_name ?? "غير معروف";
                        const ticket = !s.registration_id ? "" : reg === undefined ? "…" : reg.ticket_name ?? "غير معروفة";
                        return (
                          <TableRow key={s.id}>
                            <TableCell className="whitespace-nowrap ps-6 align-top text-xs text-muted-foreground sm:align-middle">{formatTimeWithSeconds(s.scanned_at)}</TableCell>
                            <TableCell>
                              <p className="font-semibold leading-[22px]">{attendee}</p>
                              {/* الجوال: التذكرة تنزل تحت الاسم */}
                              {ticket && <p className="text-xs leading-[18px] text-muted-foreground sm:hidden"><bdi>{ticket}</bdi></p>}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell"><bdi>{ticket}</bdi></TableCell>
                            <TableCell className="pe-6">
                              {gate ? (
                                <span className="inline-flex items-center gap-2">
                                  <i className="h-2 w-2 flex-none rounded-full" style={{ background: `#${gate.color}` }} />
                                  {gate.name_ar}
                                </span>
                              ) : <span className="text-xs text-muted-foreground">بلا بوابة</span>}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          </>
        )
      }
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventHeatmapPage = () => {
  const { eventId } = useParams();
  return <EventHeatmap key={eventId} />;
};

export default EventHeatmapPage;
