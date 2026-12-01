// فريق الفعالية: المنظم يضيف موظفيه بالبريد ويحدد دور كل واحد في هذه الفعالية.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, BarChart3, Check, ClipboardList, Copy, Loader2, Plus, ScanLine, ShieldCheck, Trash2, Users } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { FEATURE_UNAVAILABLE, copyText, findUserIdByEmail, isMissingFeature, untyped } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useEventPage } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";

interface StaffRow {
  id: string;
  user_id: string;
  role: string;
  created_at: string;
  profile?: { full_name: string | null; email: string | null };
}

// الأدوار ومهام كل دور
const ROLES: Record<string, { label: string; Icon: typeof Users; desc: string; duties: string[] }> = {
  manager: {
    label: "مدير الفعالية",
    Icon: ShieldCheck,
    desc: "يشرف على هذه الفعالية كلها",
    duties: ["إدارة الأيام والبوابات", "تسجيل الدخول والمسح", "قوائم الحضور", "التقارير"],
  },
  checkin: {
    label: "موظف تسجيل دخول",
    Icon: ScanLine,
    desc: "يقف عند بوابة ويسجّل الداخلين",
    duties: ["مسح التذاكر والدعوات عند البوابة"],
  },
  attendance: {
    label: "مشرف حضور",
    Icon: ClipboardList,
    desc: "يتابع من حضر ومن لم يحضر",
    duties: ["قوائم الدخول والخروج ومدة البقاء"],
  },
  reports: {
    label: "محلل تقارير",
    Icon: BarChart3,
    desc: "يتابع أرقام الفعالية",
    duties: ["إحصائيات الفعالية وتقاريرها"],
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALREADY_ADDED = "هذا الموظف مضاف مسبقاً إلى فريق الفعالية";

// العدد مع معدوده بالصيغة الصحيحة: عضو واحد، عضوان، 3 أعضاء، 11 عضواً، 100 عضو
const memberCount = (n: number) => {
  const tens = n % 100;
  if (n === 1) return "عضو واحد";
  if (n === 2) return "عضوان";
  if (tens >= 3 && tens <= 10) return `${formatNumber(n)} أعضاء`;
  if (tens >= 11) return `${formatNumber(n)} عضواً`;
  return `${formatNumber(n)} عضو`;
};

const EventStaff = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const { user } = useAuth();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("checkin");
  const [adding, setAdding] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  // بريد لم نجد له حساباً في نكفيك: نشرح تحته ما المطلوب
  const [noAccountFor, setNoAccountFor] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  // حارس فوري ضد إضافة الموظف مرتين بضغطتين متتاليتين
  const addRunning = useRef(false);

  const load = useCallback(async () => {
    if (!ownedId) return;
    const res = await untyped("event_staff").select("*").eq("event_id", ownedId).order("created_at");
    if (res.error) {
      describeError(res.error);
      if (isMissingFeature(res.error)) setUnavailable(true);
      else setLoadError(true);
      setLoading(false);
      return;
    }
    const rows = (res.data ?? []) as unknown as StaffRow[];
    if (rows.length) {
      const { data: profiles } = await supabase.from("profiles").select("id, full_name, email").in("id", rows.map((r) => r.user_id));
      for (const row of rows) {
        const profile = (profiles ?? []).find((p) => p.id === row.user_id);
        row.profile = profile ? { full_name: profile.full_name, email: profile.email } : undefined;
      }
    }
    setStaff(rows);
    setUnavailable(false);
    setLoadError(false);
    setLoading(false);
  }, [ownedId]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  const nameOf = (s: StaffRow) => s.profile?.full_name?.trim() || s.profile?.email || "موظف";

  const addStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!ownedId || !user || addRunning.current || unavailable) return;
    setNoAccountFor(null);
    if (!EMAIL_RE.test(value)) {
      setEmailError("اكتب بريد الموظف كاملاً، مثل name@example.com");
      emailRef.current?.focus();
      return;
    }
    if (staff.some((s) => s.profile?.email?.toLowerCase() === value.toLowerCase())) {
      setEmailError(ALREADY_ADDED);
      return;
    }
    setEmailError(null);
    addRunning.current = true;
    setAdding(true);
    const { id: userId, error: findError } = await findUserIdByEmail(value);
    if (findError) {
      addRunning.current = false;
      setAdding(false);
      toast.error(isMissingFeature(findError) ? FEATURE_UNAVAILABLE : describeError(findError, "تعذّر البحث عن حساب الموظف. حاول مرة أخرى"));
      return;
    }
    if (!userId) {
      addRunning.current = false;
      setAdding(false);
      setNoAccountFor(value);
      return;
    }
    if (staff.some((s) => s.user_id === userId)) {
      addRunning.current = false;
      setAdding(false);
      setEmailError(ALREADY_ADDED);
      return;
    }
    const { error } = await untyped("event_staff").insert({ event_id: ownedId, user_id: userId, role, created_by: user.id } as never);
    addRunning.current = false;
    setAdding(false);
    if (error) {
      toast.error(isMissingFeature(error) ? FEATURE_UNAVAILABLE : describeError(error, "تعذّرت إضافة الموظف. حاول مرة أخرى"));
      return;
    }
    toast.success(`أُضيف الموظف بدور «${ROLES[role].label}»`);
    setEmail("");
    load();
  };

  const removeStaff = async (s: StaffRow) => {
    const confirmed = await confirmAction({
      title: `إزالة «${nameOf(s)}» من فريق الفعالية؟`,
      description: "يخرج من فريق هذه الفعالية ومن دوره فيها. حسابه في نكفيك لا يتأثر، ويمكنك إضافته مرة أخرى متى شئت.",
      confirmLabel: "إزالة من الفريق",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await untyped("event_staff").delete().eq("id", s.id);
    if (error) {
      toast.error(describeError(error, "تعذّرت إزالة الموظف. حاول مرة أخرى"));
      return;
    }
    setStaff((prev) => prev.filter((x) => x.id !== s.id));
    toast.success("أُزيل الموظف من فريق الفعالية");
  };

  const copyRegisterLink = async () => {
    const link = `${window.location.origin}/register`;
    if (await copyText(link)) toast.success("نُسخ رابط إنشاء الحساب");
    else toast.error(`تعذّر النسخ. الرابط: ${link}`);
  };

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="staff"
      title="فريق الفعالية"
      description="أضف موظفيك في هذه الفعالية وحدّد دور كل واحد منهم"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      skeleton={
        <div className="grid items-start gap-6 xl:grid-cols-3">
          <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft xl:col-span-2" />
          <div className="h-96 animate-pulse rounded-2xl bg-card shadow-soft" />
        </div>
      }
    >
      {() => (
        <>
          {unavailable && (
            <div className="flex items-start gap-3 rounded-2xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
              <AlertTriangle className="mt-0.5 h-5 w-5 flex-none" />
              <p>فريق الفعالية غير مفعّل في حسابك حالياً. تواصل مع الدعم لتفعيله.</p>
            </div>
          )}

          <div className="grid items-start gap-6 xl:grid-cols-3">
            {/* قائمة الفريق */}
            <div className="min-w-0 space-y-4 xl:col-span-2">
              <Panel flush title="أعضاء الفريق" description={staff.length === 0 ? undefined : memberCount(staff.length)}>
                {staff.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="لا يوجد موظفون بعد"
                    description="أضف موظفاً ببريده المسجل في نكفيك، فيظهر هنا مع دوره"
                    action={
                      !unavailable && (
                        <Button variant="soft" onClick={() => emailRef.current?.focus()}><Plus className="h-4 w-4" /> إضافة موظف</Button>
                      )
                    }
                  />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">الموظف</TableHead>
                        <TableHead className="hidden sm:table-cell">الدور</TableHead>
                        <TableHead className="pe-6"><span className="sr-only">إزالة</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {staff.map((s) => {
                        const r = ROLES[s.role] || ROLES.checkin;
                        return (
                          <TableRow key={s.id}>
                            <TableCell className="ps-6">
                              <p className="font-semibold leading-[22px]">{s.profile?.full_name?.trim() || "موظف"}</p>
                              <p className="break-all text-xs leading-[18px] text-muted-foreground">
                                {s.profile?.email ? <bdi dir="ltr">{s.profile.email}</bdi> : "البريد غير متاح"}
                              </p>
                              {/* الجوال: الدور ينزل تحت الاسم */}
                              <p className="mt-1 flex items-center gap-1.5 text-xs sm:hidden"><r.Icon className="h-3.5 w-3.5 text-primary" /> {r.label}</p>
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">
                              <span className="inline-flex items-center gap-2"><r.Icon className="h-4 w-4 text-primary" /> {r.label}</span>
                            </TableCell>
                            <TableCell className="pe-4 text-end sm:pe-6">
                              <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => removeStaff(s)} aria-label={`إزالة ${nameOf(s)} من الفريق`}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </Panel>
              <p className="text-xs leading-5 text-muted-foreground">
                الأدوار هنا تنظّم فريقك وتوضّح مهمة كل موظف. أما دخول الموظف بحسابه الخاص، كتسجيل الحضور عند بوابة، فيُفعَّل من فريق نكفيك،
                فتواصل مع الدعم بعد إضافته. ولأعضاء فريقك في كل الفعاليات افتح{" "}
                <Link to="/dashboard/team" className="font-semibold text-primary hover:underline">إدارة الفريق</Link>.
              </p>
            </div>

            {/* إضافة موظف */}
            <Panel title="إضافة موظف">
              <form onSubmit={addStaff} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="staff-email">بريد الموظف</Label>
                  <Input
                    ref={emailRef}
                    id="staff-email"
                    type="email"
                    inputMode="email"
                    dir="ltr"
                    className="text-end"
                    placeholder="staff@example.com"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailError(null);
                      setNoAccountFor(null);
                    }}
                    disabled={unavailable}
                    aria-invalid={!!emailError}
                  />
                  {emailError ? (
                    <p className="text-xs leading-[18px] text-destructive">{emailError}</p>
                  ) : (
                    <p className="text-xs leading-[18px] text-muted-foreground">البريد الذي سجّل به الموظف حسابه في نكفيك.</p>
                  )}
                  {noAccountFor && (
                    <div className="space-y-2.5 rounded-xl bg-[#FDF3E3] p-3 text-[13px] leading-5 text-[#9A5F12]">
                      <p>
                        لا يوجد حساب في نكفيك بالبريد <bdi dir="ltr" className="break-all font-semibold">{noAccountFor}</bdi>.
                        اطلب من الموظف إنشاء حساب بهذا البريد، ثم أضفه هنا.
                      </p>
                      <Button type="button" variant="outline" className="bg-card text-foreground" onClick={copyRegisterLink}>
                        <Copy className="h-4 w-4" /> نسخ رابط إنشاء الحساب
                      </Button>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>الدور ومهامه</Label>
                  <div className="space-y-2.5">
                    {Object.entries(ROLES).map(([k, r]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={role === k}
                        onClick={() => setRole(k)}
                        className={`block w-full rounded-xl p-3 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                          role === k ? "bg-secondary ring-2 ring-primary" : "bg-muted/50 hover:bg-secondary"
                        }`}
                      >
                        <span className="flex items-center gap-2 text-sm font-semibold">
                          <r.Icon className="h-4 w-4 text-primary" /> {r.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{r.desc}</span>
                        <span className="mt-1.5 block space-y-0.5">
                          {r.duties.map((duty) => (
                            <span key={duty} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Check className="h-3.5 w-3.5 flex-none text-primary" /> {duty}
                            </span>
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <Button type="submit" disabled={adding || unavailable} className="w-full">
                  {adding && <Loader2 className="h-4 w-4 animate-spin" />} إضافة للفريق
                </Button>
              </form>
            </Panel>
          </div>
        </>
      )}
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventStaffPage = () => {
  const { eventId } = useParams();
  return <EventStaff key={eventId} />;
};

export default EventStaffPage;
