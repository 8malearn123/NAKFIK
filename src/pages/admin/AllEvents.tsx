import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import FilterTabs, { type FilterTab } from "@/components/admin/FilterTabs";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import RowMenu, { RowMenuItem } from "@/components/admin/RowMenu";
import { refreshAdminCounts } from "@/components/admin/adminCounts";
import { EVENT_FORMS, EVENT_STATUS, ORGANIZER_FORMS, countLabel, eventStatus, loadErrorText, type CountForms } from "@/components/admin/labels";
import { notifyOwner, useOrganizerLogin } from "@/components/admin/organizers";
import { useQueryTab } from "@/components/admin/useQueryTab";
import { confirmAction, type ConfirmOptions } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { Ban, Calendar, ClipboardCheck, Eye, EyeOff, Loader2, LogIn, Plus, RotateCcw, Search, type LucideIcon } from "lucide-react";

type EventStatus = Database["public"]["Enums"]["event_status"];

interface EventRow {
  id: string;
  title_ar: string;
  status: EventStatus;
  start_date: string;
  category: string;
  current_attendees_count: number;
  organization_id: string;
  organization: { id: string; name: string; owner_id: string } | null;
}

// الحد الأقصى لما يُحمَّل في الصفحة، ويُذكر تحت الجدول إن تجاوزه العدد الفعلي
const LIMIT = 500;

const STATUS_TABS = ["all", "pending_review", "published", "draft", "rejected", "cancelled", "completed", "approved"] as const;
type StatusTab = (typeof STATUS_TABS)[number];
// «معتمدة» حالة قديمة لا تنتجها المراجعة الحالية، فتبويبها يظهر فقط إن وُجدت فعاليات بها
const MAIN_TABS: Exclude<StatusTab, "all" | "approved">[] = ["pending_review", "published", "draft", "rejected", "cancelled", "completed"];

const REGISTRANT_FORMS: CountForms = { one: "مسجل واحد", two: "مسجلان", few: "مسجلين", many: "مسجلاً", hundred: "مسجل" };

interface Transition {
  key: "unpublish" | "cancel" | "review";
  label: string;
  icon: LucideIcon;
  next: EventStatus;
  destructive?: boolean;
  confirm: (title: string) => ConfirmOptions;
  done: string;
  failed: string;
  // إشعار المنظم بما فعلته الإدارة بفعاليته
  note: (title: string) => { title: string; body: string };
}

const UNPUBLISH: Transition = {
  key: "unpublish",
  label: "إيقاف النشر",
  icon: EyeOff,
  next: "draft",
  confirm: (title) => ({
    title: `إيقاف نشر «${title}»؟`,
    description: "تختفي الفعالية من الصفحة العامة ويتوقف التسجيل فيها، وتعود مسودة عند المنظم ليعدّلها ويرسلها للمراجعة من جديد. التسجيلات الحالية تبقى محفوظة ولا يصل أصحابها إشعار.",
    confirmLabel: "إيقاف النشر",
  }),
  done: "أُوقف نشر الفعالية",
  failed: "تعذّر إيقاف نشر الفعالية. حاول مرة أخرى",
  note: (title) => ({
    title: "أُوقف نشر فعاليتك",
    body: `أوقفت إدارة المنصة نشر فعالية «${title}» وأعادتها مسودة. عدّلها ثم أرسلها للمراجعة من جديد.`,
  }),
};

const CANCEL: Transition = {
  key: "cancel",
  label: "إلغاء الفعالية",
  icon: Ban,
  next: "cancelled",
  destructive: true,
  confirm: (title) => ({
    title: `إلغاء فعالية «${title}»؟`,
    description: "تُسحب الفعالية من الصفحة العامة ويتوقف التسجيل فيها، ويصل المسجلين إشعار اعتذار داخل المنصة. لا تراجع عن الإلغاء من لوحة الإدارة.",
    confirmLabel: "إلغاء الفعالية",
    cancelLabel: "تراجع",
    destructive: true,
  }),
  done: "أُلغيت الفعالية",
  failed: "تعذّر إلغاء الفعالية. حاول مرة أخرى",
  note: (title) => ({ title: "أُلغيت فعاليتك", body: `ألغت إدارة المنصة فعالية «${title}».` }),
};

