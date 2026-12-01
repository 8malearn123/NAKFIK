import { useCallback, useEffect, useState } from "react";
import { Briefcase, Calendar, CalendarCheck, ClipboardCheck, CreditCard, LifeBuoy, Plus, UserCheck, Users, Wallet, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { countLabel, guestsLabel, loadErrorText, sinceLabel, type CountForms } from "@/components/admin/labels";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import TrendChart, { CHART_COLORS, ChartLegend } from "@/components/app/TrendChart";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatDate, formatDateShort, formatMoney, formatMonth, formatNumber, percent } from "@/lib/format";

interface Decision {
  key: string;
  icon: LucideIcon;
  tone: string;
  title: string;
  subtitle: string;
  action: string;
  to: string;
}

interface Upcoming {
  id: string;
  title: string;
  organizer: string;
  date: string;
  guests: number;
  replied: number;
}

interface HomeData {
  kpi: { soon: number; soonPrev: number; rate: number; guests: number; organizers: number; newOrganizers: number; revenue: number; revenuePrev: number };
  decisions: Decision[];
  // أحد مصادر القائمة لم يُحمَّل، فلا نعرض «لا شيء يحتاج قرارك» على أنه مؤكد
  queueIncomplete: boolean;
  upcoming: Upcoming[];
  trend: { month: string; sent: number; replied: number }[];
}

const DAY = 86400000;
const SERIES = [
  { key: "sent", label: "المدعوون", color: CHART_COLORS.primary },
  { key: "replied", label: "الردود", color: CHART_COLORS.gold },
];

// ألوان أيقونات «تحتاج قرارك»: مراجعة، مال، طلب بلا رد
const TONE_REVIEW = "bg-[#FDF3E3] text-[#9A5F12]";
const TONE_MONEY = "bg-secondary text-primary";
const TONE_REQUEST = "bg-[#FBECEA] text-[#B42F24]";

const PENDING_EVENTS: CountForms = { one: "فعالية واحدة قيد المراجعة", two: "فعاليتان قيد المراجعة", few: "فعاليات قيد المراجعة", many: "فعالية قيد المراجعة" };
const PENDING_PAYOUTS: CountForms = { one: "تسوية واحدة بانتظار الدفع", two: "تسويتان بانتظار الدفع", few: "تسويات بانتظار الدفع", many: "تسوية بانتظار الدفع" };
const PENDING_PROVIDERS: CountForms = { one: "مزود خدمة واحد قيد المراجعة", two: "مزودا خدمة قيد المراجعة", few: "مزودي خدمة قيد المراجعة", many: "مزود خدمة قيد المراجعة" };
const NEW_REQUESTS: CountForms = { one: "طلب خدمة واحد بلا رد", two: "طلبا خدمة بلا رد", few: "طلبات خدمة بلا رد", many: "طلب خدمة بلا رد" };
const NEW_BOOKINGS: CountForms = { one: "حجز خدمة واحد بلا رد", two: "حجزا خدمة بلا رد", few: "حجوزات خدمة بلا رد", many: "حجز خدمة بلا رد" };
// بعد «من»: من 5 مدعوين، من 240 مدعواً
const GUESTS_AFTER_FROM: CountForms = { one: "مدعو واحد", two: "مدعوَّين", few: "مدعوين", many: "مدعواً", hundred: "مدعو" };

const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;

// تمييز العدد بصيغته الصحيحة: اشتراكان ينتهيان، 3 اشتراكات تنتهي، 12 اشتراكاً ينتهي
const expiringLabel = (n: number) => {
  if (n === 1) return "اشتراك واحد ينتهي";
  if (n === 2) return "اشتراكان ينتهيان";
  const tail = n % 100;
  if (tail >= 3 && tail <= 10) return `${formatNumber(n)} اشتراكات تنتهي`;
  return `${formatNumber(n)} ${tail >= 11 ? "اشتراكاً" : "اشتراك"} ينتهي`;
};

// سطر الانتظار تحت العنوان: «الاسم»، منذ 3 أيام. ومع أكثر من عنصر يُذكر أنه الأقدم
const oldestLine = (count: number, name: string | null | undefined, createdAt: string | null | undefined) => {
  const line = [name ? `«${name}»` : null, sinceLabel(createdAt)].filter(Boolean).join("، ");
  return count > 1 ? `الأقدم ${line}` : line;
};

