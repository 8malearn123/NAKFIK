import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import { opsLoadError } from "@/components/admin/OpsPageHelpers";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { CHART_COLORS } from "@/components/app/TrendChart";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber, formatPercent, formatTime, formatTimeWithSeconds } from "@/lib/format";
import { Activity, AlertTriangle, Calendar, ChevronLeft, DoorOpen, Gauge, Users } from "lucide-react";

interface EventRow {
  id: string;
  title_ar: string;
  organization_id: string;
  org_name?: string;
  totalCapacity: number;
  totalScans: number;
  pct: number;
  gates: number;
  criticalGates: number;
}
interface OrgRow {
  organization_id: string;
  org_name: string;
  events: number;
  totalScans: number;
  totalCapacity: number;
  pct: number;
}

const DESCRIPTION = "نظرة شاملة على ضغط البوابات في كل الفعاليات النشطة، تتحدث كل 30 ثانية";

// خارطة الفعالية تفتح داخل لوحة المنظم في الصفحة نفسها، وهذه الحالة تعيد زر الرجوع هناك إلى هذه الصفحة
const BACK_HERE = { from: "/admin/heatmap" };

const pressureBucket = (pct: number): { label: string; tone: StatusTone; bar: string } => {
  if (pct >= 90) return { label: "ممتلئ", tone: "danger", bar: CHART_COLORS.danger };
  if (pct >= 75) return { label: "ضغط عالٍ", tone: "warning", bar: CHART_COLORS.gold };
  if (pct >= 50) return { label: "متوسط", tone: "primary", bar: CHART_COLORS.primary };
  if (pct >= 25) return { label: "منخفض", tone: "success", bar: CHART_COLORS.primary };
  return { label: "هادئ", tone: "neutral", bar: CHART_COLORS.primary };
};

const criticalGatesLabel = (n: number) => {
  if (n === 1) return "بوابة حرجة واحدة";
  if (n === 2) return "بوابتان حرجتان";
  return `${formatNumber(n)} ${n <= 10 ? "بوابات حرجة" : "بوابة حرجة"}`;
};

const gatesLabel = (n: number) => {
  if (n === 0) return "بلا بوابات";
  if (n === 1) return "بوابة واحدة";
  if (n === 2) return "بوابتان";
  return `${formatNumber(n)} ${n <= 10 ? "بوابات" : "بوابة"}`;
};

// الدخول منسوباً إلى السعة في سطر واحد للهاتف
const entriesLine = (scans: number, capacity: number) =>
  capacity ? `دخول ${formatNumber(scans)} من ${formatNumber(capacity)}` : `دخول ${formatNumber(scans)}`;

const Occupancy = ({ pct, bar }: { pct: number; bar: string }) => (
  <div className="flex w-20 flex-col gap-1.5 sm:w-36">
    <b className="text-sm font-bold">{formatPercent(pct)}</b>
    <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
    </div>
  </div>
);

