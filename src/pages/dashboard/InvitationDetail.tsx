import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, Bell, Calendar, CalendarClock, CalendarDays, CheckCircle2, Eye, ExternalLink, MapPin, MoreHorizontal, Palette, PauseCircle, Pencil, PlayCircle, Sparkles, Trash2, XCircle } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import StatusBadge from "@/components/app/StatusBadge";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import InvitationScheduleDialog from "@/components/dashboard/InvitationScheduleDialog";
import AddGuestsDialog, { type AddGuestsMode } from "@/components/invitations/AddGuestsDialog";
import AttendancePanel from "@/components/invitations/AttendancePanel";
import DaysGatesDialog from "@/components/invitations/DaysGatesDialog";
import GuestsPanel from "@/components/invitations/GuestsPanel";
import InvitationCardPreview from "@/components/invitations/InvitationCardPreview";
import InvitationOverview from "@/components/invitations/InvitationOverview";
import JourneySteps from "@/components/invitations/JourneySteps";
import SendQueueDialog from "@/components/invitations/SendQueueDialog";
import { logMessage } from "@/components/notifications/messaging";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAll";
import { daysLeftLabel, formatDateTime, formatNumber } from "@/lib/format";
import {
  COVER_TONES, categoryOf, guestCount, invStatus, inviteUrl, isCancelled, isEnded, isReached, isWaiting, journeyOf, statsOfGuests,
  type Guest, type Inv, type MessageKind, type NextAction,
} from "@/lib/invitations";

type Tab = "overview" | "guests" | "attendance";
const TABS: Tab[] = ["overview", "guests", "attendance"];
const REFRESH_MS = 45000;

