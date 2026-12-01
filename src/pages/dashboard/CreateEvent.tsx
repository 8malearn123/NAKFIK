import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, ArrowRight, Building2, Check, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import CoverDropzone from "@/components/events-admin/CoverDropzone";
import EventLocationFields from "@/components/events-admin/EventLocationFields";
import Field from "@/components/events-admin/Field";
import Segmented from "@/components/events-admin/Segmented";
import SessionFields from "@/components/events-admin/SessionFields";
import TicketFields, { type TicketPatch } from "@/components/events-admin/TicketFields";
import {
  CATEGORIES, categoryLabel, isPastStart, localToIso, normalizeUrl, validateEventDetails,
  type EventDetailsErrors,
} from "@/components/events-admin/eventForm";
import { focusFirstInvalid } from "@/components/events-admin/focus";
import {
  emptySession, eventDay, isSessionBlank, sessionPayload, sortSessions, validateSession,
  type SessionDraft, type SessionErrors,
} from "@/components/events-admin/sessionForm";
import {
  emptyTicket, ticketPayload, ticketPrice, validateTicket,
  type TicketDraft, type TicketErrors,
} from "@/components/events-admin/ticketForm";
import { useOrganizerOrg, type OrganizerOrg } from "@/components/events-admin/useOrganizerOrg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { computeEventReadiness, MIN_DESCRIPTION_LENGTH } from "@/lib/eventHealth";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { getMissingOrgFields } from "@/lib/orgCompleteness";
import { cn } from "@/lib/utils";

const STEPS = [
  "المعلومات الأساسية",
  "الوصف والصورة",
  "الجلسات والمتحدثين",
  "التذاكر",
  "الإعدادات",
  "مراجعة وإرسال",
];
const LAST_STEP = STEPS.length - 1;

interface WizardForm {
  titleAr: string;
  titleEn: string;
  category: string;
  eventType: "public" | "private";
  startDate: string;
  endDate: string;
  isOnline: boolean;
  venueName: string;
  venueAddress: string;
  venueMapUrl: string;
  onlineLink: string;
  descriptionAr: string;
  sessions: SessionDraft[];
  tickets: TicketDraft[];
  registrationDeadline: string;
  maxAttendees: string;
}

const emptyForm = (): WizardForm => ({
  titleAr: "",
  titleEn: "",
  category: "conference",
  eventType: "public",
  startDate: "",
  endDate: "",
  isOnline: false,
  venueName: "",
  venueAddress: "",
  venueMapUrl: "",
  onlineLink: "",
  descriptionAr: "",
  sessions: [emptySession()],
  tickets: [emptyTicket({ nameAr: "تذكرة عامة", tierLabel: "ضيف", price: "0", quantity: "100" })],
  registrationDeadline: "",
  maxAttendees: "100",
});

/* ===== حفظ ما كُتب في المعالج حتى لا يضيع بتحديث الصفحة أو مغادرتها ===== */

interface StoredDraft {
  step: number;
  form: WizardForm;
  // صورة الغلاف ملف لا يُحفظ، فنذكّر المنظم باختيارها من جديد
  hadCover: boolean;
}

// لكل مؤسسة مسودتها، فلا تظهر مسودة منظم لمنظم آخر يتصفحه الأدمن
const draftKey = (organizationId: string) => `nakfeek-create-event:${organizationId}`;

const readDraft = (key: string): StoredDraft | null => {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) || "null");
    if (!stored?.form || !Array.isArray(stored.form.sessions) || !Array.isArray(stored.form.tickets) || stored.form.tickets.length === 0) return null;
    return {
      step: Math.min(Math.max(Number(stored.step) || 0, 0), LAST_STEP),
      form: { ...emptyForm(), ...stored.form },
      hadCover: !!stored.hadCover,
    };
  } catch {
    return null;
  }
};

const writeDraft = (key: string, draft: StoredDraft) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // التخزين محجوب أو ممتلئ: يبقى ما كُتب في الصفحة المفتوحة فقط
  }
};

const clearDraft = (key: string) => {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // لا شيء محفوظ لنزيله
  }
};

