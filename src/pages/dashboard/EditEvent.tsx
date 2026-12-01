import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertCircle, CalendarClock, Check, Circle, Eye, Link2, Loader2, Lock, MoreHorizontal, Save, Send as SendIcon, Trash2, XCircle,
} from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EventPageHeader from "@/components/dashboard/EventPageHeader";
import EventScheduleDialog from "@/components/dashboard/EventScheduleDialog";
import CoverDropzone from "@/components/events-admin/CoverDropzone";
import EventLocationFields from "@/components/events-admin/EventLocationFields";
import EventSessionsSection from "@/components/events-admin/EventSessionsSection";
import EventTicketsSection from "@/components/events-admin/EventTicketsSection";
import Field from "@/components/events-admin/Field";
import RejectionNotice from "@/components/events-admin/RejectionNotice";
import Segmented from "@/components/events-admin/Segmented";
import type { TicketBrand } from "@/components/events-admin/TicketFields";
import {
  CATEGORIES, isPastStart, localToIso, normalizeUrl, toLocalInput, validateEventDetails,
} from "@/components/events-admin/eventForm";
import {
  canCancelEvent, canDeleteEvent, canRescheduleEvent, canSubmitForReview, decideSaveStatus, isClosed, isLive, materialChanges,
  type EventKind, type EventStatus, type SaveDecision,
} from "@/components/events-admin/eventSaveRules";
import { focusFirstInvalid } from "@/components/events-admin/focus";
import { eventDay, sortSessions, type SessionRow } from "@/components/events-admin/sessionForm";
import { isFreeEvent, type TicketRow } from "@/components/events-admin/ticketForm";
import { HINT } from "@/components/events-admin/ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { computeEventReadiness, MIN_DESCRIPTION_LENGTH, READINESS_THRESHOLD } from "@/lib/eventHealth";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

// ما نقرؤه من صف الفعالية. `event` في الصفحة هو آخر ما حُفظ في قاعدة البيانات
interface EventRecord {
  id: string;
  organization_id: string;
  title_ar: string;
  title_en: string | null;
  description_ar: string | null;
  category: string | null;
  type: EventKind;
  status: EventStatus;
  start_date: string;
  end_date: string | null;
  registration_deadline: string | null;
  max_attendees: number | null;
  current_attendees_count: number | null;
  is_online: boolean | null;
  online_link: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  cover_image_url: string | null;
  rejection_reason: string | null;
}

interface FormState {
  titleAr: string;
  titleEn: string;
  category: string;
  eventType: EventKind;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  maxAttendees: string;
  isOnline: boolean;
  venueName: string;
  venueAddress: string;
  venueMapUrl: string;
  onlineLink: string;
  descriptionAr: string;
  // الغلاف المحفوظ، ويصبح null إن حذفه المنظم
  coverUrl: string | null;
}

const formOf = (e: EventRecord): FormState => ({
  titleAr: e.title_ar || "",
  titleEn: e.title_en || "",
  category: e.category || "conference",
  eventType: e.type === "private" ? "private" : "public",
  startDate: toLocalInput(e.start_date),
  endDate: toLocalInput(e.end_date),
  registrationDeadline: toLocalInput(e.registration_deadline),
  maxAttendees: e.max_attendees ? String(e.max_attendees) : "",
  isOnline: !!e.is_online,
  venueName: e.venue_name || "",
  venueAddress: e.venue_address || "",
  venueMapUrl: e.venue_map_url || "",
  onlineLink: e.online_link || "",
  descriptionAr: e.description_ar || "",
  coverUrl: e.cover_image_url,
});

