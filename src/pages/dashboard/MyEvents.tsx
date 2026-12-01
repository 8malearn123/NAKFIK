import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import RejectionNotice from "@/components/events-admin/RejectionNotice";
import { canCancelEvent, canDeleteEvent, canRescheduleEvent, type EventStatus } from "@/components/events-admin/eventSaveRules";
import { useOrganizerOrg } from "@/components/events-admin/useOrganizerOrg";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity, AlertTriangle, Building2, Calendar, CalendarClock, CalendarDays, ClipboardList, Copy, DoorOpen, Eye, IdCard, Link2, Lock, MapPin,
  MoreHorizontal, Pencil, Plus, Search, Send, Trash2, Users, XCircle,
  type LucideIcon,
} from "lucide-react";
import { computeEventReadiness, type EventReadiness } from "@/lib/eventHealth";
import { formatNumber, formatPercent, formatTime, formatWeekday, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import EventScheduleDialog from "@/components/dashboard/EventScheduleDialog";

type StatusFilter = EventStatus | "all";

const statusConfig: Record<EventStatus, { label: string; tone: StatusTone }> = {
  draft: { label: "مسودة", tone: "neutral" },
  pending_review: { label: "قيد المراجعة", tone: "warning" },
  approved: { label: "معتمدة", tone: "success" },
  published: { label: "منشورة", tone: "success" },
  rejected: { label: "مرفوضة", tone: "danger" },
  completed: { label: "منتهية", tone: "neutral" },
  cancelled: { label: "ملغاة", tone: "danger" },
};

// «معتمدة» حالة نادرة بين الاعتماد والنشر، فيظهر تبويبها حين توجد فعالية بها فقط
const statusFilters: { key: StatusFilter; label: string; whenPresent?: boolean }[] = [
  { key: "all", label: "الكل" },
  { key: "draft", label: "مسودة" },
  { key: "pending_review", label: "قيد المراجعة" },
  { key: "approved", label: "معتمدة", whenPresent: true },
  { key: "published", label: "منشورة" },
  { key: "rejected", label: "مرفوضة" },
  { key: "completed", label: "منتهية" },
  { key: "cancelled", label: "ملغاة" },
];

// أعمدة البطاقة. تُستخدم للقائمة وللصف الجديد بعد النسخ حتى تتطابق بياناتهما
const LIST_SELECT =
  "id, title_ar, start_date, venue_name, status, type, current_attendees_count, max_attendees, cover_image_url, is_online, description_ar, rejection_reason, tickets(quantity_sold), event_guests(count)";

interface EventRow {
  id: string;
  title_ar: string;
  start_date: string;
  venue_name: string | null;
  status: EventStatus;
  type: string;
  current_attendees_count: number | null;
  max_attendees: number | null;
  cover_image_url: string | null;
  is_online: boolean;
  description_ar: string | null;
  rejection_reason: string | null;
  tickets?: { quantity_sold: number | null }[];
  event_guests?: { count: number }[];
}

interface EventAction {
  key: string;
  label: string;
  icon: LucideIcon;
  title?: string;
  to?: string;
  external?: boolean;
  run?: () => void;
  disabled?: boolean;
  busy?: boolean;
}

// من يتأثر بحذف الفعالية أو تغيير موعدها: مسجلون، مشترو تذاكر، أو مدعوون
const hasPeople = (e: EventRow) =>
  (e.current_attendees_count || 0) > 0 ||
  (e.tickets || []).some((t) => (t.quantity_sold || 0) > 0) ||
  (e.event_guests?.[0]?.count || 0) > 0;

const MyEvents = () => {
  const { organization, resolving } = useOrganizerOrg();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // الحالة المختارة تُقرأ من الرابط، فيعمل رابط «مراجعة الفعاليات» في القائمة الجانبية ونحن في الصفحة نفسها
  const statusParam = searchParams.get("status");
  const filter: StatusFilter = statusParam && statusParam in statusConfig ? (statusParam as EventStatus) : "all";
  const setFilter = (next: StatusFilter) => {
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("status");
    else params.set("status", next);
    setSearchParams(params, { replace: true });
  };

  const organizationId = organization?.id;
  const ownerId = organization?.owner_id;

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    setLoading(true);
    setLoadError(false);
    supabase
      .from("events")
      .select(LIST_SELECT)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          describeError(error);
          setLoadError(true);
        } else {
          setEvents((data || []) as unknown as EventRow[]);
        }
        setLoading(false);
      });
    return () => { alive = false; };
  }, [organizationId, reloadKey]);

  const handleDelete = async (event: EventRow) => {
    const ok = await confirmAction({
      title: `حذف «${event.title_ar}»؟`,
      description: "تُحذف الفعالية نهائياً ولا يمكن استرجاعها.",
      confirmLabel: "حذف الفعالية",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("events").delete().eq("id", event.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الفعالية. حاول مرة أخرى"));
      return;
    }
    setEvents((prev) => prev.filter((e) => e.id !== event.id));
    toast.success("حُذفت الفعالية");
  };

  // فعالية مفتوح لها حوار الإلغاء أو إعادة الجدولة
  const [sched, setSched] = useState<{ event: EventRow; mode: "cancel" | "reschedule" } | null>(null);

  const [duplicating, setDuplicating] = useState<string | null>(null);
  // حالة صلاحية النسخ حسب الباقة: allowed | notInPlan | expired
  const [dupAccess, setDupAccess] = useState<"allowed" | "notInPlan" | "expired">("allowed");
  const [dupBlockOpen, setDupBlockOpen] = useState(false);

  useEffect(() => {
    if (!ownerId) return;
    let alive = true;
    (async () => {
      // آخر اشتراك للمنظّم أياً كانت حالته، مع صلاحية النسخ في باقته
      const { data } = await supabase
        .from("account_subscriptions" as any)
        .select("status, expires_at, subscription_plans(allow_duplicate_event)")
        .eq("account_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(1);
      if (!alive) return;
      const sub: any = data?.[0];
      if (!sub) {
        setDupAccess("notInPlan"); // لا اشتراك: الميزة ضمن الباقات المدفوعة
        return;
      }
      const expired =
        sub.status !== "active" || (sub.expires_at && new Date(sub.expires_at) <= new Date());
      if (expired) setDupAccess("expired");
      else if (sub.subscription_plans?.allow_duplicate_event === false) setDupAccess("notInPlan");
      else setDupAccess("allowed");
    })();
    return () => { alive = false; };
  }, [ownerId]);

  const onDuplicateClick = (id: string) => {
    if (dupAccess !== "allowed") {
      setDupBlockOpen(true);
      return;
    }
    handleDuplicate(id);
  };

  // نسخ الفعالية كاملة (البيانات + التذاكر + الجلسات) كفعالية جديدة
  const handleDuplicate = async (id: string) => {
    setDuplicating(id);
    try {
      const [{ data: src, error: srcErr }, tix, sess] = await Promise.all([
        supabase.from("events").select("*").eq("id", id).single(),
        supabase.from("tickets").select("*").eq("event_id", id),
        supabase.from("sessions").select("*").eq("event_id", id),
      ]);
      if (srcErr || !src) throw srcErr ?? new Error("SOURCE_NOT_FOUND");

      const isPrivate = (src as any).type === "private";
      const copy: any = { ...src };
      // حقول يولّدها النظام للنسخة الجديدة
      delete copy.id;
      delete copy.created_at;
      delete copy.updated_at;
      delete copy.private_link; // فريد لكل فعالية
      // العامة تبدأ مسودة تُراجع من جديد، والخاصة لا تمر بالمراجعة
      copy.status = isPrivate ? "published" : "draft";
      copy.rejection_reason = null;
      copy.current_attendees_count = 0;
      copy.title_ar = `${(src as any).title_ar} (نسخة)`;

      const { data: created, error: insErr } = await supabase.from("events").insert(copy).select("id").single();
      if (insErr || !created) throw insErr ?? new Error("COPY_NOT_CREATED");
      const newId = (created as { id: string }).id;

      // تعذّر نسخ التذاكر أو الجلسات لا يلغي النسخة، لكن المنظم يُبلَّغ به
      let partsFailed = !!tix.error || !!sess.error;

      if (tix.data && tix.data.length) {
        const ticketCopies = (tix.data as any[]).map((tk) => {
          const c: any = { ...tk };
          delete c.id;
          delete c.created_at;
          delete c.updated_at;
          c.event_id = newId;
          c.quantity_sold = 0;
          return c;
        });
        const { error } = await supabase.from("tickets").insert(ticketCopies);
        if (error) {
          describeError(error);
          partsFailed = true;
        }
      }

      if (sess.data && sess.data.length) {
        const sessionCopies = (sess.data as any[]).map((s) => {
          const c: any = { ...s };
          delete c.id;
          delete c.created_at;
          delete c.updated_at;
          c.event_id = newId;
          return c;
        });
        const { error } = await supabase.from("sessions").insert(sessionCopies);
        if (error) {
          describeError(error);
          partsFailed = true;
        }
      }

      // الصف يُقرأ بأعمدة القائمة بعد اكتمال النسخ، فلا يظهر «الناقص» عن تذاكر ووصف نُسخا للتو
      const { data: row } = await supabase.from("events").select(LIST_SELECT).eq("id", newId).maybeSingle();
      if (row) setEvents((prev) => [row as unknown as EventRow, ...prev]);
      else setReloadKey((k) => k + 1);

      if (partsFailed) toast.warning("أُنشئت النسخة، لكن تعذّر نسخ بعض تذاكرها أو جلساتها. أكملها من صفحة النسخة");
      else toast.success(isPrivate ? "أُنشئت نسخة من الفعالية" : "أُنشئت نسخة من الفعالية كمسودة. راجعها قبل إرسالها للمراجعة");
    } catch (err) {
      // النسخ يستهلك فعالية من رصيد الباقة، فنعرض السبب الحقيقي عند الرفض
      const msg = String((err as { message?: string } | null)?.message || "");
      if (msg.includes("QUOTA_EXCEEDED")) {
        toast.error("استنفدت رصيد باقتك من الفعاليات، والنسخ يحتاج فعالية منه. اختر باقة أعلى للمتابعة");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else if (msg.includes("SUBSCRIPTION_EXPIRED")) {
        toast.error("انتهت صلاحية باقتك. جدّدها للمتابعة");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else if (msg.includes("NO_ACTIVE_SUBSCRIPTION")) {
        toast.error("لا يوجد اشتراك نشط. اشترك في باقة أولاً");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else {
        toast.error(describeError(err, "تعذّر نسخ الفعالية. حاول مرة أخرى"));
      }
    } finally {
      setDuplicating(null);
    }
  };

  // جاهزية الفعالية للمراجعة، من الحقول الإلزامية
  const readinessOf = (e: EventRow): EventReadiness =>
    computeEventReadiness({
      title: e.title_ar,
      description: e.description_ar,
      coverImage: e.cover_image_url,
      hasLocation: e.is_online || !!e.venue_name,
      startDate: e.start_date,
      ticketsCount: e.tickets?.length || 0,
    });

  const handleSubmitForReview = async (event: EventRow) => {
    const readiness = readinessOf(event);
    if (!readiness.ready) {
      toast.error(`أكمل البيانات قبل الإرسال للمراجعة: ${readiness.missing.map((m) => m.missingLabel).join("، ")}`);
      return;
    }
    const { error } = await supabase.from("events").update({ status: "pending_review" } as any).eq("id", event.id);
    if (error) {
      toast.error(describeError(error, "تعذّر إرسال الفعالية للمراجعة. حاول مرة أخرى"));
      return;
    }
    setEvents((prev) => prev.map((e) => (e.id === event.id ? { ...e, status: "pending_review" } : e)));
    toast.success("أُرسلت الفعالية لمراجعة فريق نكفيك");
  };

  const copyLink = async (event: EventRow) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/events/${event.id}`);
      toast.success(event.status === "published" ? "نُسخ رابط الفعالية" : "نُسخ الرابط. يفتح للزوار بعد نشر الفعالية");
    } catch {
      toast.error("تعذّر النسخ من هذا المتصفح");
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = events.filter((e) => {
    const matchStatus = filter === "all" || e.status === filter;
    const matchSearch = !query || e.title_ar.toLowerCase().includes(query);
    return matchStatus && matchSearch;
  });

  const filterCount = (key: StatusFilter) => (key === "all" ? events.length : events.filter((e) => e.status === key).length);
  const visibleFilters = statusFilters.filter((sf) => !sf.whenPresent || filter === sf.key || filterCount(sf.key) > 0);

  // كل إجراءات البطاقة في مكان واحد، موزعة على مجموعات القائمة
  const actionsOf = (event: EventRow, readiness: EventReadiness | null) => {
    const base = `/dashboard/events/${event.id}`;
    const ready = !!readiness?.ready;
    const people = hasPeople(event);
    const operate: EventAction[] = [
      ...(event.type === "private" ? [{ key: "guests", label: "المدعوون", icon: Users, to: `${base}/guests` }] : []),
      { key: "attendance", label: "الحضور", icon: ClipboardList, to: `${base}/attendance`, title: "قائمة الحضور: الدخول والخروج ومدة البقاء" },
      { key: "days", label: "الأيام", icon: CalendarDays, to: `${base}/days`, title: "أيام الفعالية: فريق وبوابات وتجهيزات لكل يوم" },
      { key: "checkpoints", label: "البوابات", icon: DoorOpen, to: `${base}/checkpoints` },
      { key: "staff", label: "الفريق", icon: Users, to: `${base}/staff`, title: "فريق الفعالية: أدوار بصلاحيات محددة" },
      { key: "featured", label: "البطاقات الخاصة", icon: IdCard, to: `${base}/featured-cards` },
      { key: "heatmap", label: "الخارطة الحرارية", icon: Activity, to: `${base}/heatmap`, title: "ازدحام البوابات والقاعات لحظة بلحظة" },
    ];
    const manage: EventAction[] = [
      ...(event.status === "draft" && event.type === "public"
        ? [{
            key: "submit",
            label: "تقديم للمراجعة",
            icon: ready ? Send : Lock,
            // غير الجاهزة تبقى قابلة للضغط لتذكر ما ينقصها بدل زر معطل بلا تفسير
            run: () => handleSubmitForReview(event),
          }]
        : []),
      { key: "view", label: "عرض", icon: Eye, to: `/events/${event.id}`, external: true },
      { key: "edit", label: "تعديل", icon: Pencil, to: `${base}/edit` },
      ...(canRescheduleEvent(event.status, people)
        ? [{ key: "reschedule", label: "إعادة جدولة", icon: CalendarClock, run: () => setSched({ event, mode: "reschedule" as const }), title: "موعد جديد مع إشعار المسجلين داخل المنصة" }]
        : []),
      { key: "duplicate", label: "نسخ الفعالية", icon: Copy, run: () => onDuplicateClick(event.id), disabled: duplicating === event.id, busy: duplicating === event.id },
      ...(event.type === "public" ? [{ key: "copy-link", label: "نسخ رابط الفعالية", icon: Link2, run: () => copyLink(event) }] : []),
    ];
    // الحذف لما لا يتأثر به أحد، والإلغاء بديله لفعالية منشورة أو فيها مسجلون
    const danger: EventAction | null = canDeleteEvent(event.status, event.type, people)
      ? { key: "delete", label: "حذف", icon: Trash2, run: () => handleDelete(event) }
      : canCancelEvent(event.status, event.type, people)
        ? { key: "cancel", label: "إلغاء الفعالية", icon: XCircle, run: () => setSched({ event, mode: "cancel" }) }
        : null;
    return { operate, manage, danger };
  };

  // زر واحد ظاهر هو الخطوة التالية للفعالية حسب حالتها، والباقي في القائمة
  const primaryKey = (event: EventRow, readiness: EventReadiness | null) => {
    if (event.status === "draft" && event.type === "public") return readiness?.ready ? "submit" : "edit";
    if (event.status === "draft" || event.status === "rejected") return "edit";
    if (event.status === "pending_review" || event.status === "cancelled") return "view";
    return event.type === "private" ? "guests" : "attendance";
  };

  const menuItem = (action: EventAction) => {
    const body = (
      <>
        <action.icon className={cn("h-4 w-4", action.busy && "animate-pulse")} /> {action.label}
      </>
    );
    return action.to ? (
      <DropdownMenuItem key={action.key} asChild title={action.title} className="min-h-10">
        <Link to={action.to} target={action.external ? "_blank" : undefined}>{body}</Link>
      </DropdownMenuItem>
    ) : (
      <DropdownMenuItem key={action.key} disabled={action.disabled} title={action.title} className="min-h-10" onClick={action.run}>{body}</DropdownMenuItem>
    );
  };

  const resetFilters = () => {
    setFilter("all");
    setSearch("");
  };

  const skeleton = (
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {[1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />)}
    </div>
  );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="فعالياتي"
          description="إدارة جميع فعالياتك من مكان واحد"
          actions={
            <Button asChild>
              <Link to="/dashboard/events/create"><Plus className="h-4 w-4" /> إنشاء فعالية جديدة</Link>
            </Button>
          }
        />

        {organization && !loading && !loadError && events.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Tabs className="min-w-0 max-w-full" value={filter} onValueChange={(v) => setFilter(v as StatusFilter)}>
              <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {visibleFilters.map((sf) => (
                  <TabsTrigger key={sf.key} value={sf.key} className="gap-1.5 px-3 sm:px-4">
                    {sf.label}
                    <span className="text-xs font-normal text-muted-foreground">{formatNumber(filterCount(sf.key))}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative w-full sm:w-64 xl:ms-auto">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" placeholder="ابحث عن فعالية" aria-label="ابحث عن فعالية" value={search} onChange={(e) => setSearch(e.target.value)} className="ps-9" />
            </div>
          </div>
        )}

        {resolving ? (
          skeleton
        ) : !organization ? (
          // حساب بلا ملف مؤسسة: نقول ذلك بدل هيكل تحميل لا ينتهي
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Building2}
              title="لا يوجد ملف مؤسسة لهذا الحساب"
              description="تُنشأ الفعاليات باسم مؤسسة المنظم. تواصل مع فريق نكفيك لإنشاء ملف المؤسسة."
              action={<Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to="/dashboard">العودة إلى لوحة التحكم</Link></Button>}
            />
          </div>
        ) : loading ? (
          skeleton
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState title="تعذّر تحميل الفعاليات" onRetry={() => setReloadKey((k) => k + 1)} />
          </div>
        ) : filtered.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((event) => {
              const status = statusConfig[event.status] || statusConfig.draft;
              const readiness = event.status === "draft" && event.type === "public" ? readinessOf(event) : null;
              const { operate, manage, danger } = actionsOf(event, readiness);
              const primary = [...operate, ...manage].find((a) => a.key === primaryKey(event, readiness))!;
              const others = (group: EventAction[]) => group.filter((a) => a.key !== primary.key);
              const ended = event.status === "completed" || event.status === "cancelled";
              const attendees = event.current_attendees_count || 0;
              const filled = percent(attendees, event.max_attendees || 0);
              const editPath = `/dashboard/events/${event.id}/edit`;
              return (
                <article key={event.id} className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft">
                  {/* الغلاف والعنوان يفتحان صفحة الفعالية، ومنها تبويبات كل صفحاتها */}
                  <Link
                    to={editPath}
                    aria-label={`فتح «${event.title_ar}»`}
                    className="relative flex h-[76px] items-center justify-between gap-3 overflow-hidden bg-secondary px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {event.cover_image_url && (
                      <img
                        src={event.cover_image_url}
                        alt=""
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover"
                        // صورة تعذّر تحميلها تترك الخلفية الهادئة بدل إطار مكسور
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                      />
                    )}
                    <span className="relative grid h-10 w-10 flex-none place-items-center rounded-xl bg-white/85 text-primary">
                      <Calendar className="h-5 w-5" />
                    </span>
                    <span className="relative flex items-center gap-1.5">
                      <StatusBadge tone="neutral" className="bg-white">{event.type === "public" ? "عامة" : "خاصة"}</StatusBadge>
                      <StatusBadge tone={status.tone} className="bg-white">{status.label}</StatusBadge>
                    </span>
                  </Link>
                  <div className="flex flex-1 flex-col gap-3 px-5 pb-5 pt-4">
                    <h3 className="text-base font-bold leading-6">
                      <Link
                        to={editPath}
                        className="-my-2 block truncate rounded-md py-2 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {event.title_ar}
                      </Link>
                    </h3>
                    <div className="space-y-1 text-[13px] leading-5 text-muted-foreground">
                      <p className="flex items-center gap-2"><Calendar className="h-[15px] w-[15px] flex-none opacity-70" /> {formatWeekday(event.start_date)}، {formatTime(event.start_date)}</p>
                      <p className="flex items-center gap-2"><MapPin className="h-[15px] w-[15px] flex-none opacity-70" /> <span className="truncate">{event.is_online ? "أونلاين" : (event.venue_name || "غير محدد")}</span></p>
                    </div>
                    {event.max_attendees ? (
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-xs leading-[18px] text-muted-foreground">
                          <span><b className="text-sm font-bold leading-5 text-foreground">{formatNumber(attendees)}</b> من {formatNumber(event.max_attendees)} مسجّل</span>
                          <span>{formatPercent(filled)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(filled, 100)}%` }} />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs leading-[18px] text-muted-foreground"><b className="text-sm font-bold leading-5 text-foreground">{formatNumber(attendees)}</b> مسجّل</p>
                    )}
                    {event.status === "rejected" && <RejectionNotice compact reason={event.rejection_reason} />}
                    {readiness?.ready && (
                      <StatusBadge tone="success" className="self-start">اكتمال البيانات: {formatPercent(readiness.score)}</StatusBadge>
                    )}
                    {readiness && !readiness.ready && (
                      <div className="space-y-2 rounded-xl bg-muted/50 p-3">
                        <StatusBadge tone="warning">اكتمال البيانات: {formatPercent(readiness.score)}</StatusBadge>
                        <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none text-[#9A5F12]" />
                          <span><b className="font-semibold text-foreground">لإرسالها للمراجعة أكمل:</b> {readiness.missing.map((m) => m.missingLabel).join("، ")}</span>
                        </p>
                      </div>
                    )}
                    <div className="mt-auto flex items-center gap-2 pt-1">
                      {primary.to ? (
                        <Button asChild size="sm" variant={ended ? "outline" : "soft"} className="h-10 min-w-0 flex-1 sm:h-9">
                          <Link to={primary.to} target={primary.external ? "_blank" : undefined} title={primary.title}>
                            <primary.icon className="h-[15px] w-[15px]" /> {primary.label}
                          </Link>
                        </Button>
                      ) : (
                        <Button size="sm" variant="soft" className="h-10 min-w-0 flex-1 sm:h-9" title={primary.title} onClick={primary.run}>
                          <primary.icon className="h-[15px] w-[15px]" /> {primary.label}
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="outline" className="h-10 w-10 flex-none sm:h-9 sm:w-9" aria-label={`إجراءات «${event.title_ar}»`}><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          {others(operate).map(menuItem)}
                          <DropdownMenuSeparator />
                          {others(manage).map(menuItem)}
                          {danger && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={danger.run}>
                                <danger.icon className="h-4 w-4" /> {danger.label}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-card shadow-soft">
            {events.length > 0 ? (
              <EmptyState
                icon={Calendar}
                title="لا توجد فعاليات مطابقة"
                description="غيّر الحالة المختارة أو كلمة البحث."
                action={<Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={resetFilters}>عرض كل الفعاليات</Button>}
              />
            ) : (
              <EmptyState
                icon={Calendar}
                title="لا توجد فعاليات بعد"
                description="أنشئ فعاليتك الأولى الآن"
                action={<Button asChild variant="soft" size="sm" className="h-10 sm:h-9"><Link to="/dashboard/events/create"><Plus className="h-4 w-4" /> إنشاء فعالية</Link></Button>}
              />
            )}
          </div>
        )}
      </div>

      {/* حوار إلغاء الفعالية أو إعادة جدولتها، ويُشعر المسجلين داخل المنصة */}
      <EventScheduleDialog
        event={sched?.event ?? null}
        initialMode={sched?.mode}
        onOpenChange={(o) => !o && setSched(null)}
        onDone={async (patch) => {
          const id = sched?.event.id;
          if (!id) return;
          setEvents((prev) => prev.map((e) => (e.id === id ? ({ ...e, ...patch } as EventRow) : e)));
          // البطاقة تعرض ما حُفظ فعلاً: الحالة والموعد كما هما في قاعدة البيانات
          const { data } = await supabase.from("events").select(LIST_SELECT).eq("id", id).maybeSingle();
          if (data) setEvents((prev) => prev.map((e) => (e.id === id ? (data as unknown as EventRow) : e)));
        }}
      />

      {/* نافذة توضيح عدم توفر ميزة النسخ */}
      <Dialog open={dupBlockOpen} onOpenChange={setDupBlockOpen}>
        <DialogContent dir="rtl" className="w-[calc(100%-1.5rem)] rounded-2xl max-w-sm">
          <DialogHeader className="items-center space-y-3 text-center sm:text-center">
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary">
              <Lock className="h-[18px] w-[18px]" />
            </span>
            <DialogTitle>
              {dupAccess === "expired" ? "انتهى اشتراكك" : "ميزة غير متاحة في باقتك"}
            </DialogTitle>
            <DialogDescription>
              {dupAccess === "expired"
                ? "انتهى اشتراكك الحالي. يرجى تجديد الباقة للاستمرار في استخدام هذه الميزة."
                : "ميزة نسخ الفعالية متاحة في الباقات المدفوعة فقط. قم بترقية باقتك للاستفادة منها."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button className="w-full" asChild>
              <Link to="/dashboard/subscription">
                {dupAccess === "expired" ? "تجديد الباقة" : "ترقية الباقة"}
              </Link>
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setDupBlockOpen(false)}>
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default MyEvents;