const pick = <K extends keyof EventDetailsErrors>(errors: EventDetailsErrors, keys: K[]) =>
  Object.fromEntries(keys.filter((k) => errors[k]).map((k) => [k, errors[k]])) as Pick<EventDetailsErrors, K>;

const hasAny = (errors: object) => Object.keys(errors).length > 0;

const CARD = "rounded-xl bg-muted/50";

/* ===== المعالج ===== */

const CreateEventWizard = ({ organization, userId }: { organization: OrganizerOrg; userId: string | null }) => {
  const navigate = useNavigate();
  const storageKey = draftKey(organization.id);
  const [restored] = useState(() => readDraft(storageKey));
  const [form, setForm] = useState<WizardForm>(() => restored?.form ?? emptyForm());
  const [step, setStep] = useState(() => restored?.step ?? 0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [resumeNotice, setResumeNotice] = useState(!!restored);
  // الخطوات التي حاول المنظم تجاوزها: أخطاؤها تظهر بعد المحاولة لا قبلها
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  // يصبح صحيحاً مع أول تعديل، فلا تُحفظ مسودة لمعالج لم يُكتب فيه شيء
  const dirty = useRef(!!restored);
  const topRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (!dirty.current) return;
    writeDraft(storageKey, { step, form, hadCover: !!coverFile });
  }, [storageKey, step, form, coverFile]);

  // كل خطوة تبدأ من أعلاها
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  const update = (changes: Partial<WizardForm>) => {
    dirty.current = true;
    setForm((current) => ({ ...current, ...changes }));
  };
  const updateSession = (id: string, changes: Partial<SessionDraft>) => {
    dirty.current = true;
    setForm((current) => ({ ...current, sessions: current.sessions.map((s) => (s.id === id ? { ...s, ...changes } : s)) }));
  };
  const updateTicket = (id: string, patch: TicketPatch) => {
    dirty.current = true;
    setForm((current) => ({
      ...current,
      tickets: current.tickets.map((t) => (t.id === id ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)),
    }));
  };
  const chooseCover = (file: File) => {
    dirty.current = true;
    setCoverFile(file);
  };

  const isPublic = form.eventType === "public";

  // الفعالية العامة تُنشأ مستوفية لقواعد المراجعة (المكان وطول الوصف)، والوصف إلزامي للنوعين
  const detailErrors = validateEventDetails(form, { reviewRules: isPublic, requireDescription: true });
  const coverError = coverFile ? null : "اختر صورة الغلاف";
  // الجلسات اختيارية: البطاقة الفارغة تُتجاهل، وما كُتب فيه شيء يُتحقق منه
  const sessionErrors: Record<string, SessionErrors> = Object.fromEntries(
    form.sessions.filter((s) => !isSessionBlank(s)).map((s) => [s.id, validateSession(s)]),
  );
  const ticketErrors: Record<string, TicketErrors> = Object.fromEntries(form.tickets.map((t) => [t.id, validateTicket(t)]));

  const basicsErrors = pick(detailErrors, ["titleAr", "startDate", "endDate", "venueName", "venueMapUrl", "onlineLink"]);
  const settingsErrors = pick(detailErrors, ["registrationDeadline", "maxAttendees"]);
  const stepInvalid = [
    hasAny(basicsErrors),
    !!detailErrors.descriptionAr || !!coverError,
    Object.values(sessionErrors).some(hasAny),
    Object.values(ticketErrors).some(hasAny),
    hasAny(settingsErrors),
    false,
  ];

  const readiness = computeEventReadiness({
    title: form.titleAr,
    description: form.descriptionAr,
    coverImage: coverFile ? "pending" : null,
    hasLocation: form.isOnline || !!form.venueName.trim(),
    startDate: form.startDate || null,
    ticketsCount: form.tickets.filter((t) => t.nameAr.trim()).length,
  });
  const sendsToReview = isPublic && readiness.ready;

  const goNext = () => {
    if (stepInvalid[step]) {
      setShown((current) => ({ ...current, [step]: true }));
      focusFirstInvalid(stepRef.current);
      return;
    }
    setStep(step + 1);
  };

  const startOver = async () => {
    const ok = await confirmAction({
      title: "البدء من جديد؟",
      description: "يُمسح كل ما أدخلته في هذه الفعالية.",
      confirmLabel: "مسح والبدء من جديد",
      destructive: true,
    });
    if (!ok) return;
    clearDraft(storageKey);
    dirty.current = false;
    setForm(emptyForm());
    setCoverFile(null);
    setShown({});
    setResumeNotice(false);
    setStep(0);
  };

  const handleSubmit = async () => {
    if (!userId) {
      toast.error("انتهت جلستك. سجّل الدخول من جديد ثم أعد المحاولة");
      return;
    }
    const firstInvalid = stepInvalid.findIndex(Boolean);
    if (firstInvalid !== -1 || !coverFile) {
      const target = firstInvalid === -1 ? 1 : firstInvalid;
      setShown((current) => ({ ...current, [target]: true }));
      setStep(target);
      toast.error(`أكمل خطوة «${STEPS[target]}» قبل إنشاء الفعالية`);
      focusFirstInvalid(stepRef.current);
      return;
    }

    setSubmitting(true);
    try {
      const ext = coverFile.name.split(".").pop();
      const path = `${organization.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("event-covers").upload(path, coverFile);
      if (uploadError) {
        toast.error(describeError(uploadError, "تعذّر رفع صورة الغلاف، فلم تُنشأ الفعالية. حاول مرة أخرى"));
        return;
      }
      const coverUrl = supabase.storage.from("event-covers").getPublicUrl(path).data.publicUrl;

      // العامة تُنشأ مسودة، وتُرسل للمراجعة بعد أن تُحفظ تذاكرها. الخاصة لا تمر بالمراجعة
      const { data: created, error: eventError } = await supabase
        .from("events")
        .insert({
          organization_id: organization.id,
          title_ar: form.titleAr.trim(),
          title_en: form.titleEn.trim() || null,
          description_ar: form.descriptionAr.trim() || null,
          type: form.eventType,
          status: isPublic ? "draft" : "published",
          category: form.category,
          cover_image_url: coverUrl,
          is_online: form.isOnline,
          online_link: form.isOnline && form.onlineLink.trim() ? normalizeUrl(form.onlineLink) : null,
          venue_name: form.isOnline ? null : form.venueName.trim() || null,
          venue_address: form.isOnline ? null : form.venueAddress.trim() || null,
          venue_map_url: !form.isOnline && form.venueMapUrl.trim() ? normalizeUrl(form.venueMapUrl) : null,
          start_date: localToIso(form.startDate),
          end_date: localToIso(form.endDate),
          registration_deadline: localToIso(form.registrationDeadline),
          max_attendees: form.maxAttendees.trim() ? parseInt(form.maxAttendees, 10) : null,
          is_free: form.tickets.every((t) => ticketPrice(t) === 0),
          current_attendees_count: 0,
          created_by: userId,
        } as any)
        .select("id")
        .single();
      if (eventError || !created) throw eventError ?? new Error("EVENT_NOT_CREATED");
      const eventId = (created as { id: string }).id;

      // الجلسات بترتيب وقتها، كما تظهر في صفحة الفعالية
      const sessionRows = sortSessions(
        form.sessions.filter((s) => !isSessionBlank(s)).map((s) => sessionPayload(s, eventDay(form.startDate))),
      ).map((row, index) => ({ ...row, event_id: eventId, session_order: index }));
      let sessionsFailed = false;
      if (sessionRows.length > 0) {
        const { error } = await supabase.from("sessions").insert(sessionRows as any);
        if (error) {
          describeError(error);
          sessionsFailed = true;
        }
      }

      const { error: ticketsError } = await supabase
        .from("tickets")
        .insert(form.tickets.map((t) => ({ ...ticketPayload(t), event_id: eventId, is_active: true, quantity_sold: 0 })) as any);
      if (ticketsError) describeError(ticketsError);
      const ticketsFailed = !!ticketsError;

      let sentToReview = false;
      if (sendsToReview && !ticketsFailed) {
        const { error } = await supabase.from("events").update({ status: "pending_review" } as any).eq("id", eventId);
        if (error) describeError(error);
        sentToReview = !error;
      }

      clearDraft(storageKey);
      dirty.current = false;

      const base = `/dashboard/events/${eventId}`;
      if (ticketsFailed) {
        toast.warning(
          isPublic
            ? "حُفظت الفعالية كمسودة، لكن تعذّر حفظ تذاكرها. أضفها هنا ثم أرسل الفعالية للمراجعة"
            : "أُنشئت الفعالية، لكن تعذّر حفظ تذاكرها. أضفها هنا قبل إرسال الدعوات",
        );
        navigate(`${base}/edit#tickets`);
      } else if (!isPublic) {
        toast.success("أُنشئت الفعالية. أضف المدعوين الآن");
        navigate(`${base}/guests`);
      } else if (sentToReview) {
        toast.success("أُنشئت الفعالية وأُرسلت لمراجعة فريق نكفيك");
        navigate(`${base}/edit`);
      } else if (!readiness.ready) {
        toast.warning(`حُفظت الفعالية كمسودة. أكمل قبل إرسالها للمراجعة: ${readiness.missing.map((m) => m.missingLabel).join("، ")}`);
        navigate(`${base}/edit`);
      } else {
        toast.warning("حُفظت الفعالية كمسودة، وتعذّر إرسالها للمراجعة. أرسلها من هذه الصفحة");
        navigate(`${base}/edit`);
      }
      if (sessionsFailed) toast.warning("تعذّر حفظ الجلسات. أضفها من قسم الجلسات في صفحة الفعالية");
    } catch (err) {
      const message = String((err as { message?: string } | null)?.message || "");
      if (message.includes("QUOTA_EXCEEDED")) {
        toast.error("استنفدت رصيد باقتك من الفعاليات. اختر باقة أعلى لإنشاء فعالية جديدة");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else if (message.includes("SUBSCRIPTION_EXPIRED")) {
        toast.error("انتهت صلاحية باقتك. جدّدها لإنشاء فعالية جديدة");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else if (message.includes("NO_ACTIVE_SUBSCRIPTION")) {
        toast.error("لا يوجد اشتراك نشط. اشترك في باقة أولاً");
        setTimeout(() => navigate("/dashboard/subscription"), 1500);
      } else {
        toast.error(describeError(err, "تعذّر إنشاء الفعالية. حاول مرة أخرى"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const show = (index: number) => !!shown[index];
  const descriptionLength = form.descriptionAr.trim().length;
  const namedSessions = form.sessions.filter((s) => s.titleAr.trim());
  const reviewRows: [string, string][] = [
    ["العنوان", form.titleAr.trim() || "غير محدد"],
    ["التصنيف", categoryLabel(form.category)],
    ["النوع", isPublic ? "عامة" : "خاصة"],
    ["البداية", form.startDate ? formatDateTime(form.startDate) : "غير محدد"],
    ...(form.endDate ? ([["النهاية", formatDateTime(form.endDate)]] as [string, string][]) : []),
    ["المكان", form.isOnline ? "أونلاين" : [form.venueName.trim(), form.venueAddress.trim()].filter(Boolean).join("، ") || "غير محدد"],
    ["الحد الأقصى للحضور", form.maxAttendees.trim() ? formatNumber(parseInt(form.maxAttendees, 10) || 0) : "بلا حد"],
    ...(form.registrationDeadline ? ([["آخر موعد للتسجيل", formatDateTime(form.registrationDeadline)]] as [string, string][]) : []),
    ["صورة الغلاف", coverFile ? coverFile.name : "لم تُختر"],
  ];

  return (
    <div ref={topRef} className="scroll-mt-28 space-y-6">
      <PageHeader title="إنشاء فعالية جديدة" description="أكمل الخطوات التالية لإنشاء فعاليتك" />

      {resumeNotice && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-card p-4 text-sm shadow-soft">
          <p className="min-w-0 flex-1 basis-64 leading-6">
            أكملنا من حيث توقفت في هذه الفعالية.{restored?.hadCover ? " صورة الغلاف لا تُحفظ، فاخترها من جديد." : ""}
          </p>
          <div className="flex flex-none gap-2">
            <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={startOver}>البدء من جديد</Button>
            <Button variant="ghost" size="sm" className="h-10 sm:h-9" onClick={() => setResumeNotice(false)}>إخفاء</Button>
          </div>
        </div>
      )}

      {/* مؤشر الخطوات */}
      <nav aria-label="خطوات إنشاء الفعالية" className="rounded-2xl bg-card px-5 py-4 shadow-soft sm:px-6">
        <ol className="flex items-center">
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={label} className={cn("flex min-w-0 items-center", i < LAST_STEP && "flex-auto")}>
                <button
                  type="button"
                  onClick={() => i < step && setStep(i)}
                  aria-label={label}
                  aria-current={current ? "step" : undefined}
                  // الهامش السالب يوسّع مساحة اللمس إلى 40 بكسل دون تغيير التخطيط
                  className={cn("-m-1 flex flex-none items-center gap-2.5 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", done ? "cursor-pointer" : "cursor-default")}
                >
                  <span
                    className={cn(
                      "grid h-8 w-8 flex-none place-items-center rounded-full text-[13px] font-bold transition-colors",
                      current ? "bg-primary text-primary-foreground" : done ? "bg-secondary text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="h-4 w-4" strokeWidth={2.6} /> : i + 1}
                  </span>
                  <span className={cn("hidden whitespace-nowrap text-[13px] min-[1360px]:inline", current ? "font-bold text-foreground" : done ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
                    {label}
                  </span>
                </button>
                {i < LAST_STEP && <span className={cn("mx-2 h-0.5 min-w-2 flex-1 rounded-full transition-colors min-[1360px]:mx-3", done ? "bg-primary" : "bg-[#EFEDF2]")} />}
              </li>
            );
          })}
        </ol>
        <p className="mt-3 flex items-baseline justify-between gap-3 min-[1360px]:hidden">
          <span className="truncate text-sm font-bold">{STEPS[step]}</span>
          <span className="flex-none text-xs text-muted-foreground">الخطوة {step + 1} من {STEPS.length}</span>
        </p>
      </nav>

      {/* محتوى الخطوة */}
      <div ref={stepRef}>
        {step === 0 && (
          <Panel title="المعلومات الأساسية" bodyClassName="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="عنوان الفعالية (عربي)" htmlFor="create-title" required error={show(0) ? basicsErrors.titleAr : null}>
                <Input
                  id="create-title"
                  placeholder="مثال: مؤتمر التقنية 2026"
                  value={form.titleAr}
                  onChange={(e) => update({ titleAr: e.target.value })}
                  aria-invalid={(show(0) && !!basicsErrors.titleAr) || undefined}
                  aria-describedby="create-title-message"
                />
              </Field>
              <Field label="عنوان الفعالية (إنجليزي)" htmlFor="create-title-en">
                <Input id="create-title-en" placeholder="e.g. Tech Conference 2026" value={form.titleEn} onChange={(e) => update({ titleEn: e.target.value })} dir="ltr" />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="التصنيف" htmlFor="create-category">
                <Select value={form.category} onValueChange={(category) => update({ category })}>
                  <SelectTrigger id="create-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="نوع الفعالية" hint={isPublic ? "تُراجع ثم تظهر للجمهور في صفحة الفعاليات." : "لمدعوين تحددهم أنت، ولا تحتاج مراجعة."}>
                <Segmented
                  label="نوع الفعالية"
                  value={form.eventType}
                  onChange={(v) => update({ eventType: v === "private" ? "private" : "public" })}
                  options={[{ value: "public", label: "عامة" }, { value: "private", label: "خاصة" }]}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="تاريخ البداية"
                htmlFor="create-start"
                required
                error={show(0) ? basicsErrors.startDate : null}
                warning={isPastStart(form.startDate) ? "هذا الموعد مضى. تأكد من التاريخ." : null}
              >
                <Input
                  id="create-start"
                  type="datetime-local"
                  dir="ltr"
                  value={form.startDate}
                  onChange={(e) => update({ startDate: e.target.value })}
                  aria-invalid={(show(0) && !!basicsErrors.startDate) || undefined}
                  aria-describedby="create-start-message"
                />
              </Field>
              <Field label="تاريخ النهاية" htmlFor="create-end" error={show(0) ? basicsErrors.endDate : null}>
                <Input
                  id="create-end"
                  type="datetime-local"
                  dir="ltr"
                  value={form.endDate}
                  min={form.startDate || undefined}
                  onChange={(e) => update({ endDate: e.target.value })}
                  aria-invalid={(show(0) && !!basicsErrors.endDate) || undefined}
                  aria-describedby="create-end-message"
                />
              </Field>
            </div>
            <EventLocationFields idPrefix="create" value={form} onChange={update} errors={show(0) ? basicsErrors : {}} venueRequired={isPublic} />
          </Panel>
        )}

        {step === 1 && (
          <Panel title="الوصف والصورة" bodyClassName="space-y-4">
            <Field
              label="وصف الفعالية (عربي)"
              htmlFor="create-description"
              required
              error={show(1) ? detailErrors.descriptionAr : null}
              hint={isPublic ? `${MIN_DESCRIPTION_LENGTH} حرفاً على الأقل. كتبت ${descriptionLength}` : undefined}
            >
              <Textarea
                id="create-description"
                rows={6}
                placeholder="عرّف الزوار بالفعالية: موضوعها، لمن هي، وما الذي ينتظرهم"
                value={form.descriptionAr}
                onChange={(e) => update({ descriptionAr: e.target.value })}
                aria-invalid={(show(1) && !!detailErrors.descriptionAr) || undefined}
                aria-describedby="create-description-message"
              />
            </Field>
            <Field label="صورة الغلاف" htmlFor="create-cover" required error={show(1) ? coverError : null}>
              <CoverDropzone id="create-cover" file={coverFile} onFile={chooseCover} invalid={show(1) && !!coverError} />
            </Field>
          </Panel>
        )}

        {step === 2 && (
          <Panel
            title="الجلسات والمتحدثين"
            description="الجلسات اختيارية، وتستطيع إضافتها أو تعديلها بعد إنشاء الفعالية."
            bodyClassName="space-y-4"
            actions={
              <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => update({ sessions: [...form.sessions, emptySession()] })}>
                <Plus className="h-4 w-4" /> إضافة جلسة
              </Button>
            }
          >
            {form.sessions.map((session, idx) => (
              <div key={session.id} className={cn(CARD, "space-y-4 p-4")}>
                <div className="flex h-10 items-center justify-between">
                  <span className="text-sm font-semibold">جلسة {idx + 1}</span>
                  {form.sessions.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      aria-label={`حذف الجلسة ${idx + 1}`}
                      onClick={() => update({ sessions: form.sessions.filter((s) => s.id !== session.id) })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <SessionFields
                  idPrefix={`session-${session.id}`}
                  session={session}
                  onChange={(changes) => updateSession(session.id, changes)}
                  errors={show(2) ? sessionErrors[session.id] : {}}
                />
              </div>
            ))}
          </Panel>
        )}

        {step === 3 && (
          <Panel
            title="التذاكر"
            description="تستطيع تعديل التذاكر وإضافة غيرها بعد إنشاء الفعالية."
            bodyClassName="space-y-4"
            actions={
              <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => update({ tickets: [...form.tickets, emptyTicket()] })}>
                <Plus className="h-4 w-4" /> إضافة تذكرة
              </Button>
            }
          >
            {form.tickets.map((ticket, idx) => (
              <div key={ticket.id} className={cn(CARD, "divide-y divide-border px-4 [&>*]:py-4")}>
                <TicketFields
                  idPrefix={`ticket-${ticket.id}`}
                  ticket={ticket}
                  onChange={(patch) => updateTicket(ticket.id, patch)}
                  errors={show(3) ? ticketErrors[ticket.id] : {}}
                  brand={organization}
                  surface="muted"
                  wide
                  header={
                    <div className="flex h-10 items-center justify-between">
                      <span className="text-sm font-semibold">تذكرة {idx + 1}</span>
                      {form.tickets.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          aria-label={`حذف التذكرة ${idx + 1}`}
                          onClick={() => update({ tickets: form.tickets.filter((t) => t.id !== ticket.id) })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  }
                />
              </div>
            ))}
          </Panel>
        )}

        {step === 4 && (
          <Panel title="الإعدادات">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="آخر موعد للتسجيل"
                htmlFor="create-deadline"
                error={show(4) ? settingsErrors.registrationDeadline : null}
                hint="يُحفظ مع الفعالية، ولا يُغلق التسجيل تلقائياً عنده بعد."
              >
                <Input
                  id="create-deadline"
                  type="datetime-local"
                  dir="ltr"
                  value={form.registrationDeadline}
                  onChange={(e) => update({ registrationDeadline: e.target.value })}
                  aria-invalid={(show(4) && !!settingsErrors.registrationDeadline) || undefined}
                  aria-describedby="create-deadline-message"
                />
              </Field>
              <Field
                label="الحد الأقصى للحضور"
                htmlFor="create-max"
                error={show(4) ? settingsErrors.maxAttendees : null}
                hint="يتوقف التسجيل عند بلوغه. اتركه فارغاً إن لم يكن للحضور حد."
              >
                <Input
                  id="create-max"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  dir="ltr"
                  placeholder="100"
                  value={form.maxAttendees}
                  onChange={(e) => update({ maxAttendees: e.target.value })}
                  aria-invalid={(show(4) && !!settingsErrors.maxAttendees) || undefined}
                  aria-describedby="create-max-message"
                />
              </Field>
            </div>
          </Panel>
        )}

        {step === LAST_STEP && (
          <Panel title="مراجعة وإرسال" bodyClassName="space-y-4">
            <div className={cn(CARD, "p-4")}>
              <h3 className="mb-3 text-sm font-semibold">المعلومات الأساسية</h3>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
                {reviewRows.map(([term, value]) => (
                  <div key={term} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{term}</dt>
                    <dd className="mt-0.5 truncate text-sm font-semibold" title={value}>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className={cn(CARD, "p-4")}>
                <h3 className="mb-2 text-sm font-semibold">الجلسات ({formatNumber(namedSessions.length)})</h3>
                {namedSessions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لم تُضف جلسات</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {namedSessions.map((s) => (
                      <li key={s.id} className="py-2 first:pt-0 last:pb-0">
                        <p className="truncate text-sm font-semibold">{s.titleAr}</p>
                        <p className="truncate text-xs text-muted-foreground">{s.speakerName.trim() || "بدون متحدث"}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className={cn(CARD, "p-4")}>
                <h3 className="mb-2 text-sm font-semibold">التذاكر ({formatNumber(form.tickets.length)})</h3>
                <ul className="divide-y divide-border">
                  {form.tickets.map((t) => (
                    <li key={t.id} className="py-2 first:pt-0 last:pb-0">
                      <p className="truncate text-sm font-semibold">{t.nameAr.trim() || "تذكرة بلا اسم"}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {ticketPrice(t) > 0 ? formatMoney(ticketPrice(t)) : "مجانية"}، الكمية: {formatNumber(parseInt(t.quantity, 10) || 0)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* ما سيحدث بعد الضغط على الزر، كما هو فعلاً */}
            {!isPublic ? (
              <div className="flex items-start gap-3 rounded-xl bg-muted/60 p-4 text-sm leading-6 text-muted-foreground">
                <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
                <p><span className="font-semibold text-foreground">الفعالية الخاصة لا تحتاج مراجعة.</span> بعد إنشائها تنتقل مباشرة لإضافة المدعوين.</p>
              </div>
            ) : sendsToReview ? (
              <div className="flex items-start gap-3 rounded-xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
                <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
                <p><span className="font-semibold">تُرسل الفعالية لمراجعة فريق نكفيك عند الضغط على «إرسال للمراجعة».</span> تظهر للجمهور بعد اعتمادها، وتستطيع تعديلها أثناء المراجعة.</p>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
                <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
                <p>
                  <span className="font-semibold">تُحفظ الفعالية كمسودة ولا تُرسل للمراجعة،</span> لأن بياناتها ناقصة: {readiness.missing.map((m) => m.missingLabel).join("، ")}. أكملها ثم أرسلها من صفحة الفعالية.
                </p>
              </div>
            )}
          </Panel>
        )}
      </div>

      {/* التنقل بين الخطوات */}
      <div className="flex items-center justify-between gap-3">
        <Button variant="outline" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0 || submitting}>
          <ArrowRight className="h-4 w-4" /> السابق
        </Button>
        {step < LAST_STEP ? (
          <Button onClick={goNext}>
            التالي <ArrowLeft className="h-4 w-4" />
          </Button>
        ) : (
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? "جارٍ الإنشاء" : !isPublic ? "إنشاء الفعالية" : sendsToReview ? "إرسال للمراجعة" : "حفظ كمسودة"}
          </Button>
        )}
      </div>
    </div>
  );
};

/* ===== الصفحة: تتحقق من جاهزية المؤسسة قبل عرض المعالج ===== */

const CreateEvent = () => {
  const { user } = useAuth();
  // مؤسسة المنظم صاحب اللوحة، حتى لو كان الأدمن هو من يتصفحها بحسابه
  const { organization, resolving } = useOrganizerOrg();

  if (resolving) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader title="إنشاء فعالية جديدة" />
          <div className="h-[76px] animate-pulse rounded-2xl bg-card shadow-soft" />
          <div className="h-96 animate-pulse rounded-2xl bg-card shadow-soft" />
        </div>
      </DashboardLayout>
    );
  }

  if (!organization) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader title="إنشاء فعالية جديدة" />
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Building2}
              title="لا يوجد ملف مؤسسة لهذا الحساب"
              description="تُنشأ الفعاليات باسم مؤسسة المنظم. تواصل مع فريق نكفيك لإنشاء ملف المؤسسة."
              action={<Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to="/dashboard">العودة إلى لوحة التحكم</Link></Button>}
            />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const missing = getMissingOrgFields(organization);
  const inactive = organization.is_active === false;

  if (missing.length > 0) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader
            title="أكمل ملف المؤسسة أولاً"
            description="إنشاء الفعاليات يتطلب ملف مؤسسة مكتملاً. أكمل البيانات التالية ثم عد لإنشاء فعاليتك."
            actions={<Button asChild><Link to="/dashboard/settings">إكمال بيانات المؤسسة</Link></Button>}
          />
          {inactive && (
            <div className="flex items-start gap-3 rounded-2xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
              <ShieldCheck className="mt-0.5 h-5 w-5 flex-none" />
              <p className="font-semibold">حسابك لم يُفعَّل بعد. بعد إكمال البيانات يراجعه فريق نكفيك لتفعيله.</p>
            </div>
          )}
          <Panel title="البيانات الناقصة">
            <ul className="grid gap-x-6 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2 xl:grid-cols-3">
              {missing.map((m) => (
                <li key={m.key} className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 flex-none text-[#B42F24]" />
                  {m.label}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </DashboardLayout>
    );
  }

  // البيانات مكتملة والحساب ينتظر التفعيل: لا شيء يكمله المنظم، فلا نعرض له قائمة فارغة
  if (inactive) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader title="إنشاء فعالية جديدة" />
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={ShieldCheck}
              title="حسابك قيد المراجعة"
              description="اكتملت بيانات مؤسستك، وفريق نكفيك يراجعها لتفعيل الحساب. تستطيع إنشاء الفعاليات فور تفعيله."
              action={<Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to="/dashboard/settings">عرض بيانات المؤسسة</Link></Button>}
            />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      {/* المفتاح يعيد تهيئة المعالج ومسودته إن تبدّلت المؤسسة */}
      <CreateEventWizard key={organization.id} organization={organization} userId={user?.id ?? null} />
    </DashboardLayout>
  );
};

export default CreateEvent;
