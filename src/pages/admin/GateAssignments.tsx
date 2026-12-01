import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import { opsLoadError } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";
import { Calendar, DoorOpen, Info, Loader2, Settings2 } from "lucide-react";

// تعيين موظف لكل بوابة — صلاحية إدارية حصراً.
// المنظم ينشئ البوابات ويسميها فقط؛ التعيين يتم من هنا.

interface EventRow {
  id: string;
  title_ar: string;
  start_date: string;
  organization_id: string;
  organizations?: { name: string } | null;
}

interface GateRow {
  id: string;
  name_ar: string;
  checkpoint_type: string;
  is_active: boolean;
  assigned_user_id: string | null;
}

interface StaffOption {
  id: string;
  name: string;
  role: string;
}

// عنصر Select لا يقبل قيمة فارغة، فنستخدم قيمة بديلة تعني "بدون اختيار"
const NONE = "none";

const ROLE_LABEL: Record<string, string> = {
  owner: "مالك المؤسسة", admin: "مشرف", event_manager: "مدير فعالية",
  checkin_staff: "موظف تسجيل", reporter: "محلل تقارير",
};

// بعد «في فريق المؤسسة»: عضو واحد، عضوان، 3 أعضاء، 12 عضواً
const membersLabel = (n: number) => {
  if (n === 1) return "عضو واحد";
  if (n === 2) return "عضوان";
  const tail = n % 100;
  return `${n} ${tail >= 3 && tail <= 10 ? "أعضاء" : tail >= 11 ? "عضواً" : "عضو"}`;
};

