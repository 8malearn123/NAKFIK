import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Calendar, ChevronLeft, DollarSign, Plus, Ticket, Users, type LucideIcon } from "lucide-react";
import ActionItems from "@/components/dashboard/ActionItems";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import RecentActivity from "@/components/dashboard/RecentActivity";
import SubscriptionUsageCard from "@/components/dashboard/SubscriptionUsageCard";
import EmptyState from "@/components/app/EmptyState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import PrivateHome from "@/components/invitations/PrivateHome";
import { useInvitations } from "@/components/invitations/useInvitations";
import { Button } from "@/components/ui/button";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope } from "@/hooks/usePlanScope";
import { supabase } from "@/integrations/supabase/client";
import { daysLeftLabel, formatDate, formatNumber } from "@/lib/format";
import { getMissingOrgFields, isOrgReady } from "@/lib/orgCompleteness";

// تمييز العدد بصيغته الصحيحة: مسجّلان، 3 مسجّلين، 40 مسجّلاً
const registrantsLabel = (n: number) => {
  if (n === 1) return "مسجّل واحد";
  if (n === 2) return "مسجّلان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "مسجّلين" : tail >= 11 ? "مسجّلاً" : "مسجّل"}`;
};

const statusLabels: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "مسودة", tone: "neutral" },
  pending_review: { label: "قيد المراجعة", tone: "warning" },
  published: { label: "منشورة", tone: "success" },
  approved: { label: "معتمدة", tone: "success" },
  rejected: { label: "مرفوضة", tone: "danger" },
  completed: { label: "منتهية", tone: "neutral" },
  cancelled: { label: "ملغاة", tone: "neutral" },
};

interface EventRow {
  id: string;
  title_ar: string;
  start_date: string;
  status: string;
  current_attendees_count: number;
}

/** أرقام الفعاليات العامة وقائمتها القادمة، للحسابات التي تشملها باقتها. `aside` لوحة تُعرض بجوار القائمة (المناسبات الخاصة في الحساب الشامل) */
const PublicHome = ({ organizationId, aside }: { organizationId: string; aside?: React.ReactNode }) => {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    supabase
      .from("events")
      .select("id, title_ar, start_date, status, current_attendees_count")
      .eq("organization_id", organizationId)
      .order("start_date", { ascending: true })
      .then(({ data }) => {
        if (!alive) return;
        setEvents((data || []) as EventRow[]);
        setLoading(false);
      });
    return () => { alive = false; };
  }, [organizationId]);

  const registrations = events.reduce((sum, e) => sum + (e.current_attendees_count || 0), 0);
  // القائمة للقادم فقط؛ المنتهية تبقى في عدّاد الإجمالي
  const upcoming = events.filter((e) => new Date(e.start_date).getTime() >= Date.now()).slice(0, 5);
  const cards: { icon: LucideIcon; label: string; value: string; unit?: string; to?: string }[] = [
    { icon: Calendar, label: "إجمالي الفعاليات", value: formatNumber(events.length), to: "/dashboard/events" },
    { icon: Users, label: "إجمالي المسجلين", value: formatNumber(registrations), to: "/dashboard/reports" },
    { icon: Ticket, label: "التذاكر المباعة", value: formatNumber(registrations), to: "/dashboard/reports" },
    { icon: DollarSign, label: "الإيرادات", value: formatNumber(0), unit: "ر.س", to: "/dashboard/earnings" },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
        {cards.map((c) => (
          <StatCard key={c.label} label={c.label} value={loading ? "…" : c.value} unit={loading ? undefined : c.unit} icon={c.icon} to={c.to} />
        ))}
      </div>

      <SubscriptionUsageCard />
      <ActionItems />

      <div className={aside ? "grid items-start gap-6 xl:grid-cols-2" : undefined}>
      <Panel title="الفعاليات القادمة" actions={<Link to="/dashboard/events" className="text-[13px] font-semibold leading-5 text-primary hover:underline">عرض الكل</Link>}>
        {loading ? (
          <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />)}</div>
        ) : upcoming.length > 0 ? (
          <ul className="divide-y divide-border">
            {upcoming.map((event) => {
              const status = statusLabels[event.status] || statusLabels.draft;
              return (
                <li key={event.id} className="py-1 first:pt-0 last:pb-0">
                <Link to={`/dashboard/events/${event.id}/edit`} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] bg-secondary text-primary"><Calendar className="h-[18px] w-[18px]" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold leading-[22px]">{event.title_ar}</p>
                    <p className="truncate text-xs leading-[18px] text-muted-foreground">
                      {formatDate(event.start_date)}، {daysLeftLabel(event.start_date)}، {registrantsLabel(event.current_attendees_count)}
                    </p>
                  </div>
                  <StatusBadge tone={status.tone} className="max-sm:hidden">{status.label}</StatusBadge>
                  <ChevronLeft className="h-4 w-4 flex-none text-muted-foreground transition-transform group-hover:-translate-x-0.5" />
                </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Calendar} title="لا توجد فعاليات قادمة" action={<Button asChild size="sm"><Link to="/dashboard/events/create">إنشاء فعالية</Link></Button>} />
        )}
      </Panel>
      {aside}
      </div>

      <RecentActivity />
    </>
  );
};

