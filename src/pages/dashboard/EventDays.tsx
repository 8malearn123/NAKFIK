import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, Loader2, Plus, Save, Trash2, Wand2, X } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { dateFromKey, findUserIdByEmail, isMissingFeature, localDateKey, untyped } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useEventPage, type EventRow } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";

// أيام الفعالية: لكل يوم فريقه وبواباته وتجهيزاته.
// الحضور والمسح يُوسمان باليوم، فتصير التقارير يومية أو إجمالية.

interface Day {
  id: string;
  day_number: number;
  day_date: string;
  title: string | null;
  notes: string | null;
}

interface Gate { id: string; name_ar: string; checkpoint_type: string }
interface GateLink { id: string; checkpoint_id: string; event_day_id: string }
interface StaffRow { id: string; event_day_id: string; user_id: string; role: string }
interface Person { id: string; name: string }

const ROLE_LABELS: Record<string, string> = {
  gate_staff: "موظف بوابات",
  organizer: "منظم",
  supervisor: "مشرف",
};

const GATE_TYPES: Record<string, string> = { entry: "دخول", exit: "خروج", session: "جلسة", section: "قسم" };

const DAY_NAMES = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];

// العدد مع معدوده بالصيغة الصحيحة: يوم واحد، يومين، 3 أيام، 11 يوماً، 100 يوم
const dayCount = (n: number) => {
  const tens = n % 100;
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومين";
  if (tens >= 3 && tens <= 10) return `${formatNumber(n)} أيام`;
  if (tens >= 11) return `${formatNumber(n)} يوماً`;
  return `${formatNumber(n)} يوم`;
};

const dayName = (d: Pick<Day, "title" | "day_number">) => d.title?.trim() || `اليوم ${d.day_number}`;
// ما يُحفظ بزر «حفظ» في بطاقة اليوم: أي فرق فيه عن آخر نسخة محفوظة تعديل لم يُحفظ
const daySignature = (d: Day) => JSON.stringify([d.title?.trim() || "", d.day_date, d.notes?.trim() || ""]);
const byNumber = (a: Day, b: Day) => a.day_number - b.day_number;

const CHIP = "inline-flex h-8 max-w-full items-center gap-1 rounded-lg bg-card pe-1 ps-2.5 text-xs font-semibold";
// الزر صغير شكلاً ومساحة لمسه 40 بكسل
const CHIP_REMOVE =
  "relative grid h-6 w-6 flex-none place-items-center rounded-md text-muted-foreground outline-none transition-colors after:absolute after:-inset-2 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