const REVIEW_AGAIN: Transition = {
  key: "review",
  label: "إعادة للمراجعة",
  icon: RotateCcw,
  next: "pending_review",
  confirm: (title) => ({
    title: `إعادة «${title}» للمراجعة؟`,
    description: "تعود الفعالية إلى صفحة مراجعة الفعاليات لتوافق عليها أو ترفضها من جديد.",
    confirmLabel: "إعادة للمراجعة",
  }),
  done: "أُعيدت الفعالية للمراجعة",
  failed: "تعذّرت إعادة الفعالية للمراجعة. حاول مرة أخرى",
  note: (title) => ({
    title: "أُعيدت فعاليتك للمراجعة",
    body: `أعادت إدارة المنصة فعالية «${title}» إلى المراجعة، وسيصلك إشعار بالقرار.`,
  }),
};

// ما يصح للأدمن فعله من كل حالة. المسودة ملك المنظم، والملغاة والمنتهية لا تتغير من هنا
const transitionsFor = (status: EventStatus): Transition[] => {
  if (status === "published" || status === "approved") return [UNPUBLISH, CANCEL];
  if (status === "pending_review") return [CANCEL];
  if (status === "rejected") return [REVIEW_AGAIN];
  return [];
};

// دالة الإلغاء في الخادم تغيّر الحالة وتشعر المسجلين وتسجّل العملية. أضيفت بعد توليد أنواع قاعدة البيانات
const cancelEventOnServer = (eventId: string) =>
  (supabase as unknown as {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
  }).rpc("cancel_event", { p_event_id: eventId, p_reason: null });

const transitionError = (error: unknown, fallback: string) => {
  const message = String((error as { message?: string } | null)?.message ?? "");
  if (message.includes("ALREADY_CANCELLED")) return "الفعالية ملغاة مسبقاً";
  if (message.includes("NOT_AUTHORIZED")) return "ليست لديك صلاحية لهذا الإجراء";
  return describeError(error, fallback);
};