const GateAssignments = () => {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [gates, setGates] = useState<GateRow[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  // أعضاء الفريق المدعوون الذين ليس لهم حساب بعد، فلا يمكن تعيينهم
  const [membersWithoutAccount, setMembersWithoutAccount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [gatesError, setGatesError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  // رقم آخر طلب تحميل: تبديل الفعالية بسرعة لا يعرض بوابات الفعالية السابقة
  const requestRef = useRef(0);

  // الفعالية المختارة في الرابط، فتبقى عند العودة من صفحة إعداد البوابات
  const [params, setParams] = useSearchParams();
  const eventParam = params.get("event") || "";
  const selected = events.find((e) => e.id === eventParam);
  const selectedEvent = selected?.id || "";
  const organizationId = selected?.organization_id || "";

  const selectEvent = (eventId: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (eventId) next.set("event", eventId);
      else next.delete("event");
      return next;
    }, { replace: true });

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    setEventsError(null);
    const { data, error } = await supabase
      .from("events")
      .select("id, title_ar, start_date, organization_id, organizations(name)")
      .in("status", ["published", "approved", "pending_review"])
      .order("start_date", { ascending: false })
      .limit(100);
    if (error) {
      setEventsError(opsLoadError(error));
    } else {
      setEvents((data ?? []).map((e) => ({
        ...e,
        organizations: Array.isArray(e.organizations) ? e.organizations[0] : e.organizations,
      })));
    }
    setEventsLoading(false);
  }, []);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  const loadGates = useCallback(async () => {
    const request = ++requestRef.current;
    setGates([]);
    setStaff([]);
    setMembersWithoutAccount(0);
    setGatesError(null);
    if (!selectedEvent) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const [cps, members, org] = await Promise.all([
      supabase.from("checkpoints").select("id, name_ar, checkpoint_type, is_active, assigned_user_id").eq("event_id", selectedEvent).order("display_order"),
      supabase.from("team_members").select("user_id, role").eq("organization_id", organizationId),
      supabase.from("organizations").select("owner_id").eq("id", organizationId).maybeSingle(),
    ]);
    if (request !== requestRef.current) return;
    const firstError = cps.error || members.error || org.error;
    if (firstError) {
      setGatesError(opsLoadError(firstError));
      setLoading(false);
      return;
    }

    // مرشحو التعيين: مالك المؤسسة وأعضاء فريقها الذين لهم حساب
    const roleOf: Record<string, string> = {};
    const memberRows = members.data ?? [];
    memberRows.forEach((m) => { if (m.user_id) roleOf[m.user_id] = m.role; });
    const ownerId = org.data?.owner_id;
    if (ownerId) roleOf[ownerId] ||= "owner";
    const ids = Object.keys(roleOf);

    let options: StaffOption[] = [];
    if (ids.length) {
      const { data: profs, error: profsError } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
      if (request !== requestRef.current) return;
      if (profsError) {
        setGatesError(opsLoadError(profsError));
        setLoading(false);
        return;
      }
      options = (profs ?? []).map((p) => ({
        id: p.id,
        name: `${p.full_name || p.email || "حساب بلا اسم"} (${ROLE_LABEL[roleOf[p.id]] || "عضو فريق"})`,
        role: roleOf[p.id],
      }));
    }

    // عمود التعيين أضيف بعد توليد أنواع قاعدة البيانات
    setGates((cps.data ?? []) as unknown as GateRow[]);
    setStaff(options);
    setMembersWithoutAccount(memberRows.filter((m) => !m.user_id).length);
    setLoading(false);
  }, [selectedEvent, organizationId]);

  useEffect(() => { loadGates(); }, [loadGates]);

  const assign = async (gate: GateRow, userId: string) => {
    if (savingId) return;
    setSavingId(gate.id);
    // عمود التعيين أضيف بعد توليد أنواع قاعدة البيانات
    const changes = { assigned_user_id: userId || null } as unknown as TablesUpdate<"checkpoints">;
    const { error } = await supabase.from("checkpoints").update(changes).eq("id", gate.id);
    setSavingId(null);
    if (error) {
      toast.error(error.message.includes("ASSIGNMENT_ADMIN_ONLY")
        ? "التعيين من صلاحيات الإدارة فقط"
        : error.message.includes("assigned_user_id")
        ? "تعيين الموظفين على البوابات غير متاح حالياً"
        : describeError(error, "تعذّر حفظ التعيين"));
      return;
    }
    setGates(prev => prev.map(g => g.id === gate.id ? { ...g, assigned_user_id: userId || null } : g));
    const staffName = staff.find((s) => s.id === userId)?.name;
    toast.success(userId ? `عُيّن ${staffName || "الموظف"} على «${gate.name_ar}»` : `أُلغي تعيين الموظف على «${gate.name_ar}»`);
  };

  // لماذا لا يظهر في القائمة من يمكن تعيينه
  const staffNote = staff.length === 0
    ? `لا يوجد في هذه المؤسسة حساب يمكن تعيينه، لذلك لا تعرض القائمة سوى «بدون تعيين».${membersWithoutAccount ? ` في فريقها ${membersLabel(membersWithoutAccount)} بلا حساب بعد.` : ""} يظهر العضو في القائمة بعد أن يقبل دعوة الفريق ويسجّل دخوله.`
    : membersWithoutAccount > 0
    ? `في فريق المؤسسة ${membersLabel(membersWithoutAccount)} بلا حساب بعد، ولا يظهر في قائمة التعيين إلا من قبل دعوة الفريق وسجّل دخوله.`
    : null;

  const gatesSetupLink = `/dashboard/events/${selectedEvent}/checkpoints`;
  // تعيد زر الرجوع في صفحة البوابات إلى هذه الصفحة بالفعالية نفسها
  const backHere = { from: `/admin/gates?event=${selectedEvent}` };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="تعيين البوابات" description="عيّن موظفاً لكل بوابة، الموظف المعيَّن يرى بوابته فقط عند تسجيل الدخول ولا يصل لغيرها" />

        {eventsError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState title="تعذّر تحميل الفعاليات" description={eventsError} onRetry={loadEvents} />
          </div>
        ) : !eventsLoading && events.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Calendar}
              title="لا توجد فعاليات يمكن تعيين بواباتها"
              description="تظهر هنا الفعاليات المنشورة والمعتمدة والتي قيد المراجعة."
              action={<Button asChild size="sm" variant="outline"><Link to="/admin/events">عرض جميع الفعاليات</Link></Button>}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2.5">
              <Select value={selectedEvent || NONE} onValueChange={(v) => selectEvent(v === NONE ? "" : v)} disabled={eventsLoading}>
                <SelectTrigger aria-label="اختر الفعالية" className="h-10 w-full max-w-lg gap-2 font-medium">
                  {eventsLoading ? <span className="text-muted-foreground">جارٍ تحميل الفعاليات...</span> : <SelectValue />}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>اختر فعالية</SelectItem>
                  {events.map(e => (
                    <SelectItem key={e.id} value={e.id}>
                      {[e.title_ar, e.organizations?.name, formatDate(e.start_date)].filter(Boolean).join("، ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {eventsLoading || loading ? (
              <OpsRowsSkeleton rows={3} />
            ) : !selectedEvent ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState icon={DoorOpen} title="اختر فعالية لعرض بواباتها" description="تظهر هنا بوابات الفعالية والموظف المعيَّن لكل بوابة" />
              </div>
            ) : gatesError ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <ErrorState title="تعذّر تحميل بوابات الفعالية" description={gatesError} onRetry={loadGates} />
              </div>
            ) : gates.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={DoorOpen}
                  title="لا توجد بوابات لهذه الفعالية"
                  description="أضف بوابات الفعالية أولاً، ثم عُد إلى هنا لتعيين موظف لكل بوابة."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button asChild size="sm"><Link to={gatesSetupLink} state={backHere}><Settings2 className="h-4 w-4" /> إعداد البوابات</Link></Button>
                      <Button asChild size="sm" variant="outline"><Link to="/admin/events">عرض جميع الفعاليات</Link></Button>
                    </div>
                  }
                />
              </div>
            ) : (
              <Panel
                title={selected?.title_ar}
                description={selected ? [selected.organizations?.name, formatDate(selected.start_date)].filter(Boolean).join("، ") : undefined}
                actions={<Button asChild size="sm" variant="outline"><Link to={gatesSetupLink} state={backHere}><Settings2 className="h-4 w-4" /> إعداد البوابات</Link></Button>}
                flush
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">البوابة</TableHead>
                      <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                      <TableHead className="pe-6 sm:w-80">الموظف المعيَّن</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gates.map(g => {
                      // موظف معيَّن سابقاً ولم يعد ضمن فريق المؤسسة: يبقى ظاهراً حتى يُستبدل
                      const outsider = !!g.assigned_user_id && !staff.some((s) => s.id === g.assigned_user_id);
                      return (
                        <TableRow key={g.id}>
                          <TableCell className="ps-6">
                            <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{g.name_ar}</p>
                            {/* على الهاتف تبقى الحالة تحت الاسم حتى يظهر اختيار الموظف كاملاً */}
                            <StatusBadge tone={g.is_active ? "success" : "neutral"} className="mt-1 sm:hidden">{g.is_active ? "نشطة" : "موقوفة"}</StatusBadge>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <StatusBadge tone={g.is_active ? "success" : "neutral"}>{g.is_active ? "نشطة" : "موقوفة"}</StatusBadge>
                          </TableCell>
                          <TableCell className="pe-6">
                            <div className="flex w-44 items-center gap-2 sm:w-72">
                              <Select value={g.assigned_user_id || NONE} onValueChange={(v) => assign(g, v === NONE ? "" : v)} disabled={savingId === g.id}>
                                <SelectTrigger aria-label={`الموظف المعيَّن على ${g.name_ar}`} className="h-10 gap-2 font-medium sm:h-9"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={NONE}>بدون تعيين</SelectItem>
                                  {outsider && g.assigned_user_id && <SelectItem value={g.assigned_user_id}>موظف من خارج فريق المؤسسة</SelectItem>}
                                  {staff.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              {savingId === g.id && <Loader2 className="h-4 w-4 flex-none animate-spin text-primary" />}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {/* تحت قوائم التعيين مباشرة: لماذا لا يظهر فيها أعضاء الفريق */}
                {staffNote && (
                  <p className="flex items-start gap-2 border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                    <Info className="mt-px h-4 w-4 flex-none" />
                    <span>{staffNote}</span>
                  </p>
                )}
              </Panel>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default GateAssignments;