const EventDays = () => {
  const { eventId } = useParams();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const organizationId = page.event?.organization_id;
  const [days, setDays] = useState<Day[]>([]);
  const [savedDays, setSavedDays] = useState<Day[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [gateLinks, setGateLinks] = useState<GateLink[]>([]);
  const [linksSupported, setLinksSupported] = useState(true);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  // من يمكن إضافته لفريق يوم: له حساب في نكفيك
  const [people, setPeople] = useState<Person[]>([]);
  // أعضاء في فريق المؤسسة لا حساب لهم بعد، يظهرون في القائمة معطّلين
  const [noAccount, setNoAccount] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [savingDay, setSavingDay] = useState<string | null>(null);
  // إجراء واحد جارٍ في كل مرة، فلا تتكرر الإضافة بضغطتين متتاليتين
  const [busy, setBusyState] = useState<string | null>(null);
  // النسخة الفورية تسبق إعادة الرسم، فتمنع الضغطة الثانية حتى لو جاءت في اللحظة نفسها
  const busyRef = useRef<string | null>(null);
  const setBusy = (key: string | null) => {
    busyRef.current = key;
    setBusyState(key);
  };

  const loadPeople = useCallback(async (eventKey: string, orgId: string, staffRows: StaffRow[]) => {
    const [orgRes, membersRes, eventStaffRes] = await Promise.all([
      supabase.from("organizations").select("owner_id").eq("id", orgId).maybeSingle(),
      supabase.from("team_members").select("user_id, full_name, email").eq("organization_id", orgId),
      untyped("event_staff").select("user_id").eq("event_id", eventKey),
    ]);
    const accounts = new Set<string>();
    const teamNames = new Map<string, string>();
    if (orgRes.data?.owner_id) accounts.add(orgRes.data.owner_id);
    for (const s of (eventStaffRes.data ?? []) as unknown as { user_id: string }[]) accounts.add(s.user_id);

    // عضو فريق بلا حساب مربوط: نبحث عن حسابه ببريده، ومن لا حساب له يظهر في القائمة معطّلاً
    const pending: string[] = [];
    await Promise.all(
      (membersRes.data ?? []).map(async (m) => {
        const name = m.full_name?.trim() || m.email || "عضو";
        let id = m.user_id;
        if (!id && m.email) id = (await findUserIdByEmail(m.email)).id;
        if (id) {
          accounts.add(id);
          teamNames.set(id, name);
        } else {
          pending.push(name);
        }
      }),
    );

    const ids = [...new Set([...accounts, ...staffRows.map((s) => s.user_id)])];
    const { data: profiles } = ids.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
      : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
    const resolved: Record<string, string> = {};
    for (const id of ids) {
      const profile = (profiles ?? []).find((p) => p.id === id);
      resolved[id] = profile?.full_name?.trim() || teamNames.get(id) || profile?.email || "عضو";
    }
    setNames(resolved);
    setPeople([...accounts].map((id) => ({ id, name: resolved[id] })).sort((a, b) => a.name.localeCompare(b.name, "ar")));
    setNoAccount(pending.sort((a, b) => a.localeCompare(b, "ar")));
  }, []);

  const load = useCallback(async () => {
    if (!ownedId || !organizationId) return;
    const [daysRes, gatesRes] = await Promise.all([
      untyped("event_days").select("*").eq("event_id", ownedId).order("day_number"),
      supabase.from("checkpoints").select("id, name_ar, checkpoint_type").eq("event_id", ownedId).order("display_order"),
    ]);
    if (daysRes.error) {
      describeError(daysRes.error);
      if (isMissingFeature(daysRes.error)) setUnavailable(true);
      else setLoadError(true);
      setLoading(false);
      return;
    }
    const dayList = (daysRes.data ?? []) as unknown as Day[];
    const gateList = (gatesRes.data ?? []) as Gate[];

    // البوابة تخدم أي عدد من الأيام، وفريق كل يوم مستقل
    const [linksRes, staffRes] = await Promise.all([
      gateList.length ? untyped("checkpoint_days").select("id, checkpoint_id, event_day_id").in("checkpoint_id", gateList.map((g) => g.id)) : null,
      dayList.length ? untyped("event_day_staff").select("*").in("event_day_id", dayList.map((d) => d.id)) : null,
    ]);
    const staffRows = staffRes && !staffRes.error ? ((staffRes.data ?? []) as unknown as StaffRow[]) : [];

    setDays(dayList);
    setSavedDays(dayList);
    setGates(gateList);
    setLinksSupported(!linksRes?.error);
    setGateLinks(linksRes && !linksRes.error ? ((linksRes.data ?? []) as unknown as GateLink[]) : []);
    setStaff(staffRows);
    setUnavailable(false);
    setLoadError(false);
    setLoading(false);
    loadPeople(ownedId, organizationId, staffRows);
  }, [ownedId, organizationId, loadPeople]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  const savedSignatures = useMemo(() => new Map(savedDays.map((d) => [d.id, daySignature(d)])), [savedDays]);
  const isDirty = (d: Day) => savedSignatures.get(d.id) !== daySignature(d);
  const anyDirty = days.some(isDirty);
  const nameOf = (id: string) => names[id] || "عضو";

  // الإضافات تدخل القائمتين مباشرة دون إعادة تحميل، فلا تضيع تعديلات بقية الأيام غير المحفوظة
  const addDaysLocally = (fresh: Day[]) => {
    setDays((prev) => [...prev, ...fresh].sort(byNumber));
    setSavedDays((prev) => [...prev, ...fresh].sort(byNumber));
  };

  const generateDays = async (event: EventRow) => {
    if (busyRef.current) return;
    const start = new Date(event.start_date);
    const end = new Date(event.end_date || event.start_date);
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
    const list: { event_id: string; day_number: number; day_date: string; title: string }[] = [];
    for (let n = 1; cursor.getTime() <= last && n <= 30; n++) {
      list.push({ event_id: event.id, day_number: n, day_date: localDateKey(cursor), title: `اليوم ${DAY_NAMES[n - 1] || n}` });
      cursor.setDate(cursor.getDate() + 1);
    }
    const existing = new Set(savedDays.map((d) => d.day_number));
    const fresh = list.filter((d) => !existing.has(d.day_number));
    if (!fresh.length) {
      toast.info("أيام الفعالية كلها مضافة مسبقاً");
      return;
    }
    setBusy("generate");
    const { data, error } = await untyped("event_days").insert(fresh as never).select("*");
    setBusy(null);
    if (error) {
      toast.error(describeError(error, "تعذّر إنشاء الأيام. حاول مرة أخرى"));
      return;
    }
    addDaysLocally((data ?? []) as unknown as Day[]);
    toast.success(`تم إنشاء ${dayCount(fresh.length)}`);
  };

  const addDay = async (event: EventRow) => {
    if (busyRef.current) return;
    const lastDay = [...savedDays].sort(byNumber).pop();
    // اليوم التالي لآخر يوم محفوظ، أو يوم بداية الفعالية إن لم توجد أيام
    const date = lastDay ? dateFromKey(lastDay.day_date) : new Date(event.start_date);
    if (lastDay) date.setDate(date.getDate() + 1);
    const number = (lastDay?.day_number ?? 0) + 1;
    setBusy("add");
    const { data, error } = await untyped("event_days")
      .insert({ event_id: event.id, day_number: number, day_date: localDateKey(date), title: `اليوم ${DAY_NAMES[number - 1] || number}` } as never)
      .select("*")
      .single();
    setBusy(null);
    if (error || !data) {
      toast.error(describeError(error, "تعذّرت إضافة اليوم. حاول مرة أخرى"));
      return;
    }
    addDaysLocally([data as unknown as Day]);
  };

  const updateDayLocal = (id: string, patch: Partial<Day>) => setDays((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  const saveDay = async (d: Day) => {
    if (!d.day_date) {
      toast.error("حدّد تاريخ اليوم قبل الحفظ");
      return;
    }
    const fields = { title: d.title?.trim() || null, notes: d.notes?.trim() || null, day_date: d.day_date };
    setSavingDay(d.id);
    const { error } = await untyped("event_days").update(fields as never).eq("id", d.id);
    setSavingDay(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حفظ اليوم. حاول مرة أخرى"));
      return;
    }
    setSavedDays((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...fields } : x)));
    toast.success(`حُفظ «${dayName(d)}»`);
  };

  const removeDay = async (d: Day) => {
    const confirmed = await confirmAction({
      title: `حذف «${dayName(savedDays.find((x) => x.id === d.id) ?? d)}»؟`,
      description: "يُلغى فريق هذا اليوم وربط بواباته به. عمليات المسح المسجلة فيه تبقى في قائمة الحضور دون يوم محدد.",
      confirmLabel: "حذف اليوم",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await untyped("event_days").delete().eq("id", d.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف اليوم. حاول مرة أخرى"));
      return;
    }
    setDays((prev) => prev.filter((x) => x.id !== d.id));
    setSavedDays((prev) => prev.filter((x) => x.id !== d.id));
    setStaff((prev) => prev.filter((s) => s.event_day_id !== d.id));
    setGateLinks((prev) => prev.filter((l) => l.event_day_id !== d.id));
    toast.success("حُذف اليوم");
  };

  const addStaff = async (d: Day, userId: string, role: string) => {
    if (!userId || busyRef.current) return false;
    setBusy(`staff:${d.id}`);
    const { data, error } = await untyped("event_day_staff").insert({ event_day_id: d.id, user_id: userId, role } as never).select("*").single();
    setBusy(null);
    if (error || !data) {
      toast.error(describeError(error, "تعذّرت إضافة العضو إلى فريق اليوم. حاول مرة أخرى"));
      return false;
    }
    setStaff((prev) => [...prev, data as unknown as StaffRow]);
    return true;
  };

  const removeStaff = async (d: Day, s: StaffRow) => {
    const confirmed = await confirmAction({
      title: `إزالة «${nameOf(s.user_id)}» من فريق «${dayName(d)}»؟`,
      description: "لن يظهر ضمن فريق هذا اليوم، وبقية الأيام لا تتأثر.",
      confirmLabel: "إزالة من فريق اليوم",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await untyped("event_day_staff").delete().eq("id", s.id);
    if (error) {
      toast.error(describeError(error, "تعذّرت إزالة العضو. حاول مرة أخرى"));
      return;
    }
    setStaff((prev) => prev.filter((x) => x.id !== s.id));
  };

  const linkGate = async (gateId: string, dayId: string) => {
    if (busyRef.current) return;
    setBusy(`gate:${dayId}:${gateId}`);
    const { data, error } = await untyped("checkpoint_days").insert({ checkpoint_id: gateId, event_day_id: dayId } as never).select("*").single();
    setBusy(null);
    if (error || !data) {
      if (isMissingFeature(error)) setLinksSupported(false);
      toast.error(describeError(error, "تعذّر إسناد البوابة لهذا اليوم. حاول مرة أخرى"));
      return;
    }
    setGateLinks((prev) => [...prev, data as unknown as GateLink]);
  };

  const unlinkGate = async (linkId: string) => {
    const { error } = await untyped("checkpoint_days").delete().eq("id", linkId);
    if (error) {
      toast.error(describeError(error, "تعذّرت إزالة البوابة من هذا اليوم. حاول مرة أخرى"));
      return;
    }
    setGateLinks((prev) => prev.filter((l) => l.id !== linkId));
  };

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="days"
      title="أيام الفعالية"
      description="لكل يوم فريقه وبواباته وتجهيزاته، وحضوره يُسجَّل مستقلاً"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      unsavedChanges={anyDirty}
      skeleton={[1, 2].map((i) => <div key={i} className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />)}
      actions={
        page.event && !unavailable && (
          <>
            <Button variant="outline" onClick={() => page.event && generateDays(page.event)} disabled={busy !== null} title="ننشئ يوماً لكل تاريخ بين بداية الفعالية ونهايتها">
              {busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} إنشاء الأيام تلقائياً
            </Button>
            <Button onClick={() => page.event && addDay(page.event)} disabled={busy !== null}>
              {busy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} إضافة يوم
            </Button>
          </>
        )
      }
    >
      {(event) =>
        unavailable ? (
          <div className="flex items-start gap-3 rounded-2xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
            <AlertTriangle className="mt-0.5 h-5 w-5 flex-none" />
            <p>تقسيم الفعالية إلى أيام غير مفعّل في حسابك حالياً. تواصل مع الدعم لتفعيله.</p>
          </div>
        ) : days.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={CalendarDays}
              title="لا توجد أيام بعد"
              description="ننشئ يوماً لكل تاريخ بين بداية الفعالية ونهايتها، ثم تحدد فريق كل يوم وبواباته"
              action={
                <Button onClick={() => generateDays(event)} disabled={busy !== null}>
                  {busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} إنشاء الأيام تلقائياً
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {days.map((d) => {
              // أي بوابة غير مسندة لهذا اليوم متاحة للإسناد، حتى لو كانت تخدم أياماً أخرى
              const dayLinks = gateLinks.filter((l) => l.event_day_id === d.id);
              const dayGates = dayLinks.flatMap((link) => {
                const gate = gates.find((g) => g.id === link.checkpoint_id);
                return gate ? [{ link, gate }] : [];
              });
              const addableGates = gates.filter((g) => !dayLinks.some((l) => l.checkpoint_id === g.id));
              const dayStaff = staff.filter((s) => s.event_day_id === d.id);
              const available = people.filter((p) => !dayStaff.some((s) => s.user_id === p.id));
              const dirty = isDirty(d);
              const saving = savingDay === d.id;
              return (
                <Panel key={d.id} bodyClassName="space-y-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex min-w-0 basis-full items-center gap-2.5 sm:basis-auto">
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] bg-secondary text-sm font-bold text-primary">{d.day_number}</span>
                      <Input
                        value={d.title || ""}
                        onChange={(e) => updateDayLocal(d.id, { title: e.target.value })}
                        className="min-w-0 flex-1 font-semibold sm:w-52 sm:flex-none"
                        placeholder={`اليوم ${d.day_number}`}
                        aria-label="عنوان اليوم"
                      />
                    </div>
                    <Input
                      type="date"
                      value={d.day_date}
                      onChange={(e) => updateDayLocal(d.id, { day_date: e.target.value })}
                      className="min-w-0 basis-full sm:w-44 sm:basis-auto"
                      aria-label="تاريخ اليوم"
                    />
                    <div className="flex basis-full items-center gap-1.5 sm:ms-auto sm:basis-auto">
                      <span className="min-w-0 flex-1 sm:flex-none">
                        {dirty && <StatusBadge tone="warning">تغييرات غير محفوظة</StatusBadge>}
                      </span>
                      <Button variant={dirty ? "default" : "outline"} onClick={() => saveDay(d)} disabled={!dirty || saving}>
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ
                      </Button>
                      <Button size="icon" variant="ghost" className="flex-none text-destructive hover:text-destructive" onClick={() => removeDay(d)} aria-label={`حذف ${dayName(d)}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {/* فريق اليوم */}
                    <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                      <p className="text-sm font-semibold">فريق اليوم</p>
                      <div className="flex flex-wrap gap-2">
                        {dayStaff.length === 0 && <span className="text-xs leading-[18px] text-muted-foreground">لم يُضف أحد لهذا اليوم بعد</span>}
                        {dayStaff.map((s) => (
                          <span key={s.id} className={CHIP}>
                            <span className="truncate">{nameOf(s.user_id)}</span>
                            <span className="flex-none font-normal text-muted-foreground">{ROLE_LABELS[s.role] || s.role}</span>
                            <button type="button" onClick={() => removeStaff(d, s)} className={CHIP_REMOVE} aria-label={`إزالة ${nameOf(s.user_id)} من فريق اليوم`}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <AddStaffRow people={available} noAccount={noAccount} adding={busy === `staff:${d.id}`} onAdd={(uid, role) => addStaff(d, uid, role)} />
                      <p className="text-xs leading-[18px] text-muted-foreground">
                        يظهر في القائمة من له حساب في نكفيك فقط. لإضافة غيره سجّله في{" "}
                        <Link to="/dashboard/team" className="font-semibold text-primary hover:underline">إدارة الفريق</Link>
                        {" "}بالبريد المسجل في حسابه، أو أضفه إلى{" "}
                        <Link to={`/dashboard/events/${event.id}/staff`} className="font-semibold text-primary hover:underline">فريق الفعالية</Link>.
                      </p>
                    </div>

                    {/* بوابات اليوم */}
                    <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                      <p className="text-sm font-semibold">بوابات اليوم</p>
                      {!linksSupported ? (
                        <p className="rounded-lg bg-[#FDF3E3] px-3 py-2 text-xs leading-[18px] text-[#9A5F12]">
                          توزيع البوابات على الأيام غير مفعّل في حسابك حالياً. تواصل مع الدعم لتفعيله.
                        </p>
                      ) : gates.length === 0 ? (
                        <p className="text-xs leading-[18px] text-muted-foreground">
                          لا توجد بوابات لهذه الفعالية بعد. أضفها من{" "}
                          <Link to={`/dashboard/events/${event.id}/checkpoints`} className="font-semibold text-primary hover:underline">تبويب البوابات</Link>.
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-2">
                            {dayGates.length === 0 && (
                              <span className="text-xs leading-[18px] text-muted-foreground">لم تُسند بوابة لهذا اليوم. البوابات غير المسندة لأي يوم تعمل في كل الأيام.</span>
                            )}
                            {dayGates.map(({ link, gate }) => (
                              <span key={link.id} className={CHIP}>
                                <span className="truncate">{gate.name_ar}</span>
                                <span className="flex-none font-normal text-muted-foreground">{GATE_TYPES[gate.checkpoint_type] || gate.checkpoint_type}</span>
                                <button type="button" onClick={() => unlinkGate(link.id)} className={CHIP_REMOVE} aria-label={`إزالة ${gate.name_ar} من هذا اليوم فقط`}>
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                          {addableGates.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs leading-[18px] text-muted-foreground">أسند لهذا اليوم:</span>
                              {addableGates.map((g) => (
                                <Button
                                  key={g.id}
                                  type="button"
                                  variant="outline"
                                  className="h-10 gap-1 px-2.5 text-xs sm:h-8"
                                  onClick={() => linkGate(g.id, d.id)}
                                  disabled={busy === `gate:${d.id}:${g.id}`}
                                >
                                  <Plus className="!size-3.5" /> {g.name_ar}
                                  <span className="font-normal text-muted-foreground">{GATE_TYPES[g.checkpoint_type] || g.checkpoint_type}</span>
                                </Button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* التجهيزات اليومية */}
                  <div className="space-y-1.5">
                    <Label htmlFor={`day-notes-${d.id}`}>تجهيزات اليوم</Label>
                    <Textarea
                      id={`day-notes-${d.id}`}
                      rows={2}
                      value={d.notes || ""}
                      onChange={(e) => updateDayLocal(d.id, { notes: e.target.value })}
                      placeholder="تجهيز القاعة الرئيسية، فريق الضيافة، تشغيل الشاشات..."
                    />
                  </div>

                  {/* التعديل قد يكون في آخر البطاقة وزر الحفظ في أولها، فنكرر التنبيه هنا */}
                  {dirty && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FDF3E3] py-2 pe-2 ps-3.5">
                      <p className="text-[13px] font-semibold leading-5 text-[#9A5F12]">عنوان اليوم أو تاريخه أو تجهيزاته لم تُحفظ بعد</p>
                      <Button onClick={() => saveDay(d)} disabled={saving}>
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ اليوم
                      </Button>
                    </div>
                  )}
                </Panel>
              );
            })}
            <p className="text-xs leading-5 text-muted-foreground">
              الفريق والبوابات تُحفظ فور إضافتها أو إزالتها، أما العنوان والتاريخ والتجهيزات فتُحفظ بزر «حفظ» في بطاقة اليوم.
              البوابة الواحدة يمكن إسنادها لعدة أيام، وعمليات المسح تُسجَّل على اليوم المختار في شاشة تسجيل الحضور.
            </p>
          </>
        )
      }
    </EventPageShell>
  );
};

interface AddStaffRowProps {
  people: Person[];
  noAccount: string[];
  adding: boolean;
  onAdd: (userId: string, role: string) => Promise<boolean>;
}

const AddStaffRow = ({ people, noAccount, adding, onAdd }: AddStaffRowProps) => {
  const [uid, setUid] = useState("");
  const [role, setRole] = useState("gate_staff");
  // من أُضيف لليوم يخرج من القائمة، فلا يبقى مختاراً
  const selected = people.some((p) => p.id === uid) ? uid : "";

  if (people.length === 0 && noAccount.length === 0) {
    return <p className="text-xs leading-[18px] text-muted-foreground">كل من لهم حساب مضافون لهذا اليوم.</p>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={selected} onValueChange={setUid}>
        <SelectTrigger aria-label="اختر عضواً" className="min-w-[140px] flex-1 bg-card"><SelectValue placeholder="اختر عضواً" /></SelectTrigger>
        <SelectContent>
          {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          {noAccount.map((name, i) => (
            <SelectItem key={`no-account-${i}`} value={`no-account-${i}`} disabled>{name} (بلا حساب بعد)</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={role} onValueChange={setRole}>
        <SelectTrigger aria-label="الدور" className="w-36 flex-1 bg-card sm:flex-none"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(ROLE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
      </Select>
      <Button
        variant="outline"
        disabled={!selected || adding}
        onClick={async () => {
          if (await onAdd(selected, role)) setUid("");
        }}
      >
        {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} إضافة
      </Button>
    </div>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventDaysPage = () => {
  const { eventId } = useParams();
  return <EventDays key={eventId} />;
};

export default EventDaysPage;