const AdminHeatmap = () => {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  // أول تحميل ناجح. بعده يبقى المعروض ظاهراً في أثناء التحديث الدوري حتى لو كانت القائمة فارغة
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // عمليات الدخول أكثر مما يُحمَّل في طلب واحد، فالأعداد المعروضة أقل من الفعلية
  const [scansTruncated, setScansTruncated] = useState(false);

  const load = useCallback(async () => {
    const fail = (error: unknown) => {
      const message = opsLoadError(error);
      // فشل التحديث الدوري لا يمسح المعروض، بل ينبّه إلى أنه لم يتحدث
      if (loadedRef.current) setRefreshFailed(true);
      else setLoadError(message);
    };
    const done = (rows: EventRow[], orgRows: OrgRow[], truncated: boolean) => {
      setEvents(rows);
      setOrgs(orgRows);
      setScansTruncated(truncated);
      loadedRef.current = true;
      setLoaded(true);
      setLoadError(null);
      setRefreshFailed(false);
      setUpdatedAt(new Date());
    };

    // الفعاليات المنشورة أو المعتمدة
    const { data: evts, error: evtsError } = await supabase.from("events").select("id, title_ar, organization_id").in("status", ["published", "approved"]).order("start_date", { ascending: false }).limit(200);
    if (evtsError) return fail(evtsError);
    const evtList = evts ?? [];
    if (evtList.length === 0) return done([], [], false);

    const eventIds = evtList.map((e) => e.id);
    const orgIds = Array.from(new Set(evtList.map((e) => e.organization_id)));

    const [cpsRes, scRes, ogsRes] = await Promise.all([
      supabase.from("checkpoints").select("id, event_id, capacity, is_active").in("event_id", eventIds),
      supabase.from("scan_events").select("id, event_id, checkpoint_id, scan_type", { count: "exact" }).in("event_id", eventIds).eq("scan_type", "entry").limit(10000),
      supabase.from("organizations").select("id, name").in("id", orgIds),
    ]);
    const secondError = cpsRes.error || scRes.error || ogsRes.error;
    if (secondError) return fail(secondError);
    const cps = cpsRes.data ?? [];
    const sc = scRes.data ?? [];

    const orgMap = new Map((ogsRes.data ?? []).map((o) => [o.id, o.name]));

    // capacity by event
    const capByEvent = new Map<string, number>();
    const gatesByEvent = new Map<string, number>();
    cps.forEach((c) => {
      if (!c.is_active) return;
      capByEvent.set(c.event_id, (capByEvent.get(c.event_id) || 0) + (c.capacity || 0));
      gatesByEvent.set(c.event_id, (gatesByEvent.get(c.event_id) || 0) + 1);
    });

    // scan counts per event + per gate (to find critical gates)
    const scanByEvent = new Map<string, number>();
    const scanByGate = new Map<string, number>();
    sc.forEach((s) => {
      scanByEvent.set(s.event_id, (scanByEvent.get(s.event_id) || 0) + 1);
      if (s.checkpoint_id) scanByGate.set(s.checkpoint_id, (scanByGate.get(s.checkpoint_id) || 0) + 1);
    });

    // per gate critical
    const criticalByEvent = new Map<string, number>();
    cps.forEach((c) => {
      if (!c.is_active || !c.capacity) return;
      const cnt = scanByGate.get(c.id) || 0;
      const pct = Math.round((cnt / c.capacity) * 100);
      if (pct >= 85) criticalByEvent.set(c.event_id, (criticalByEvent.get(c.event_id) || 0) + 1);
    });

    const rows: EventRow[] = evtList.map((e) => {
      const cap = capByEvent.get(e.id) || 0;
      const sc = scanByEvent.get(e.id) || 0;
      const pct = cap > 0 ? Math.min(100, Math.round((sc / cap) * 100)) : 0;
      return {
        id: e.id,
        title_ar: e.title_ar,
        organization_id: e.organization_id,
        org_name: orgMap.get(e.organization_id),
        totalCapacity: cap,
        totalScans: sc,
        pct,
        gates: gatesByEvent.get(e.id) || 0,
        criticalGates: criticalByEvent.get(e.id) || 0,
      };
    }).sort((a: EventRow, b: EventRow) => b.pct - a.pct);

    // organizer aggregates
    const oMap = new Map<string, OrgRow>();
    rows.forEach(r => {
      const cur = oMap.get(r.organization_id) || { organization_id: r.organization_id, org_name: r.org_name || "—", events: 0, totalScans: 0, totalCapacity: 0, pct: 0 };
      cur.events += 1;
      cur.totalScans += r.totalScans;
      cur.totalCapacity += r.totalCapacity;
      oMap.set(r.organization_id, cur);
    });
    const orgRows = Array.from(oMap.values()).map(o => ({ ...o, pct: o.totalCapacity > 0 ? Math.min(100, Math.round((o.totalScans / o.totalCapacity) * 100)) : 0 })).sort((a, b) => b.pct - a.pct);
    done(rows, orgRows, (scRes.count ?? 0) > sc.length);
  }, []);

  useEffect(() => { load(); const i = setInterval(load, 30000); return () => clearInterval(i); }, [load]);

  const platformStats = useMemo(() => {
    const totalEvents = events.length;
    const totalScans = events.reduce((a, e) => a + e.totalScans, 0);
    const totalCap = events.reduce((a, e) => a + e.totalCapacity, 0);
    const critical = events.filter(e => e.criticalGates > 0).length;
    return { totalEvents, totalScans, totalCap, critical, pct: totalCap > 0 ? Math.round((totalScans / totalCap) * 100) : 0 };
  }, [events]);

  if (!loaded) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="الخارطة الحرارية للمنصة" description={DESCRIPTION} />
          {loadError ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <ErrorState description={loadError} onRetry={() => { setLoadError(null); load(); }} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-5 max-xl:[&>:last-child]:col-span-2">
                {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-[130px] animate-pulse rounded-2xl bg-card shadow-soft" />)}
              </div>
              <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />
            </>
          )}
        </div>
      </AdminLayout>
    );
  }

  const criticalEvents = events.filter(e => e.criticalGates > 0).slice(0, 5);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="الخارطة الحرارية للمنصة"
          description={
            <>
              {DESCRIPTION}.{" "}
              {refreshFailed && updatedAt ? (
                <span className="font-semibold text-[#B42F24]">تعذّر التحديث الأخير، والمعروض من الساعة {formatTime(updatedAt)}.</span>
              ) : (
                updatedAt && <span className="whitespace-nowrap">آخر تحديث {formatTimeWithSeconds(updatedAt)}.</span>
              )}
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-5 max-xl:[&>:last-child]:col-span-2">
          <StatCard label="فعاليات نشطة" value={formatNumber(platformStats.totalEvents)} icon={Calendar} />
          <StatCard label="إجمالي الدخول" value={formatNumber(platformStats.totalScans)} icon={DoorOpen} />
          <StatCard label="السعة الكلية" value={platformStats.totalCap ? formatNumber(platformStats.totalCap) : "—"} icon={Users} />
          <StatCard label="متوسط الإشغال" value={`${platformStats.pct}%`} icon={Gauge} />
          <StatCard label="فعاليات حرجة" value={formatNumber(platformStats.critical)} icon={AlertTriangle} />
        </div>

        {scansTruncated && (
          <p className="rounded-2xl bg-[#FDF3E3] px-5 py-3 text-[13px] leading-5 text-[#9A5F12]">
            عمليات الدخول أكثر مما يُحمَّل دفعة واحدة، فأعداد الدخول ونسب الإشغال المعروضة أقل من الفعلية. افتح خارطة الفعالية لقراءة أدق.
          </p>
        )}

        {criticalEvents.length > 0 && (
          <Panel title="فعاليات حرجة">
            <div className="divide-y divide-border">
              {criticalEvents.map(e => (
                <div key={`alert-${e.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                    <AlertTriangle className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
                    <p className="truncate text-sm font-semibold leading-[22px]">{e.title_ar}</p>
                    <p className="truncate text-xs leading-[18px] text-muted-foreground">{e.org_name}</p>
                  </div>
                  <StatusBadge tone="danger">{criticalGatesLabel(e.criticalGates)}</StatusBadge>
                  <Button asChild variant="outline" size="sm" className="ms-auto h-10 sm:ms-0 sm:h-9">
                    <Link to={`/dashboard/events/${e.id}/heatmap`} state={BACK_HERE} aria-label={`فتح خارطة ${e.title_ar}`}>فتح</Link>
                  </Button>
                </div>
              ))}
            </div>
          </Panel>
        )}

        <Panel title="كل الفعاليات حسب الضغط" flush>
          {events.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="لا توجد فعاليات نشطة"
              description="تظهر هنا الفعاليات المنشورة أو المعتمدة مع ضغط بواباتها."
              action={<Button asChild size="sm" variant="outline"><Link to="/admin/events">عرض جميع الفعاليات</Link></Button>}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">الفعالية</TableHead>
                  <TableHead className="hidden sm:table-cell">البوابات</TableHead>
                  <TableHead className="hidden sm:table-cell">الدخول</TableHead>
                  <TableHead className="hidden sm:table-cell">السعة</TableHead>
                  <TableHead className="px-2 sm:px-4">الإشغال</TableHead>
                  <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                  <TableHead className="pe-4 ps-0 sm:pe-6 sm:ps-4"><span className="sr-only">عرض</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map(e => {
                  const pb = pressureBucket(e.pct);
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="ps-6">
                        <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{e.title_ar}</p>
                        <p className="text-xs leading-[18px] text-muted-foreground sm:whitespace-nowrap">{e.org_name}</p>
                        {/* على الهاتف تُطوى البوابات والدخول والحالة تحت اسم الفعالية ليبقى زر العرض ظاهراً */}
                        <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                          <p>{gatesLabel(e.gates)}، {entriesLine(e.totalScans, e.totalCapacity)}</p>
                          <div className="flex flex-wrap gap-1.5">
                            <StatusBadge tone={pb.tone}>{pb.label}</StatusBadge>
                            {e.criticalGates > 0 && <StatusBadge tone="danger">{formatNumber(e.criticalGates)} حرجة</StatusBadge>}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        <span className="flex items-center gap-2">
                          {formatNumber(e.gates)}
                          {e.criticalGates > 0 && <StatusBadge tone="danger">{formatNumber(e.criticalGates)} حرجة</StatusBadge>}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{formatNumber(e.totalScans)}</TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">{e.totalCapacity ? formatNumber(e.totalCapacity) : "—"}</TableCell>
                      <TableCell className="px-2 sm:px-4"><Occupancy pct={e.pct} bar={pb.bar} /></TableCell>
                      <TableCell className="hidden sm:table-cell"><StatusBadge tone={pb.tone}>{pb.label}</StatusBadge></TableCell>
                      <TableCell className="pe-4 ps-0 text-end sm:pe-6 sm:ps-4">
                        <Button asChild size="sm" variant="ghost" className="h-10 w-10 px-0 sm:h-9 sm:w-auto sm:px-3">
                          <Link to={`/dashboard/events/${e.id}/heatmap`} state={BACK_HERE} aria-label={`عرض خارطة ${e.title_ar}`}>
                            <span className="hidden sm:inline">عرض</span>
                            <ChevronLeft className="h-4 w-4" />
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Panel>

        {orgs.length > 0 && (
          <Panel title="مقارنة المنظِّمين" flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">المنظِّم</TableHead>
                  <TableHead>فعاليات نشطة</TableHead>
                  <TableHead className="hidden sm:table-cell">الدخول</TableHead>
                  <TableHead className="hidden sm:table-cell">السعة</TableHead>
                  <TableHead className="pe-6">متوسط الإشغال</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orgs.map(o => (
                  <TableRow key={o.organization_id}>
                    <TableCell className="ps-6">
                      <p className="font-semibold sm:whitespace-nowrap">{o.org_name}</p>
                      <p className="text-xs leading-[18px] text-muted-foreground sm:hidden">{entriesLine(o.totalScans, o.totalCapacity)}</p>
                    </TableCell>
                    <TableCell>{formatNumber(o.events)}</TableCell>
                    <TableCell className="hidden sm:table-cell">{formatNumber(o.totalScans)}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{o.totalCapacity ? formatNumber(o.totalCapacity) : "—"}</TableCell>
                    <TableCell className="pe-6"><Occupancy pct={o.pct} bar={pressureBucket(o.pct).bar} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminHeatmap;