const DashboardHome = () => {
  const { effectiveProfile: profile, effectiveOrganization: organization, loading: orgLoading } = useEffectiveUser();
  const { canPublic, canPrivate } = usePlanScope();
  const orgReady = isOrgReady(organization as any);
  const occasions = useInvitations(canPrivate ? organization?.id : null);
  // حساب جديد بلا مناسبات: زر الإنشاء في لوحة الترحيب يكفي، فلا يتكرر في الترويس
  const firstRun = !canPublic && occasions.state === "ready" && occasions.items.length === 0;
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title={firstName ? `مرحباً، ${firstName}` : "مرحباً بك"}
          description={canPublic ? "نظرة عامة على فعالياتك ومناسباتك" : "كل ما يخص مناسباتك في مكان واحد"}
          actions={
            canPublic ? (
              <>
                {canPrivate && <Button asChild variant="outline"><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة خاصة</Link></Button>}
                <Button asChild>
                  <Link to={orgReady ? "/dashboard/events/create" : "/dashboard/settings"}>
                    <Calendar className="h-4 w-4" /> {orgReady ? "إنشاء فعالية" : "أكمل ملف المؤسسة"}
                  </Link>
                </Button>
              </>
            ) : firstRun ? undefined : (
              <Button asChild><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة جديدة</Link></Button>
            )
          }
        />

        {/* بيانات المؤسسة (سجل تجاري، حساب بنكي) شرط للفعاليات العامة فقط؛ صاحب المناسبة الخاصة لا يُطالب بها */}
        {canPublic && organization && !orgReady && (
          <div className="flex flex-wrap items-start gap-3 rounded-2xl bg-[#FBECEA] p-4">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-none text-[#B42F24]" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="mb-0.5 font-bold">ملف مؤسستك غير مكتمل</p>
              <p className="text-muted-foreground">
                {organization.is_active === false
                  ? "حسابك قيد المراجعة من فريق نكفيك. أكمل بياناتك ليُفعَّل وتتمكن من إنشاء الفعاليات."
                  : `بقي ${formatNumber(getMissingOrgFields(organization as any).length)} من بيانات المؤسسة قبل إنشاء فعالية عامة.`}
              </p>
            </div>
            <Button asChild variant="outline" size="sm"><Link to="/dashboard/settings">أكمل البيانات</Link></Button>
          </div>
        )}

        {organization ? (
          <>
            {canPublic ? (
              <PublicHome organizationId={organization.id} aside={canPrivate ? <PrivateHome data={occasions} compact /> : undefined} />
            ) : (
              canPrivate && <PrivateHome data={occasions} />
            )}
          </>
        ) : orgLoading ? (
          <div className="h-56 animate-pulse rounded-2xl bg-card shadow-soft" />
        ) : (
          <div className="rounded-2xl bg-[#FDF3E3] p-6 text-center">
            <p className="font-semibold text-[#9A5F12]">لم نجد حساباً منظِّماً مرتبطاً بك</p>
            <p className="mt-1 text-sm text-muted-foreground">تواصل مع الدعم لإكمال إعداد حسابك.</p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default DashboardHome;