/** صفحة المناسبة الواحدة: كل ما يخصها في مكان واحد بدل نوافذ متراكبة فوق القائمة */
const InvitationDetail = () => {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { isSuperAdmin, user } = useAuth();
  const { effectiveOrganization } = useEffectiveUser();

  const [inv, setInv] = useState<Inv | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");

  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddGuestsMode>("write");
  const [queue, setQueue] = useState<MessageKind | null>(null);
  const [daysOpen, setDaysOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const tab: Tab = TABS.includes(params.get("tab") as Tab) ? (params.get("tab") as Tab) : "overview";
  const justCreated = params.get("created") === "1";
  // تحديثان متتاليان لعنوان الصفحة يلغي ثانيهما الأول، فكل تغيير يمر من هنا مرة واحدة
  const updateParams = (change: (p: URLSearchParams) => void) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      change(p);
      return p;
    }, { replace: true });
  const setTab = (next: Tab, keepWelcome = true) =>
    updateParams((p) => {
      if (next === "overview") p.delete("tab");
      else p.set("tab", next);
      if (!keepWelcome) p.delete("created");
    });

  const loadGuests = useCallback(async () => {
    try {
      const rows = await fetchAllRows<Guest>((from, to) =>
        supabase.from("private_invitation_guests").select("*").eq("invitation_id", id).order("created_at", { ascending: false }).order("id").range(from, to) as any,
      );
      setGuests(rows);
    } catch {
      // تعذّر التحديث: تبقى القائمة المعروضة كما هي
    }
  }, [id]);

  const load = useCallback(async () => {
    setState("loading");
    const { data, error } = await supabase.from("private_invitations").select("*").eq("id", id).maybeSingle();
    if (error) return setState("error");
    if (!data) return setState("missing");
    setInv(data as unknown as Inv);
    await loadGuests();
    setState("ready");
  }, [id, loadGuests]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (inv?.title) document.title = `${inv.title} | نكفيك`;
  }, [inv?.title]);

  // الردود تصل والصفحة مفتوحة: تحديث هادئ ما دام التبويب ظاهراً
  useEffect(() => {
    if (state !== "ready") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") loadGuests();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [state, loadGuests]);

  // القادم من زر «الخطوة التالية» في القائمة يجد إجراءه مفتوحاً: ?do=add|send|remind
  const intent = params.get("do");
  useEffect(() => {
    if (state !== "ready" || !intent) return;
    if (intent === "add") { setAddMode("write"); setAddOpen(true); }
    else if (intent === "send") setQueue("invite");
    else if (intent === "remind") setQueue("remind");
    updateParams((p) => p.delete("do"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, intent]);

  const stats = useMemo(() => statsOfGuests(guests), [guests]);
  const journey = useMemo(() => (inv ? journeyOf(inv, stats) : null), [inv, stats]);

  const queueGuests = useMemo(() => {
    if (queue === "invite") return guests.filter((g) => !isReached(g));
    if (queue === "remind") return guests.filter((g) => isWaiting(g) && isReached(g));
    if (queue === "thanks") return guests.filter((g) => g.checked_in_at);
    if (queue === "notice") return guests.filter((g) => isReached(g));
    return [];
  }, [queue, guests]);

  // حساب آخر لا يملك هذه المناسبة (الخادم يمنعه أصلاً، وهذا للوضع التجريبي)
  const foreign = !!inv && !isSuperAdmin && !!effectiveOrganization && inv.organization_id !== effectiveOrganization.id;

  if (state === "loading") {
    return (
      <DashboardLayout>
        <div className="space-y-5">
          <div className="h-16 w-72 max-w-full animate-pulse rounded-xl bg-card shadow-soft" />
          <div className="h-40 animate-pulse rounded-2xl bg-card shadow-soft" />
          <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-card shadow-soft" />)}</div>
        </div>
      </DashboardLayout>
    );
  }

  if (state === "error") {
    return (
      <DashboardLayout>
        <div className="rounded-2xl bg-card shadow-soft"><ErrorState onRetry={load} /></div>
      </DashboardLayout>
    );
  }

  if (state === "missing" || !inv || !journey || foreign) {
    return (
      <DashboardLayout>
        <div className="rounded-2xl bg-card shadow-soft">
          <EmptyState
            icon={Calendar}
            title="المناسبة غير موجودة"
            description="قد تكون حُذفت، أو أن الرابط غير صحيح"
            action={<Button asChild variant="outline"><Link to="/dashboard/invitations"><ArrowRight className="h-4 w-4" /> كل المناسبات</Link></Button>}
          />
        </div>
      </DashboardLayout>
    );
  }

  const category = categoryOf(inv);
  const [coverBg, coverFg] = COVER_TONES[inv.category] ?? COVER_TONES.other;
  const status = invStatus(inv, stats);
  const ended = isEnded(inv);
  const cancelled = isCancelled(inv);
  const editPath = `/dashboard/invitations/${inv.id}/edit`;
  const reached = guests.filter((g) => isReached(g)).length;

  const markSent = (g: Guest, message?: string) => {
    // كل محادثة واتساب فُتحت تُقيَّد في سجل الرسائل (صفحة الإشعارات)
    if (user && message && g.guest_phone) logMessage({ userId: user.id, phone: g.guest_phone, name: g.guest_name, message, status: "sent", manual: true });
    // الشكر والإبلاغ لا يغيّران حالة الدعوة
    if (queue === "thanks" || queue === "notice") return;
    const now = new Date().toISOString();
    const nextStatus = g.rsvp_status === "pending" ? "invited" : g.rsvp_status;
    setGuests((prev) => prev.map((x) => (x.id === g.id ? { ...x, invite_sent_at: now, rsvp_status: nextStatus } : x)));
    supabase.from("private_invitation_guests").update({ invite_sent_at: now, rsvp_status: nextStatus } as any).eq("id", g.id).then(() => {});
  };

  const openAdd = (mode: AddGuestsMode = "write") => {
    setAddMode(mode);
    setAddOpen(true);
  };

  const runNext = (action: NextAction) => {
    if (action === "add-guests") openAdd();
    else if (action === "send") setQueue("invite");
    else if (action === "remind") setQueue("remind");
    else if (action === "check-in") navigate(`/dashboard/check-in?inv=${inv.id}`);
    else if (action === "attendance") setTab("attendance");
    else if (action === "guests") setTab("guests");
  };

  const toggleStatus = async () => {
    const next = inv.status === "active" ? "draft" : "active";
    if (next === "draft" && !(await confirmAction({ title: "إيقاف المناسبة مؤقتاً؟", description: "تختفي من شاشة تسجيل الحضور حتى تعيد تفعيلها. روابط المدعوين تبقى تعمل.", confirmLabel: "إيقاف مؤقت" }))) return;
    const { error } = await supabase.from("private_invitations").update({ status: next }).eq("id", inv.id);
    if (error) return toast.error("تعذّر تغيير حالة المناسبة");
    setInv({ ...inv, status: next });
    toast.success(next === "active" ? "المناسبة مفعّلة" : "أُوقفت المناسبة مؤقتاً");
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: `حذف «${inv.title}»؟`,
      description: stats.total ? `يُحذف معها ${guestCount(stats.total)} وتتعطل روابط دعواتهم. لا يمكن التراجع.` : "لا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف المناسبة",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("private_invitations").delete().eq("id", inv.id);
    if (error) return toast.error("تعذّر حذف المناسبة");
    toast.success("حُذفت المناسبة");
    navigate("/dashboard/invitations");
  };

  const dismissCreated = () => updateParams((p) => p.delete("created"));

  return (
    <DashboardLayout>
      <div className="space-y-5 sm:space-y-6">
        <div className="space-y-3">
          <Link to="/dashboard/invitations" className="relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold leading-5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowRight className="h-4 w-4" /> كل المناسبات
          </Link>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <span className="grid h-12 w-12 flex-none place-items-center rounded-xl" style={{ background: coverBg, color: coverFg }}>
                <category.Icon className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h1 className="text-2xl font-bold leading-[34px]">{inv.title}</h1>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4 flex-none opacity-70" /> {formatDateTime(inv.event_date)}{!ended && `، ${daysLeftLabel(inv.event_date)}`}</span>
                  {(inv.venue_name || inv.venue_address) && (
                    <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin className="h-4 w-4 flex-none opacity-70" /> <span className="truncate">{[inv.venue_name, inv.venue_address].filter(Boolean).join("، ")}</span></span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setPreviewOpen(true)}><Eye className="h-4 w-4" /> معاينة الدعوة</Button>
              <Button variant="outline" className="flex-1 sm:flex-none" asChild><Link to={editPath}><Pencil className="h-4 w-4" /> تعديل</Link></Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="outline" className="flex-none" aria-label="إجراءات أخرى"><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem asChild><Link to={`${editPath}?step=design`}><Palette className="h-4 w-4" /> تصميم البطاقة</Link></DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setDaysOpen(true)}><CalendarDays className="h-4 w-4" /> الأيام والبوابات</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {!cancelled && !ended && (
                    <DropdownMenuItem onClick={toggleStatus}>
                      {inv.status === "active" ? <PauseCircle className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />} {inv.status === "active" ? "إيقاف مؤقت" : "تفعيل المناسبة"}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setSchedOpen(true)}><CalendarClock className="h-4 w-4" /> {cancelled ? "إعادة جدولة" : "تأجيل أو إلغاء"}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={remove}><Trash2 className="h-4 w-4" /> حذف المناسبة</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>

        {justCreated && (
          <div className="flex items-start gap-3 rounded-2xl bg-[#E8F5EE] px-5 py-4 text-[#0E7A4F]">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none" />
            <div className="min-w-0 flex-1 text-sm leading-6">
              <p className="font-bold">مناسبتك جاهزة</p>
              <p>بقي أن تضيف المدعوين وترسل لهم دعواتهم. الخطوات أدناه ترشدك واحدة واحدة.</p>
            </div>
            <button type="button" onClick={dismissCreated} className="rounded-md text-[13px] font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current">إخفاء</button>
          </div>
        )}

        {cancelled && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#FBECEA] px-5 py-4 text-[#B42F24]">
            <XCircle className="h-5 w-5 flex-none" />
            <div className="min-w-0 flex-1 text-sm leading-6">
              <p className="font-bold">أُلغيت هذه المناسبة</p>
              <p className="text-[#B42F24]/90">{inv.cancel_reason ? `السبب: ${inv.cancel_reason}. ` : ""}من يفتح رابط دعوته يرى الاعتذار.</p>
            </div>
            {reached > 0 && <Button variant="outline" size="sm" onClick={() => setQueue("notice")}><Bell className="h-4 w-4" /> أبلغ المدعوين ({formatNumber(reached)})</Button>}
          </div>
        )}

        {!cancelled && !ended && inv.status === "draft" && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#FDF3E3] px-5 py-4 text-[#9A5F12]">
            <PauseCircle className="h-5 w-5 flex-none" />
            <p className="min-w-0 flex-1 text-sm leading-6"><b>المناسبة موقوفة.</b> لن تظهر في شاشة تسجيل الحضور حتى تفعّلها.</p>
            <Button variant="outline" size="sm" onClick={toggleStatus}><PlayCircle className="h-4 w-4" /> تفعيل</Button>
          </div>
        )}

        {!cancelled && inv.rescheduled_from && !ended && reached > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card px-5 py-4 shadow-soft">
            <CalendarClock className="h-5 w-5 flex-none text-primary" />
            <p className="min-w-0 flex-1 text-sm leading-6 text-muted-foreground"><b className="text-foreground">تغيّر الموعد.</b> فُتح تأكيد الحضور من جديد لكل المدعوين على الموعد الجديد.</p>
            <Button variant="soft" size="sm" onClick={() => setQueue("notice")}><Bell className="h-4 w-4" /> أبلغهم بالموعد الجديد</Button>
          </div>
        )}

        {/* المناسبة الملغاة تكفيها رايتها: لا خطوات تالية */}
        {!cancelled && <JourneySteps journey={journey} onNext={() => runNext(journey.next.action)} />}

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="overview" className="flex-1 sm:flex-none">نظرة عامة</TabsTrigger>
            <TabsTrigger value="guests" className="flex-1 gap-1.5 sm:flex-none">
              المدعوون <span className="text-xs font-normal text-muted-foreground">{formatNumber(stats.total)}</span>
            </TabsTrigger>
            <TabsTrigger value="attendance" className="flex-1 sm:flex-none">الحضور</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "overview" && (
          <InvitationOverview inv={inv} guests={guests} stats={stats} onShowGuests={() => setTab("guests")} onAddGuests={openAdd} onPreview={() => setPreviewOpen(true)} />
        )}
        {tab === "guests" && (
          <GuestsPanel inv={inv} guests={guests} stats={stats} onAdd={() => openAdd()} onSendQueue={setQueue} onChanged={loadGuests} onSent={markSent} />
        )}
        {tab === "attendance" && (
          <AttendancePanel inv={inv} guests={guests} onOpenCheckIn={() => navigate(`/dashboard/check-in?inv=${inv.id}`)} onThanks={() => setQueue("thanks")} />
        )}
      </div>

      <AddGuestsDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        invitationId={inv.id}
        organizationId={inv.organization_id}
        existing={guests}
        initialMode={addMode}
        onAdded={(count) => { if (count) { loadGuests(); setTab("guests", false); } }}
      />
      <SendQueueDialog open={queue !== null} onOpenChange={(o) => { if (!o) { setQueue(null); loadGuests(); } }} inv={inv} guests={queueGuests} kind={queue ?? "invite"} onSent={markSent} />
      <DaysGatesDialog inv={daysOpen ? inv : null} onOpenChange={(o) => !o && setDaysOpen(false)} />
      <InvitationScheduleDialog
        inv={schedOpen ? inv : null}
        onOpenChange={(o) => !o && setSchedOpen(false)}
        onDone={(patch) => { setInv({ ...inv, ...(patch as Partial<Inv>) }); loadGuests(); }}
      />

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent dir="rtl" className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none">
          <DialogHeader className="px-6 pb-4 pe-12 pt-6 text-start">
            <DialogTitle>معاينة الدعوة</DialogTitle>
            <DialogDescription>البطاقة التي تظهر أعلى صفحة كل مدعو، وعليها اسمه.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
            <div className="mx-auto max-w-[300px]"><InvitationCardPreview inv={inv} guestName={guests[0]?.guest_name || "اسم المدعو"} className="!shadow-soft" /></div>
            {guests[0] ? (
              <Button asChild variant="soft" className="w-full">
                <a href={inviteUrl(guests[0].token)} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> افتح صفحة الدعوة كما يراها {guests[0].guest_name}</a>
              </Button>
            ) : (
              <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-[13px] leading-5 text-muted-foreground">
                <Sparkles className="mt-0.5 h-4 w-4 flex-none" /> بعد إضافة أول مدعو تقدر تفتح صفحة دعوته كاملة: التفاصيل، الموقع، وزرّا التأكيد والاعتذار.
              </p>
            )}
            <Button asChild variant="outline" className="w-full"><Link to={`${editPath}?step=design`}><Palette className="h-4 w-4" /> تعديل التصميم</Link></Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default InvitationDetail;