const AllEvents = () => {
  const [events, setEvents] = useState<EventRow[]>([]);
  // العدد الفعلي في قاعدة البيانات، وقد يزيد على ما حُمِّل
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState<string>("all");
  const [status, setStatus] = useQueryTab<StatusTab>("status", STATUS_TABS, "all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const { loginAs, busyKey: loginBusy } = useOrganizerLogin();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error, count } = await supabase
      .from("events")
      .select("id, title_ar, status, start_date, category, current_attendees_count, organization_id, organization:organizations(id, name, owner_id)", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(LIMIT);
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    const rows = ((data ?? []) as unknown as (Omit<EventRow, "organization"> & { organization: EventRow["organization"] | EventRow["organization"][] })[]).map((e) => ({
      ...e,
      organization: Array.isArray(e.organization) ? e.organization[0] ?? null : e.organization,
    }));
    setEvents(rows);
    setTotal(count ?? rows.length);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const orgs = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((e) => {
      if (e.organization?.id) map.set(e.organization.id, e.organization.name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [events]);

  const counts = useMemo(() => {
    const acc: Partial<Record<EventStatus, number>> = {};
    events.forEach((e) => {
      acc[e.status] = (acc[e.status] || 0) + 1;
    });
    return acc;
  }, [events]);

  const tabs: FilterTab<StatusTab>[] = [
    { key: "all", label: "الكل", count: events.length },
    ...MAIN_TABS.map((key) => ({ key, label: EVENT_STATUS[key].label, count: counts[key] || 0 })),
    ...(counts.approved || status === "approved" ? [{ key: "approved" as const, label: EVENT_STATUS.approved.label, count: counts.approved || 0 }] : []),
  ];

  const q = search.trim().toLowerCase();
  const filtered = events.filter((e) => {
    if (status !== "all" && e.status !== status) return false;
    if (orgFilter !== "all" && e.organization?.id !== orgFilter) return false;
    return !q || e.title_ar.toLowerCase().includes(q) || (e.organization?.name || "").toLowerCase().includes(q);
  });

  const runTransition = async (event: EventRow, t: Transition) => {
    if (!(await confirmAction(t.confirm(event.title_ar)))) return;
    setBusyId(event.id);
    let error: unknown = null;
    let notifiedRegistrants = 0;
    if (t.key === "cancel") {
      const res = await cancelEventOnServer(event.id);
      error = res.error;
      notifiedRegistrants = res.error ? 0 : Number(res.data) || 0;
    } else {
      ({ error } = await supabase.from("events").update({ status: t.next }).eq("id", event.id));
    }
    if (error) {
      setBusyId(null);
      toast.error(transitionError(error, t.failed));
      return;
    }
    setEvents((prev) => prev.map((e) => (e.id === event.id ? { ...e, status: t.next } : e)));
    setBusyId(null);
    refreshAdminCounts();
    // إشعار المنظم لا يوقف الإجراء، ولا نذكره في الرسالة إلا إن سُجّل فعلاً
    const ownerNotified = await notifyOwner(event.organization?.owner_id, t.note(event.title_ar));
    const extras = [
      notifiedRegistrants > 0 ? `أُشعر ${countLabel(notifiedRegistrants, REGISTRANT_FORMS)}` : null,
      ownerNotified ? "أُشعر المنظم" : null,
    ].filter(Boolean);
    toast.success(extras.length ? `${t.done}، و${extras.join("، و")}` : t.done);
  };

  const filtersActive = q !== "" || orgFilter !== "all" || status !== "all";
  const resetFilters = () => {
    setSearch("");
    setOrgFilter("all");
    setStatus("all");
  };
  const capped = total !== null && total > events.length;

  if (loading || loadError) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="جميع الفعاليات" />
          {loadError ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <ErrorState description={loadError} onRetry={load} />
            </div>
          ) : (
            <OpsRowsSkeleton />
          )}
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="جميع الفعاليات"
          // عدد المنظمين يُحسب مما حُمِّل، فلا يُذكر حين تكون القائمة مقتطعة
          description={
            events.length === 0
              ? undefined
              : capped
                ? countLabel(total ?? events.length, EVENT_FORMS)
                : `${countLabel(events.length, EVENT_FORMS)}، ${countLabel(orgs.length, ORGANIZER_FORMS)}`
          }
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <FilterTabs label="حالة الفعالية" tabs={tabs} value={status} onChange={setStatus} />
          <div className="relative w-full sm:ms-auto sm:w-72">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="بحث بالعنوان أو اسم المنظم..."
              aria-label="بحث في الفعاليات"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-10"
            />
          </div>
          <Select value={orgFilter} onValueChange={setOrgFilter}>
            <SelectTrigger aria-label="المنظم" className="h-10 w-full gap-2 font-medium sm:w-auto sm:min-w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المنظمين</SelectItem>
              {orgs.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Calendar}
              title={filtersActive ? "لا توجد فعاليات مطابقة" : "لا توجد فعاليات بعد"}
              description={filtersActive ? "جرّب تبويباً آخر أو غيّر نص البحث." : undefined}
              action={filtersActive ? (
                <Button size="sm" variant="outline" className="h-10 sm:h-9" onClick={resetFilters}>عرض كل الفعاليات</Button>
              ) : (
                <Button asChild size="sm" className="h-10 sm:h-9"><Link to="/admin/events/create"><Plus className="h-4 w-4" /> إنشاء فعالية لمنظم</Link></Button>
              )}
            />
          </div>
        ) : (
          <Panel flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">الفعالية</TableHead>
                  <TableHead className="hidden sm:table-cell">التاريخ</TableHead>
                  <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                  <TableHead className="hidden md:table-cell">الحضور</TableHead>
                  <TableHead className="w-14 pe-4 text-end sm:w-auto sm:pe-6"><span className="sr-only">إجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => {
                  const badge = eventStatus(e.status);
                  const transitions = transitionsFor(e.status);
                  const publicPath = `/events/${e.id}`;
                  const entering = loginBusy === e.id;
                  // على الشاشات الواسعة «عرض» و«دخول كالمنظم» زران ظاهران، فتخلو القائمة إن لم يبق فيها غيرهما
                  const menuEmptyOnWide = transitions.length === 0 && e.status !== "pending_review";
                  return (
                    <TableRow key={e.id}>
                      <TableCell className="ps-6">
                        <p className="min-w-[9rem] font-semibold leading-[22px]">{e.title_ar}</p>
                        {e.organization ? (
                          <Link to={`/admin/organizers/${e.organization.id}/events`} className="text-xs leading-[18px] text-muted-foreground hover:text-primary hover:underline">
                            {e.organization.name}
                          </Link>
                        ) : <p className="text-xs leading-[18px] text-muted-foreground">مؤسسة غير معروفة</p>}
                        {/* على الشاشات الضيقة تُطوى الأعمدة المخفية تحت العنوان ليبقى زر الإجراءات ظاهراً */}
                        <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground md:hidden">
                          <p>
                            <span className="sm:hidden">{formatDate(e.start_date)}، </span>
                            الحضور {formatNumber(e.current_attendees_count)}
                          </p>
                          <StatusBadge tone={badge.tone} className="sm:hidden">{badge.label}</StatusBadge>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(e.start_date)}</TableCell>
                      <TableCell className="hidden sm:table-cell"><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></TableCell>
                      <TableCell className="hidden md:table-cell">{formatNumber(e.current_attendees_count)}</TableCell>
                      <TableCell className="pe-4 sm:pe-6">
                        <div className="flex items-center justify-end gap-1">
                          <Button asChild size="sm" variant="ghost" className="hidden h-10 w-10 px-0 sm:inline-flex xl:h-9 xl:w-auto xl:px-3">
                            <Link to={publicPath} target="_blank" rel="noopener noreferrer" aria-label={`عرض صفحة ${e.title_ar}`} title="تفتح صفحة الفعالية في تبويب جديد">
                              <Eye className="h-4 w-4" /> <span className="hidden xl:inline">عرض</span>
                            </Link>
                          </Button>
                          <Button size="sm" variant="outline" className="hidden xl:inline-flex" onClick={() => loginAs(e.organization, { busyKey: e.id })} disabled={!e.organization || entering}>
                            {entering ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} دخول كالمنظم
                          </Button>
                          {/* يبقى مكان الزر محجوزاً حين يُخفى، حتى تتحاذى أزرار الصفوف */}
                          <RowMenu label={`إجراءات ${e.title_ar}`} busy={busyId === e.id || entering} className={menuEmptyOnWide ? "xl:invisible" : undefined}>
                            <RowMenuItem asChild className="sm:hidden">
                              <Link to={publicPath} target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" /> عرض صفحة الفعالية</Link>
                            </RowMenuItem>
                            {e.status === "pending_review" && (
                              <RowMenuItem asChild>
                                <Link to="/admin/pending"><ClipboardCheck className="h-4 w-4" /> مراجعة الفعالية</Link>
                              </RowMenuItem>
                            )}
                            <RowMenuItem className="xl:hidden" disabled={!e.organization} onClick={() => loginAs(e.organization, { busyKey: e.id })}>
                              <LogIn className="h-4 w-4" /> دخول كالمنظم
                            </RowMenuItem>
                            {transitions.length > 0 && <DropdownMenuSeparator className={e.status === "pending_review" ? undefined : "xl:hidden"} />}
                            {transitions.map((t) => (
                              <RowMenuItem key={t.key} destructive={t.destructive} onClick={() => runTransition(e, t)}>
                                <t.icon className="h-4 w-4" /> {t.label}
                              </RowMenuItem>
                            ))}
                          </RowMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {capped && (
              <p className="border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                تُعرض أحدث {formatNumber(events.length)} فعالية من أصل {formatNumber(total ?? events.length)}. البحث والتبويبات تشمل المعروض فقط.
              </p>
            )}
          </Panel>
        )}
      </div>
    </AdminLayout>
  );
};

export default AllEvents;