// أعمدة الفعالية من النموذج. الحقول التي لا تخص نوع المكان المختار تُفرَّغ
const payloadOf = (form: FormState) => ({
  title_ar: form.titleAr.trim(),
  title_en: form.titleEn.trim() || null,
  description_ar: form.descriptionAr.trim() || null,
  category: form.category,
  type: form.eventType,
  start_date: localToIso(form.startDate),
  end_date: localToIso(form.endDate),
  registration_deadline: localToIso(form.registrationDeadline),
  max_attendees: form.maxAttendees.trim() ? parseInt(form.maxAttendees, 10) : null,
  is_online: form.isOnline,
  online_link: form.isOnline && form.onlineLink.trim() ? normalizeUrl(form.onlineLink) : null,
  venue_name: form.isOnline ? null : form.venueName.trim() || null,
  venue_address: form.isOnline ? null : form.venueAddress.trim() || null,
  venue_map_url: !form.isOnline && form.venueMapUrl.trim() ? normalizeUrl(form.venueMapUrl) : null,
});

const NOTE = "flex items-start gap-3 rounded-2xl p-4 text-sm leading-6";

const EditEvent = () => {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const { hash } = useLocation();

  const [load, setLoad] = useState<"loading" | "error" | "missing" | "ready">("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverBroken, setCoverBroken] = useState(false);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  // عدد المدعوين في الفعالية الخاصة، أو null إن تعذّر عدّهم
  const [guests, setGuests] = useState<number | null>(0);
  const [brand, setBrand] = useState<TicketBrand | null>(null);
  const [saving, setSaving] = useState<null | "save" | "submit">(null);
  const [showErrors, setShowErrors] = useState(false);
  const [schedMode, setSchedMode] = useState<null | "cancel" | "reschedule">(null);
  const formRef = useRef<HTMLDivElement>(null);
  // آخر قيمة محفوظة لعمود is_free، ليُحدَّث حين تتغير أسعار التذاكر
  const savedIsFree = useRef<boolean | null>(null);

  useEffect(() => {
    if (!eventId) return;
    let alive = true;
    setLoad("loading");
    (async () => {
      const [evt, tix, sess] = await Promise.all([
        supabase.from("events").select("*").eq("id", eventId).maybeSingle(),
        supabase.from("tickets").select("*").eq("event_id", eventId).order("created_at", { ascending: true }),
        supabase.from("sessions").select("*").eq("event_id", eventId).order("session_order", { ascending: true }),
      ]);
      if (!alive) return;
      if (evt.error || tix.error || sess.error) {
        // يسجّل التفاصيل التقنية في الكونسول، والمنظم يرى حالة الخطأ مع إعادة المحاولة
        describeError(evt.error || tix.error || sess.error);
        setLoad("error");
        return;
      }
      if (!evt.data) {
        setLoad("missing");
        return;
      }
      const record = evt.data as unknown as EventRecord;
      savedIsFree.current = (evt.data as { is_free?: boolean | null }).is_free ?? null;
      setEvent(record);
      setForm(formOf(record));
      setCoverFile(null);
      setCoverBroken(false);
      setShowErrors(false);
      setTickets((tix.data || []) as unknown as TicketRow[]);
      setSessions(sortSessions((sess.data || []) as unknown as SessionRow[]));
      // مدعوو الفعالية الخاصة يُعدّون بعد لحظة، وحتى ذلك لا يُعرض الحذف
      setGuests(record.type === "private" ? null : 0);
      setLoad("ready");

      // هوية المؤسسة صاحبة الفعالية لمعاينة بطاقة التذكرة ولمسار رفع الملفات.
      // تُقرأ من الفعالية نفسها لأن الأدمن قد يفتح الصفحة وليس له مؤسسة.
      const [org, guestList] = await Promise.all([
        supabase.from("organizations").select("id, name, logo_url, brand_color").eq("id", record.organization_id).maybeSingle(),
        record.type === "private"
          ? supabase.from("event_guests").select("id", { count: "exact", head: true }).eq("event_id", eventId)
          : null,
      ]);
      if (!alive) return;
      setBrand((org.data as TicketBrand | null) ?? { id: record.organization_id });
      if (guestList && !guestList.error) setGuests(guestList.count ?? 0);
    })();
    return () => { alive = false; };
  }, [eventId, reloadKey]);

  // الروابط التي تقصد قسماً بعينه، مثل «زيادة المقاعد» من لوحة التحكم
  useEffect(() => {
    if (load !== "ready" || !hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [load, hash]);

  const dirty = !!event && !!form && (coverFile !== null || JSON.stringify(form) !== JSON.stringify(formOf(event)));

  // تنبيه المتصفح قبل إغلاق الصفحة وفيها تعديلات لم تُحفظ
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const shell = (body: React.ReactNode, actions?: React.ReactNode) => (
    <DashboardLayout>
      <div className="space-y-6">
        <EventPageHeader
          eventId={eventId || ""}
          active="edit"
          title="تفاصيل الفعالية"
          description="بيانات الفعالية وتذاكرها وجلساتها"
          actions={actions}
          // أثناء التحميل يقرأ الترويس اسم الفعالية بنفسه، فلا يظهر اسم فعالية فُتحت قبلها
          event={load === "ready" && event ? { title_ar: event.title_ar, status: event.status, type: event.type } : undefined}
        />
        {body}
      </div>
    </DashboardLayout>
  );

  if (load === "loading") {
    return shell(
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="h-[520px] animate-pulse rounded-2xl bg-card shadow-soft xl:col-span-2" />
        <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />
      </div>,
    );
  }

  if (load === "error") {
    return shell(
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title="تعذّر تحميل الفعالية" onRetry={() => setReloadKey((k) => k + 1)} />
      </div>,
    );
  }

  if (load === "missing" || !event || !form) {
    return shell(
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState
          icon={AlertCircle}
          title="الفعالية غير موجودة"
          description="ربما حُذفت، أو أن الرابط غير صحيح."
          action={<Button asChild variant="soft" size="sm" className="h-10 sm:h-9"><Link to="/dashboard/events">العودة إلى جميع الفعاليات</Link></Button>}
        />
      </div>,
    );
  }

  const patch = (changes: Partial<FormState>) => setForm((current) => (current ? { ...current, ...changes } : current));

  const isPublic = form.eventType === "public";
  const attendees = event.current_attendees_count || 0;
  const soldTickets = tickets.reduce((sum, t) => sum + (t.quantity_sold || 0), 0);
  // من يتأثر بحذف الفعالية أو تغيير موعدها. تعذّر عدّ المدعوين يُعامل كوجودهم
  const hasPeople = attendees > 0 || soldTickets > 0 || guests === null || guests > 0;
  const closed = isClosed(event.status);
  const live = isLive(event.status) && event.type === "public";
  const submittable = canSubmitForReview(event.status, event.type, form.eventType);
  const deletable = canDeleteEvent(event.status, event.type, hasPeople);
  const cancellable = canCancelEvent(event.status, event.type, hasPeople);
  const reschedulable = canRescheduleEvent(event.status, hasPeople);

  const allErrors = validateEventDetails(form, { reviewRules: false, requireDescription: false });
  const errors = showErrors ? allErrors : {};

  // جاهزية الفعالية للمراجعة، محسوبة من قيم النموذج الحالية
  const readiness = computeEventReadiness({
    title: form.titleAr,
    description: form.descriptionAr,
    coverImage: coverFile ? "pending" : form.coverUrl,
    hasLocation: form.isOnline || !!form.venueName.trim(),
    startDate: form.startDate || null,
    ticketsCount: tickets.length,
  });
  const descriptionLength = form.descriptionAr.trim().length;

  // تغيير أسعار التذاكر أو إيقافها قد يجعل الفعالية مجانية أو مدفوعة في صفحات الجمهور
  const handleTicketsChange = async (next: TicketRow[]) => {
    setTickets(next);
    const free = isFreeEvent(next);
    if (free === savedIsFree.current) return;
    const previous = savedIsFree.current;
    savedIsFree.current = free;
    const { error } = await supabase.from("events").update({ is_free: free } as any).eq("id", event.id);
    // يُعاد ضبطها مع الحفظ التالي
    if (error) savedIsFree.current = previous;
  };

  const confirmConsequence = (decision: SaveDecision, changed: string[], mode: "save" | "submit") => {
    if (decision.consequence === "back_to_review") {
      const notes = [
        `غيّرت ${changed.join(" و")}. ستعود الفعالية للمراجعة وتُخفى من الصفحة العامة حتى تُعتمد.`,
        hasPeople && changed.includes("الموعد") ? "لتغيير الموعد دون مراجعة ومع إشعار المسجلين استخدم «إعادة جدولة» من خيارات الفعالية." : "",
        hasPeople && !changed.includes("الموعد") ? "المسجلون لا يصلهم إشعار بهذا التعديل." : "",
      ];
      return confirmAction({
        title: "حفظ التعديلات وإعادة الفعالية للمراجعة؟",
        description: notes.filter(Boolean).join(" "),
        confirmLabel: "حفظ وإعادة للمراجعة",
        cancelLabel: "رجوع",
      });
    }
    if (decision.consequence === "becomes_public") {
      return confirmAction({
        title: "تحويل الفعالية إلى عامة؟",
        description: mode === "submit"
          ? "الفعاليات العامة تمر بمراجعة فريق نكفيك. ستُرسل للمراجعة الآن وتظهر للجمهور بعد اعتمادها."
          : "الفعاليات العامة تمر بمراجعة فريق نكفيك. ستُحفظ كمسودة حتى ترسلها للمراجعة.",
        confirmLabel: mode === "submit" ? "تحويل وإرسال للمراجعة" : "تحويل وحفظ كمسودة",
        cancelLabel: "رجوع",
      });
    }
    return confirmAction({
      title: "تحويل الفعالية إلى خاصة؟",
      description: `الفعالية الخاصة لا تظهر في قائمة الفعاليات العامة ولا تحتاج مراجعة.${hasPeople ? " المسجلون الحاليون يبقون في قائمة الحضور." : ""}`,
      confirmLabel: "تحويل إلى خاصة",
      cancelLabel: "رجوع",
    });
  };

  // save = حفظ فقط، submit = حفظ وإرسال للمراجعة
  const handleSave = async (mode: "save" | "submit") => {
    if (Object.keys(allErrors).length > 0) {
      setShowErrors(true);
      toast.error("صحّح الحقول المعلّمة ثم احفظ");
      focusFirstInvalid(formRef.current);
      return;
    }
    if (mode === "submit" && !readiness.ready) {
      toast.error(`أكمل البيانات قبل الإرسال للمراجعة: ${readiness.missing.map((m) => m.missingLabel).join("، ")}`);
      return;
    }

    const payload = payloadOf(form);
    const changed = materialChanges(event, payload);
    const decision = decideSaveStatus({
      currentStatus: event.status,
      originalType: event.type === "private" ? "private" : "public",
      nextType: form.eventType,
      mode,
      materialChanged: changed.length > 0,
    });
    if (decision.consequence && !(await confirmConsequence(decision, changed, mode))) return;

    setSaving(mode);
    try {
      let coverUrl = form.coverUrl;
      if (coverFile) {
        const ext = coverFile.name.split(".").pop();
        const path = `${event.organization_id}/${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("event-covers").upload(path, coverFile);
        if (uploadError) {
          toast.error(describeError(uploadError, "تعذّر رفع صورة الغلاف، فلم تُحفظ التعديلات. حاول مرة أخرى"));
          return;
        }
        coverUrl = supabase.storage.from("event-covers").getPublicUrl(path).data.publicUrl;
      }

      const isFree = isFreeEvent(tickets);
      const statusChanged = decision.status !== event.status;
      const { error } = await supabase
        .from("events")
        .update({
          ...payload,
          cover_image_url: coverUrl,
          is_free: isFree,
          // الحالة تُرسل حين تتغير فقط، حتى لا يعيد الحفظ حالة قديمة غيّرها المراجع والصفحة مفتوحة
          ...(statusChanged ? { status: decision.status } : {}),
        } as any)
        .eq("id", event.id);
      if (error) throw error;

      savedIsFree.current = isFree;
      const saved: EventRecord = { ...event, ...payload, start_date: payload.start_date || event.start_date, cover_image_url: coverUrl, status: decision.status };
      setEvent(saved);
      setForm(formOf(saved));
      setCoverFile(null);
      setCoverBroken(false);
      setShowErrors(false);

      if (decision.consequence === "back_to_review") toast.success("حُفظت التعديلات وعادت الفعالية للمراجعة");
      else if (decision.consequence === "becomes_private") toast.success("حُفظت التعديلات وأصبحت الفعالية خاصة");
      else if (statusChanged && decision.status === "pending_review") toast.success("حُفظت التعديلات وأُرسلت الفعالية لمراجعة فريق نكفيك");
      else if (decision.consequence === "becomes_public") toast.success("حُفظت الفعالية كمسودة عامة. أرسلها للمراجعة حين تجهز");
      else toast.success("حُفظت التعديلات");
    } catch (e) {
      toast.error(describeError(e, "تعذّر حفظ التعديلات. حاول مرة أخرى"));
    } finally {
      setSaving(null);
    }
  };

  const handleDelete = async () => {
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
    toast.success("حُذفت الفعالية");
    navigate("/dashboard/events");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/events/${event.id}`);
      toast.success(event.status === "published" ? "نُسخ رابط الفعالية" : "نُسخ الرابط. يفتح للزوار بعد نشر الفعالية");
    } catch {
      toast.error("تعذّر النسخ من هذا المتصفح");
    }
  };

  // الخادم يزيح موعد النهاية مع البداية، فنقرأ ما حُفظ فعلاً
  const refreshSchedule = async (change: { status?: string; start_date?: string }) => {
    const { data } = await supabase.from("events").select("status, start_date, end_date").eq("id", event.id).maybeSingle();
    const fresh = { ...change, ...((data as Partial<EventRecord> | null) ?? {}) } as Partial<EventRecord>;
    setEvent((current) => (current ? { ...current, ...fresh } : current));
    setForm((current) =>
      current
        ? {
            ...current,
            startDate: fresh.start_date ? toLocalInput(fresh.start_date) : current.startDate,
            endDate: fresh.end_date !== undefined ? toLocalInput(fresh.end_date) : current.endDate,
          }
        : current,
    );
  };

  const focusCapacity = () => {
    const field = document.getElementById("edit-max-attendees");
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const barNote = !isPublic
    ? "الفعالية الخاصة لا تحتاج مراجعة، وتعديلاتها تُحفظ مباشرة."
    : closed
      ? "تُحفظ التعديلات دون تغيير حالة الفعالية."
      : submittable
        ? `«حفظ التعديلات» ${event.type === "private" ? "يحفظها مسودة عامة" : event.status === "rejected" ? "يبقيها على حالها" : "يبقيها مسودة"}، و«حفظ وإرسال للمراجعة» يقدمها لفريق نكفيك. اكتمال البيانات: ${formatPercent(readiness.score)}`
        : event.status === "pending_review"
          ? "الفعالية قيد المراجعة، وتعديلاتك تصل للمراجعين كما تحفظها."
          : "تعديل العنوان أو الموعد أو المكان أو النوع يعيد الفعالية للمراجعة. بقية التعديلات تُحفظ مباشرة.";

  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link to={`/events/${event.id}`} target="_blank"><Eye className="h-4 w-4" /> عرض</Link>
      </Button>
      {(event.type === "public" || reschedulable || deletable || cancellable) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="خيارات الفعالية"><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {event.type === "public" && (
              <DropdownMenuItem className="min-h-10" onClick={copyLink}><Link2 className="h-4 w-4" /> نسخ رابط الفعالية</DropdownMenuItem>
            )}
            {reschedulable && (
              <DropdownMenuItem className="min-h-10" onClick={() => setSchedMode("reschedule")}><CalendarClock className="h-4 w-4" /> إعادة جدولة</DropdownMenuItem>
            )}
            {(deletable || cancellable) && (event.type === "public" || reschedulable) && <DropdownMenuSeparator />}
            {deletable && (
              <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={handleDelete}>
                <Trash2 className="h-4 w-4" /> حذف الفعالية
              </DropdownMenuItem>
            )}
            {cancellable && (
              <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={() => setSchedMode("cancel")}>
                <XCircle className="h-4 w-4" /> إلغاء الفعالية
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );

  return shell(
    <>
      {event.status === "rejected" && <RejectionNotice reason={event.rejection_reason} />}

      {event.type === "public" && event.status === "pending_review" && (
        <div className={cn(NOTE, "bg-[#FDF3E3] text-[#9A5F12]")}>
          <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
          <p><span className="font-bold">الفعالية قيد مراجعة فريق نكفيك.</span> تستطيع تعديلها الآن، وتصل تعديلاتك للمراجعين كما تحفظها.</p>
        </div>
      )}
      {live && (
        <div className={cn(NOTE, "bg-[#FDF3E3] text-[#9A5F12]")}>
          <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
          <p>
            <span className="font-bold">{event.status === "published" ? "الفعالية منشورة." : "الفعالية معتمدة."}</span> تعديل العنوان أو الموعد أو المكان أو النوع يعيدها للمراجعة ويخفيها من الصفحة العامة حتى تُعتمد. بقية التعديلات تُحفظ مباشرة.
          </p>
        </div>
      )}
      {closed && (
        <div className={cn(NOTE, "bg-card text-muted-foreground shadow-soft")}>
          <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
          <p>
            <span className="font-bold text-foreground">{event.status === "cancelled" ? "الفعالية ملغاة." : "الفعالية منتهية."}</span>{" "}
            تعديل بياناتها لا يغيّر حالتها.{event.status === "cancelled" ? " لإعادتها اختر «إعادة جدولة» من خيارات الفعالية." : ""}
          </p>
        </div>
      )}

      {/* ثلاث مناطق: النموذج، ثم العمود الجانبي (الغلاف والاكتمال) الذي يحفظه الزر نفسه، ثم التذاكر والجلسات.
          على الجوال تتوالى بهذا الترتيب، وعلى الشاشات العريضة يمتد العمود الجانبي بجوار المنطقتين */}
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div ref={formRef} className="min-w-0 xl:col-span-2">
          <Panel title="المعلومات الأساسية" bodyClassName="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="عنوان الفعالية (عربي)" htmlFor="edit-title" required error={errors.titleAr}>
                <Input
                  id="edit-title"
                  value={form.titleAr}
                  onChange={(e) => patch({ titleAr: e.target.value })}
                  aria-invalid={!!errors.titleAr || undefined}
                  aria-describedby="edit-title-message"
                />
              </Field>
              <Field label="عنوان الفعالية (إنجليزي)" htmlFor="edit-title-en">
                <Input id="edit-title-en" value={form.titleEn} onChange={(e) => patch({ titleEn: e.target.value })} dir="ltr" />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="التصنيف" htmlFor="edit-category">
                <Select value={form.category} onValueChange={(category) => patch({ category })}>
                  <SelectTrigger id="edit-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="نوع الفعالية">
                <Segmented
                  label="نوع الفعالية"
                  value={form.eventType}
                  onChange={(v) => patch({ eventType: v === "private" ? "private" : "public" })}
                  options={[{ value: "public", label: "عامة" }, { value: "private", label: "خاصة" }]}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="تاريخ البداية"
                htmlFor="edit-start"
                required
                error={errors.startDate}
                warning={!closed && form.startDate !== toLocalInput(event.start_date) && isPastStart(form.startDate) ? "هذا الموعد مضى. تأكد من التاريخ." : null}
                hint={live && hasPeople ? "لتغيير الموعد مع إشعار المسجلين اختر «إعادة جدولة» من خيارات الفعالية." : undefined}
              >
                <Input
                  id="edit-start"
                  type="datetime-local"
                  dir="ltr"
                  value={form.startDate}
                  onChange={(e) => patch({ startDate: e.target.value })}
                  aria-invalid={!!errors.startDate || undefined}
                  aria-describedby="edit-start-message"
                />
              </Field>
              <Field label="تاريخ النهاية" htmlFor="edit-end" error={errors.endDate}>
                <Input
                  id="edit-end"
                  type="datetime-local"
                  dir="ltr"
                  value={form.endDate}
                  min={form.startDate || undefined}
                  onChange={(e) => patch({ endDate: e.target.value })}
                  aria-invalid={!!errors.endDate || undefined}
                  aria-describedby="edit-end-message"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="آخر موعد للتسجيل"
                htmlFor="edit-deadline"
                error={errors.registrationDeadline}
                hint="يُحفظ مع الفعالية، ولا يُغلق التسجيل تلقائياً عنده بعد."
              >
                <Input
                  id="edit-deadline"
                  type="datetime-local"
                  dir="ltr"
                  value={form.registrationDeadline}
                  onChange={(e) => patch({ registrationDeadline: e.target.value })}
                  aria-invalid={!!errors.registrationDeadline || undefined}
                  aria-describedby="edit-deadline-message"
                />
              </Field>
              <Field
                label="الحد الأقصى للحضور"
                htmlFor="edit-max-attendees"
                error={errors.maxAttendees}
                hint="يتوقف التسجيل عند بلوغه. اتركه فارغاً إن لم يكن للحضور حد."
              >
                <Input
                  id="edit-max-attendees"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  dir="ltr"
                  placeholder="100"
                  value={form.maxAttendees}
                  onChange={(e) => patch({ maxAttendees: e.target.value })}
                  aria-invalid={!!errors.maxAttendees || undefined}
                  aria-describedby="edit-max-attendees-message"
                />
              </Field>
            </div>

            <EventLocationFields idPrefix="edit" value={form} onChange={patch} errors={errors} />

            <Field
              label="الوصف"
              htmlFor="edit-description"
              hint={isPublic && descriptionLength < MIN_DESCRIPTION_LENGTH ? `المراجعة تتطلب ${MIN_DESCRIPTION_LENGTH} حرفاً على الأقل. كتبت ${descriptionLength}` : undefined}
            >
              <Textarea
                id="edit-description"
                rows={5}
                placeholder="عرّف الزوار بالفعالية: موضوعها، لمن هي، وما الذي ينتظرهم"
                value={form.descriptionAr}
                onChange={(e) => patch({ descriptionAr: e.target.value })}
                aria-describedby="edit-description-message"
              />
            </Field>
          </Panel>
        </div>

        <div className="min-w-0 space-y-6 xl:row-span-2">
          <Panel title="صورة الغلاف" bodyClassName="space-y-3">
            {form.coverUrl && !coverFile && (
              <div className="relative">
                {coverBroken ? (
                  <div className="grid h-36 place-items-center rounded-xl bg-muted px-4 text-center text-xs text-muted-foreground">تعذّر عرض الصورة الحالية</div>
                ) : (
                  <img src={form.coverUrl} alt="صورة الغلاف الحالية" className="w-full rounded-xl" onError={() => setCoverBroken(true)} />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="absolute end-2 top-2 text-destructive hover:text-destructive"
                  onClick={() => patch({ coverUrl: null })}
                  title="حذف صورة الغلاف"
                  aria-label="حذف صورة الغلاف"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
            <CoverDropzone id="edit-cover" file={coverFile} onFile={setCoverFile} prompt={form.coverUrl ? "اسحب صورة جديدة هنا أو اضغط للاختيار" : undefined} compact />
            {coverFile && (
              <Button type="button" variant="ghost" size="sm" className="h-10 text-destructive hover:text-destructive sm:h-9" onClick={() => setCoverFile(null)}>
                <Trash2 className="h-3.5 w-3.5" /> إلغاء الصورة المختارة
              </Button>
            )}
            {!form.coverUrl && !coverFile && event.cover_image_url && (
              <p className={HINT}>أزلت صورة الغلاف. احفظ التعديلات لتأكيد الحذف، أو اختر صورة جديدة.</p>
            )}
          </Panel>

          {isPublic && (
            <Panel title="اكتمال البيانات" actions={<span className="text-sm font-bold leading-6">{formatPercent(readiness.score)}</span>}>
              <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${readiness.score}%` }} />
              </div>
              <ul className="space-y-2 text-[13px] leading-5">
                {readiness.items.map((item) => (
                  <li key={item.key} className={cn("flex items-start gap-2", !item.done && "text-muted-foreground")}>
                    {item.done
                      ? <Check className="mt-0.5 h-4 w-4 flex-none text-primary" strokeWidth={2.6} />
                      : <Circle className="mt-0.5 h-4 w-4 flex-none opacity-40" />}
                    {item.done ? item.label : item.missingLabel}
                  </li>
                ))}
              </ul>
              {submittable && (
                <p className={cn(HINT, "mt-3")}>الإرسال للمراجعة يتطلب {formatPercent(READINESS_THRESHOLD)} على الأقل.</p>
              )}
            </Panel>
          )}
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-2">
          <div id="tickets" className="scroll-mt-28">
            <EventTicketsSection
              eventId={event.id}
              tickets={tickets}
              onTicketsChange={handleTicketsChange}
              brand={brand}
              maxAttendees={event.max_attendees}
              attendees={attendees}
              onEditCapacity={focusCapacity}
            />
          </div>

          <div id="sessions" className="scroll-mt-28">
            <EventSessionsSection eventId={event.id} sessions={sessions} onSessionsChange={setSessions} day={eventDay(event.start_date)} />
          </div>
        </div>
      </div>

      <div data-sticky-actions className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-card p-3 shadow-soft-lg sm:bottom-4 sm:p-4">
        <p className={cn("min-w-0 flex-1 basis-64 text-xs leading-5", dirty ? "font-semibold text-[#9A5F12]" : "hidden text-muted-foreground sm:block")}>
          {dirty ? "لديك تعديلات لم تُحفظ في بيانات الفعالية." : barNote}
        </p>
        <div className="flex w-full gap-2.5 sm:w-auto">
          {submittable && (
            <Button onClick={() => handleSave("submit")} disabled={!!saving} className="min-w-0 flex-1 sm:flex-none">
              {saving === "submit" ? <Loader2 className="h-4 w-4 animate-spin" /> : readiness.ready ? <SendIcon className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              <span className="sm:hidden">إرسال للمراجعة</span>
              <span className="hidden sm:inline">حفظ وإرسال للمراجعة</span>
            </Button>
          )}
          <Button onClick={() => handleSave("save")} disabled={!!saving} variant={submittable ? "outline" : "default"} className="min-w-0 flex-1 sm:flex-none">
            {saving === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {/* بجوار زر الإرسال يُختصر النص على الجوال حتى يتسع الزران */}
            {submittable ? (
              <>
                <span className="sm:hidden">حفظ</span>
                <span className="hidden sm:inline">حفظ التعديلات</span>
              </>
            ) : (
              "حفظ التعديلات"
            )}
          </Button>
        </div>
      </div>

      <EventScheduleDialog
        event={schedMode ? { id: event.id, title_ar: event.title_ar, start_date: event.start_date, status: event.status, type: event.type } : null}
        initialMode={schedMode ?? undefined}
        onOpenChange={(open) => { if (!open) setSchedMode(null); }}
        onDone={refreshSchedule}
      />
    </>,
    actions,
  );
};

export default EditEvent;