const AdminHome = () => {
  const [data, setData] = useState<HomeData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    setData(null);
    const now = Date.now();
    const [invRes, guestRes, orgRes, regRes, pendingRes, payoutRes, providerRes, requestRes, bookingRes, subRes] = await Promise.all([
      supabase.from("private_invitations").select("id, title, event_date, organization_id, status"),
      supabase.from("private_invitation_guests").select("invitation_id, rsvp_status, created_at, confirmed_at"),
      supabase.from("organizations").select("id, name, created_at"),
      supabase.from("registrations").select("amount_paid, registered_at"),
      supabase.from("events").select("id, title_ar, created_at").eq("status", "pending_review").order("created_at"),
      supabase.from("payouts").select("id, amount, created_at").eq("status", "pending").order("created_at"),
      supabase.from("service_providers").select("id, business_name, created_at").eq("status", "pending").order("created_at"),
      supabase.from("service_requests").select("id, title, created_at").eq("status", "new").order("created_at"),
      supabase.from("service_bookings").select("id, customer_name, created_at").eq("status", "new").order("created_at"),
      supabase.from("account_subscriptions").select("id, expires_at, current_period_end").eq("status", "active"),
    ]);

    // الأرقام الرئيسية لا تُعرض ناقصة: فشل أحد مصادرها يعرض حالة الخطأ
    const coreError = invRes.error || guestRes.error || orgRes.error || regRes.error;
    if (coreError) {
      setLoadError(loadErrorText(coreError));
      return;
    }

    const invs = invRes.data ?? [];
    const gs = guestRes.data ?? [];
    const orgs = orgRes.data ?? [];
    const regs = regRes.data ?? [];
    const orgName = new Map(orgs.map((o) => [o.id, o.name]));
    const when = (i: { event_date: string }) => new Date(i.event_date).getTime();
    const isReply = (g: { rsvp_status: string }) => g.rsvp_status === "confirmed" || g.rsvp_status === "declined";

    // «القادمة» هي المناسبات النشطة فقط، فالمسودات والملغاة لا تُحتسب
    const active = invs.filter((i) => i.status === "active");
    const thisMonth = monthKey(new Date());
    const lastMonth = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1));
    const revenueIn = (key: string) =>
      regs.filter((r) => r.registered_at && monthKey(new Date(r.registered_at)) === key).reduce((s, r) => s + Number(r.amount_paid || 0), 0);

    const kpi = {
      soon: active.filter((i) => when(i) >= now && when(i) <= now + 7 * DAY).length,
      soonPrev: active.filter((i) => when(i) < now && when(i) >= now - 7 * DAY).length,
      rate: percent(gs.filter(isReply).length, gs.length),
      guests: gs.length,
      organizers: orgs.length,
      newOrganizers: orgs.filter((o) => o.created_at && monthKey(new Date(o.created_at)) === thisMonth).length,
      revenue: revenueIn(thisMonth),
      revenuePrev: revenueIn(lastMonth),
    };

    // قائمة «تحتاج قرارك»: سطر لكل نوع بعدده وأقدم عنصر فيه، فلا يُخفى شيء خلف حد أقصى
    const queueError = [pendingRes, payoutRes, providerRes, requestRes, bookingRes, subRes].find((r) => r.error)?.error;
    if (queueError) describeError(queueError);
    const decisions: Decision[] = [];

    const pending = pendingRes.data ?? [];
    if (pending.length) {
      decisions.push({
        key: "events", icon: ClipboardCheck, tone: TONE_REVIEW, action: "راجع", to: "/admin/pending",
        title: countLabel(pending.length, PENDING_EVENTS),
        subtitle: oldestLine(pending.length, pending[0].title_ar, pending[0].created_at),
      });
    }
    const payouts = payoutRes.data ?? [];
    if (payouts.length) {
      const total = payouts.reduce((s, p) => s + Number(p.amount || 0), 0);
      decisions.push({
        key: "payouts", icon: Wallet, tone: TONE_MONEY, action: "افتح", to: "/admin/finance?tab=payouts",
        title: countLabel(payouts.length, PENDING_PAYOUTS),
        subtitle: `بإجمالي ${formatMoney(total)}، ${payouts.length > 1 ? "أقدمها " : ""}${sinceLabel(payouts[0].created_at)}`,
      });
    }
    const providers = providerRes.data ?? [];
    if (providers.length) {
      decisions.push({
        key: "providers", icon: Briefcase, tone: TONE_REVIEW, action: "راجع", to: "/admin/service-providers?status=pending",
        title: countLabel(providers.length, PENDING_PROVIDERS),
        subtitle: oldestLine(providers.length, providers[0].business_name, providers[0].created_at),
      });
    }
    const requests = requestRes.data ?? [];
    if (requests.length) {
      decisions.push({
        key: "requests", icon: LifeBuoy, tone: TONE_REQUEST, action: "رد", to: "/admin/service-requests?status=new",
        title: countLabel(requests.length, NEW_REQUESTS),
        subtitle: oldestLine(requests.length, requests[0].title, requests[0].created_at),
      });
    }
    const bookings = bookingRes.data ?? [];
    if (bookings.length) {
      decisions.push({
        key: "bookings", icon: CalendarCheck, tone: TONE_REQUEST, action: "رد", to: "/admin/featured-services?tab=bookings",
        title: countLabel(bookings.length, NEW_BOOKINGS),
        subtitle: oldestLine(bookings.length, bookings[0].customer_name, bookings[0].created_at),
      });
    }
    // بتعريف صفحة الاشتراكات نفسه: نشط لم ينقضِ بعد وينتهي خلال 7 أيام، حتى يطابق العددُ القائمةَ التي يفتحها
    const expiring = (subRes.data ?? []).filter((s) => {
      const end = s.expires_at || s.current_period_end;
      const at = end ? new Date(end).getTime() : 0;
      return at > now && at <= now + 7 * DAY;
    });
    if (expiring.length) {
      decisions.push({
        // الفلتر يحصر القائمة فيما ينتهي قريباً، وإن لم تتعرف عليه الصفحة عرضت كل المشتركين
        key: "subscriptions", icon: CreditCard, tone: TONE_MONEY, action: "افتح", to: "/admin/subscriptions?tab=subscribers&filter=expiring",
        title: `${expiringLabel(expiring.length)} خلال 7 أيام`,
        subtitle: "راجع الاشتراكات قبل انتهائها",
      });
    }

    const upcoming = active
      .filter((i) => when(i) >= now)
      .sort((a, b) => when(a) - when(b))
      .slice(0, 5)
      .map((i) => {
        const own = gs.filter((g) => g.invitation_id === i.id);
        return {
          id: i.id,
          title: i.title,
          organizer: orgName.get(i.organization_id) || "—",
          date: i.event_date,
          guests: own.length,
          replied: own.filter(isReply).length,
        };
      });

    // نوافذ كاملة من 30 يوماً تنتهي اليوم، فالشهر الجاري لا يرسم هبوطاً وهمياً في بدايته
    const WINDOW = 30 * DAY;
    const trend = Array.from({ length: 6 }, (_, idx) => {
      const end = now - (5 - idx) * WINDOW;
      const inWindow = (value?: string | null) => {
        const at = value ? new Date(value).getTime() : 0;
        return at > end - WINDOW && at <= end;
      };
      return {
        month: formatDateShort(end),
        sent: gs.filter((g) => inWindow(g.created_at)).length,
        replied: gs.filter((g) => inWindow(g.confirmed_at)).length,
      };
    });

    setData({ kpi, decisions, queueIncomplete: !!queueError, upcoming, trend });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const kpi = data?.kpi;
  const revenueDelta = kpi?.revenuePrev ? percent(kpi.revenue - kpi.revenuePrev, kpi.revenuePrev) : null;
  const soonDelta = kpi ? kpi.soon - kpi.soonPrev : 0;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="لوحة التحكم"
          description={`ملخص المنصة، ${formatDate(new Date())}`}
          actions={
            <Button asChild>
              <Link to="/admin/users/invite"><Plus className="h-4 w-4" />دعوة حساب</Link>
            </Button>
          }
        />

        {loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : (
          <>
            {/* البطاقات تفتح قوائمها. أثناء التحميل تظهر هياكل بالارتفاع نفسه بدل أصفار مؤقتة */}
            <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
              {!kpi ? (
                [1, 2, 3, 4].map((i) => <div key={i} className="h-[126px] animate-pulse rounded-2xl bg-card shadow-soft sm:h-[162px]" />)
              ) : (
                <>
                  <StatCard
                    label="مناسبات خلال 7 أيام"
                    value={formatNumber(kpi.soon)}
                    icon={Calendar}
                    delta={`${soonDelta >= 0 ? "+" : ""}${soonDelta}`}
                    deltaDown={soonDelta < 0}
                    note="مقارنة بالأسبوع الماضي"
                    to="/admin/private-invitations?status=active"
                  />
                  <StatCard
                    label="نسبة الرد على الدعوات"
                    value={`${kpi.rate}%`}
                    icon={UserCheck}
                    note={kpi.guests ? `من ${countLabel(kpi.guests, GUESTS_AFTER_FROM)}` : "لا مدعوين بعد"}
                    to="/admin/analytics#invitations"
                  />
                  <StatCard
                    label="المنظمون"
                    value={formatNumber(kpi.organizers)}
                    icon={Users}
                    delta={`+${kpi.newOrganizers}`}
                    note="جدد هذا الشهر"
                    to="/admin/organizers"
                  />
                  <StatCard
                    label={`إيراد ${formatMonth(new Date())}`}
                    value={formatNumber(kpi.revenue)}
                    unit="ر.س"
                    icon={Wallet}
                    delta={revenueDelta === null ? undefined : `${revenueDelta >= 0 ? "+" : ""}${revenueDelta}%`}
                    deltaDown={(revenueDelta ?? 0) < 0}
                    note="مقارنة بالشهر الماضي"
                    to="/admin/finance"
                  />
                </>
              )}
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <Panel className="xl:col-span-2" title="المدعوون والردود" description="آخر 6 أشهر" actions={<ChartLegend series={SERIES} />}>
                {data ? (
                  <TrendChart data={data.trend} xKey="month" series={SERIES} height={300} />
                ) : (
                  <div className="h-[300px] animate-pulse rounded-xl bg-muted/60" />
                )}
              </Panel>

              <Panel title="تحتاج قرارك" bodyClassName="flex flex-col">
                {!data ? (
                  <OpsRowsSkeleton bare rows={3} />
                ) : data.decisions.length === 0 ? (
                  data.queueIncomplete ? (
                    <div className="my-auto flex flex-col items-center gap-3 py-8 text-center">
                      <p className="text-sm text-muted-foreground">تعذّر تحميل ما يحتاج قرارك.</p>
                      <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={load}>إعادة المحاولة</Button>
                    </div>
                  ) : (
                    <p className="my-auto py-10 text-center text-sm text-muted-foreground">لا شيء يحتاج قرارك اليوم</p>
                  )
                ) : (
                  <>
                    <div className="flex flex-1 flex-col divide-y divide-border">
                      {data.decisions.map((d) => (
                        <div key={d.key} className="flex flex-1 items-center gap-3 py-3 first:pt-0 last:pb-0">
                          <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] ${d.tone}`}><d.icon className="h-[17px] w-[17px]" /></span>
                          <div className="min-w-0 flex-1">
                            {/* سطران عند الضيق بدل القص، حتى لا يختفي العدد أو مدة الانتظار على الهاتف */}
                            <p className="line-clamp-2 text-sm font-semibold leading-[22px]">{d.title}</p>
                            <p className="line-clamp-2 text-xs leading-[18px] text-muted-foreground">{d.subtitle}</p>
                          </div>
                          <Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to={d.to}>{d.action}</Link></Button>
                        </div>
                      ))}
                    </div>
                    {data.queueIncomplete && (
                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
                        <p className="text-xs leading-[18px] text-muted-foreground">تعذّر تحميل بعض البنود، فقد تكون القائمة ناقصة.</p>
                        <Button variant="ghost" size="sm" className="h-10 flex-none text-primary sm:h-9" onClick={load}>إعادة المحاولة</Button>
                      </div>
                    )}
                  </>
                )}
              </Panel>
            </div>

            <Panel
              title="المناسبات القادمة"
              flush
              actions={
                <Link to="/admin/private-invitations?status=active" className="-my-2.5 inline-flex min-h-10 items-center text-[13px] font-semibold leading-5 text-primary hover:underline">
                  عرض الكل
                </Link>
              }
            >
              {!data ? (
                <OpsRowsSkeleton bare rows={3} className="px-6 pb-6" />
              ) : data.upcoming.length === 0 ? (
                <EmptyState icon={Calendar} title="لا توجد مناسبات قادمة" description="تظهر هنا أقرب المناسبات النشطة للمنظمين." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">المناسبة</TableHead>
                      <TableHead className="hidden sm:table-cell">الموعد</TableHead>
                      <TableHead className="hidden sm:table-cell">المدعوون</TableHead>
                      <TableHead className="w-28 pe-6 sm:w-56">نسبة الرد</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.upcoming.map((u) => {
                      const rate = percent(u.replied, u.guests);
                      return (
                        <TableRow key={u.id}>
                          <TableCell className="ps-6">
                            <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{u.title}</p>
                            <p className="text-xs leading-[18px] text-muted-foreground sm:whitespace-nowrap">{u.organizer}</p>
                            {/* على الهاتف يُطوى الموعد وعدد المدعوين تحت الاسم */}
                            <p className="mt-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                              {formatDateShort(u.date)}، {guestsLabel(u.guests)}
                            </p>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDateShort(u.date)}</TableCell>
                          <TableCell className="hidden sm:table-cell">{formatNumber(u.guests)}</TableCell>
                          <TableCell className="pe-6">
                            {u.guests === 0 ? (
                              <span className="text-xs text-muted-foreground">لا مدعوين بعد</span>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                <b className={`text-sm font-bold ${rate < 50 ? "text-[#B42F24]" : ""}`}>{rate}%</b>
                                <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]">
                                  <div className={`h-full rounded-full ${rate < 50 ? "bg-[#C0392B]" : "bg-primary"}`} style={{ width: `${rate}%` }} />
                                </div>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Panel>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminHome;
