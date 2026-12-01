import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Eye, ImageIcon, Loader2, Palette, Plus, RotateCcw, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import CustomTemplateDesigner, { DEFAULT_OVERLAY, type NameOverlay } from "@/components/design/CustomTemplateDesigner";
import DesignStudio from "@/components/design/DesignStudio";
import { EXTRA_KEYS } from "@/components/design/templates";
import InvitationCardPreview from "@/components/invitations/InvitationCardPreview";
import { FOCUS, HINT, SECTION, choiceCls } from "@/components/invitations/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { daysLeftLabel, formatDateTime, formatNumber } from "@/lib/format";
import { CATEGORY_PRESETS, GIFT_PAY_METHODS, GIFT_TYPES, reminderLabel, type Inv } from "@/lib/invitations";
import { cn } from "@/lib/utils";

type StepKey = "event" | "venue" | "design" | "options";
const STEPS: { key: StepKey; label: string; optional?: boolean }[] = [
  { key: "event", label: "المناسبة" },
  { key: "venue", label: "المكان", optional: true },
  { key: "design", label: "البطاقة", optional: true },
  { key: "options", label: "خيارات إضافية", optional: true },
];

// الحقول التي يكتبها المعالج. ما عداها (المعرّف، تواريخ الإنشاء…) لا يُرسل عند الحفظ
const EDITABLE: (keyof Inv)[] = [
  "title", "host_name", "venue_name", "venue_address", "venue_map_url", "dress_code", "contact_phone", "contact_whatsapp", "contact_email",
  "gift_notes", "allow_companions", "max_companions", "scope", "max_attendees", "theme_color", "accent_color", "font_family", "cover_image_url",
  "background_image_url", "custom_message", "category", "formality", "layout_style", "ornament_style", "body_font", "text_color", "template_key",
  "custom_template_url", "use_custom_template", "name_overlay", "design_extras", "attachments", "gift_options", "reminder_hours_before",
];
// أعمدة أُضيفت لاحقاً: قاعدة بيانات لم تُحدَّث بعد تحفظ المناسبة بدونها
const OPTIONAL_COLUMNS = ["design_extras", "attachments", "gift_options", "reminder_hours_before"];

const DEFAULT_CATEGORY = "wedding";
const presetFields = (key: string): Partial<Inv> => {
  const p = CATEGORY_PRESETS[key] ?? CATEGORY_PRESETS.other;
  return { category: key, formality: p.formality, theme_color: p.theme, accent_color: p.accent, font_family: p.font };
};

const blankForm = (): Partial<Inv> => ({
  title: "", host_name: "", venue_name: "", venue_address: "", venue_map_url: "", dress_code: CATEGORY_PRESETS[DEFAULT_CATEGORY].dress ?? "",
  contact_phone: "", contact_whatsapp: "", contact_email: "", gift_notes: "",
  allow_companions: false, max_companions: 0, scope: "private", max_attendees: null,
  cover_image_url: "", background_image_url: "", custom_message: CATEGORY_PRESETS[DEFAULT_CATEGORY].message,
  layout_style: "classic", ornament_style: "none", body_font: "Cairo", text_color: "#FFFFFF", template_key: null,
  custom_template_url: null, use_custom_template: false, name_overlay: DEFAULT_OVERLAY, design_extras: {},
  attachments: [], gift_options: {}, reminder_hours_before: null,
  ...presetFields(DEFAULT_CATEGORY),
});

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DRESS_CHOICES = ["رسمي", "تقليدي", "كاجوال أنيق"];

function Field({ label, hint, error, optional, className, children }: { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null; optional?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <Label className="flex items-center gap-1.5">
          {label}
          {optional && <span className="text-xs font-normal text-muted-foreground">اختياري</span>}
        </Label>
      )}
      {children}
      {error ? <p className="text-xs leading-[18px] text-destructive" role="alert">{error}</p> : hint ? <p className={HINT}>{hint}</p> : null}
    </div>
  );
}

const SettingRow = ({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/50 p-4">
    <div className="min-w-0">
      <p className="text-sm font-semibold leading-[22px]">{title}</p>
      <p className={HINT}>{hint}</p>
    </div>
    {children}
  </div>
);

/** معالج المناسبة: أربع خطوات، الأولى فقط إلزامية، ومعاينة حية للبطاقة */
const InvitationEditor = () => {
  const { id } = useParams<{ id: string }>();
  const editing = !!id;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { effectiveOrganization } = useEffectiveUser();

  const [form, setForm] = useState<Partial<Inv>>(blankForm);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("20:00");
  // رابط التعديل يفتح خطوة بعينها (?step=design)، والمناسبة الجديدة تبدأ دائماً من أولها
  const [step, setStep] = useState<StepKey>(() => (editing && STEPS.some((s) => s.key === params.get("step")) ? (params.get("step") as StepKey) : "event"));
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">(editing ? "loading" : "ready");
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  // نص الدعوة يتبع نوع المناسبة حتى يعدّله المستخدم بنفسه
  const messageTouched = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);

  const patch = (p: Partial<Inv>) => {
    setForm((f) => ({ ...f, ...p }));
    setDirty(true);
  };

  const loadExisting = async () => {
    if (!id) return;
    setState("loading");
    const { data, error } = await supabase.from("private_invitations").select("*").eq("id", id).maybeSingle();
    if (error) return setState("error");
    if (!data) return setState("missing");
    const inv = data as unknown as Inv;
    setForm(inv);
    const d = new Date(inv.event_date);
    setDate(toDateInput(d));
    setTime(toTimeInput(d));
    messageTouched.current = true;
    setState("ready");
  };

  useEffect(() => {
    if (editing) loadExisting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // مناسبة جديدة: اسم الداعي يبدأ باسم الحساب، ويبقى قابلاً للتعديل
  const accountName = effectiveOrganization?.name;
  useEffect(() => {
    if (editing || !accountName) return;
    setForm((f) => (f.host_name ? f : { ...f, host_name: accountName }));
  }, [editing, accountName]);

  // تنبيه المتصفح عند إغلاق الصفحة وفيها تغييرات لم تُحفظ
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const eventDate = useMemo(() => {
    if (!date || !time) return null;
    const d = new Date(`${date}T${time}`);
    return isNaN(d.getTime()) ? null : d;
  }, [date, time]);

  const errors = {
    title: !form.title?.trim() ? "اكتب اسم المناسبة" : null,
    date: !date ? "اختر تاريخ المناسبة" : !eventDate ? "التاريخ غير صحيح" : !editing && eventDate.getTime() < Date.now() ? "اختر موعداً قادماً" : null,
    max_companions: form.allow_companions && !(Number(form.max_companions) > 0) ? "حدد عدد المرافقين المسموح" : null,
  };
  const eventValid = !errors.title && !errors.date;
  const stepIndex = STEPS.findIndex((s) => s.key === step);
  const isLast = stepIndex === STEPS.length - 1;
  const backPath = editing ? `/dashboard/invitations/${id}` : "/dashboard/invitations";
  const preset = CATEGORY_PRESETS[form.category || DEFAULT_CATEGORY] ?? CATEGORY_PRESETS.other;

  const goTo = (next: StepKey) => {
    if (next !== "event" && !eventValid) {
      setShowErrors(true);
      setStep("event");
      toast.error("أكمل اسم المناسبة وتاريخها أولاً");
      return;
    }
    setStep(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const pickCategory = (key: string) => {
    const p = CATEGORY_PRESETS[key];
    const previous = CATEGORY_PRESETS[form.category || ""];
    patch({
      ...presetFields(key),
      template_key: null,
      // الزي والنص المقترحان يتبدلان مع النوع ما دام المستخدم لم يكتب غيرهما
      dress_code: !form.dress_code || form.dress_code === previous?.dress ? p.dress ?? "" : form.dress_code,
      custom_message: messageTouched.current ? form.custom_message : p.message,
    });
  };

  const uploadAttachment = async (file: File | undefined) => {
    if (!file || !user) return;
    if (file.size > 10 * 1024 * 1024) return toast.error("الحد الأقصى للمرفق 10 ميجابايت");
    setUploadingFile(true);
    const path = `invitations/attachments/${user.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const { error } = await supabase.storage.from("event-covers").upload(path, file);
    setUploadingFile(false);
    if (error) return toast.error("تعذّر رفع المرفق");
    const { data } = supabase.storage.from("event-covers").getPublicUrl(path);
    patch({ attachments: [...(form.attachments || []), { name: file.name, url: data.publicUrl, size: file.size }] });
  };

  const save = async () => {
    if (!eventValid || !eventDate) {
      setShowErrors(true);
      setStep("event");
      return toast.error("أكمل اسم المناسبة وتاريخها أولاً");
    }
    if (errors.max_companions) {
      setShowErrors(true);
      setStep("options");
      return toast.error(errors.max_companions);
    }
    const orgId = editing ? form.organization_id : effectiveOrganization?.id;
    if (!orgId || !user) return toast.error("لا يوجد حساب مرتبط لحفظ المناسبة");

    const payload: Record<string, unknown> = { event_date: eventDate.toISOString() };
    for (const key of EDITABLE) if (form[key] !== undefined) payload[key] = form[key];
    payload.title = form.title?.trim();
    payload.max_companions = form.allow_companions ? Number(form.max_companions) || 0 : 0;
    if (!editing) Object.assign(payload, { organization_id: orgId, created_by: user.id, status: "active" });

    setSaving(true);
    const run = (body: Record<string, unknown>) =>
      editing
        ? supabase.from("private_invitations").update(body as any).eq("id", id as string).select("id").maybeSingle()
        : supabase.from("private_invitations").insert(body as any).select("id").single();
    let attempt = { ...payload };
    let { data, error } = await run(attempt);
    while (error && OPTIONAL_COLUMNS.some((c) => error?.message?.includes(c) && c in attempt)) {
      const column = OPTIONAL_COLUMNS.find((c) => error?.message?.includes(c) && c in attempt) as string;
      const { [column]: _dropped, ...rest } = attempt;
      attempt = rest;
      console.warn(`[nakfeek] column "${column}" is missing in private_invitations; saved without it`);
      ({ data, error } = await run(attempt));
    }
    setSaving(false);
    if (error) return toast.error(describeError(error, "تعذّر حفظ المناسبة. حاول مرة أخرى"));

    setDirty(false);
    if (editing) {
      toast.success("حُفظت التعديلات");
      navigate(`/dashboard/invitations/${id}`);
    } else {
      navigate(`/dashboard/invitations/${(data as { id: string }).id}?created=1`);
    }
  };

  const leave = async () => {
    if (dirty && !(await confirmAction({ title: "الخروج دون حفظ؟", description: "ما كتبته في هذه الصفحة لن يُحفظ.", confirmLabel: "خروج دون حفظ", cancelLabel: "متابعة التعديل", destructive: true }))) return;
    setDirty(false);
    navigate(backPath);
  };

  if (state === "loading") {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-[1080px] space-y-5">
          <div className="h-12 w-64 animate-pulse rounded-xl bg-card shadow-soft" />
          <div className="h-[480px] animate-pulse rounded-2xl bg-card shadow-soft" />
        </div>
      </DashboardLayout>
    );
  }
  if (state === "error") return <DashboardLayout><div className="rounded-2xl bg-card shadow-soft"><ErrorState onRetry={loadExisting} /></div></DashboardLayout>;
  if (state === "missing" || (!editing && !effectiveOrganization)) {
    return (
      <DashboardLayout>
        <div className="rounded-2xl bg-card shadow-soft">
          <EmptyState
            icon={Palette}
            title={editing ? "المناسبة غير موجودة" : "لا يوجد حساب مرتبط لإنشاء مناسبة"}
            description={editing ? "قد تكون حُذفت، أو أن الرابط غير صحيح" : "تواصل مع الدعم لإكمال إعداد حسابك"}
            action={<Button asChild variant="outline"><Link to="/dashboard/invitations"><ArrowRight className="h-4 w-4" /> كل المناسبات</Link></Button>}
          />
        </div>
      </DashboardLayout>
    );
  }

  const customMode = !!form.use_custom_template;
  const giftTypes = form.gift_options?.types || [];
  const payMethods = form.gift_options?.payment_methods || [];

  return (
    <DashboardLayout>
      <div ref={topRef} className="mx-auto max-w-[1080px] scroll-mt-24 space-y-5">
        <PageHeader
          title={editing ? "تعديل المناسبة" : "مناسبة جديدة"}
          description={editing ? form.title : "دقيقة واحدة تكفي: اسم المناسبة وموعدها، والباقي يمكن إكماله لاحقاً."}
          eyebrow={
            <button type="button" onClick={leave} className={`relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold leading-5 text-muted-foreground transition-colors hover:text-foreground ${FOCUS}`}>
              <ArrowRight className="h-4 w-4" /> {editing ? "رجوع للمناسبة" : "كل المناسبات"}
            </button>
          }
          actions={step !== "design" ? <Button variant="outline" className="lg:hidden" onClick={() => setPreviewOpen(true)}><Eye className="h-4 w-4" /> معاينة البطاقة</Button> : undefined}
        />

        <p className="text-[13px] leading-5 text-muted-foreground sm:hidden">
          الخطوة {stepIndex + 1} من {STEPS.length}: <b className="font-semibold text-foreground">{STEPS[stepIndex].label}</b>
          {STEPS[stepIndex].optional && "، اختيارية"}
        </p>
        <ol className="grid grid-cols-4 gap-1.5 rounded-2xl bg-card p-1.5 shadow-soft" aria-label="خطوات إعداد المناسبة">
          {STEPS.map((s, i) => {
            const active = s.key === step;
            const done = i < stepIndex && eventValid;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => goTo(s.key)}
                  aria-current={active ? "step" : undefined}
                  className={cn("flex h-12 w-full items-center justify-center gap-2 rounded-xl px-1 text-[13px] font-medium transition-colors sm:text-sm", FOCUS, active ? "bg-secondary font-semibold text-primary" : "text-muted-foreground hover:bg-muted/60")}
                >
                  <span className={cn("grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-bold", active ? "bg-primary text-primary-foreground" : done ? "bg-[#E8F5EE] text-[#0E7A4F]" : "bg-muted text-muted-foreground")}>
                    {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="truncate max-sm:sr-only">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className={cn("grid items-start gap-6", step !== "design" && "lg:grid-cols-[minmax(0,1fr)_300px]")}>
          <section className="min-w-0 rounded-2xl bg-card p-5 shadow-soft sm:p-6">
            {step === "event" && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label>نوع المناسبة</Label>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                    {Object.entries(CATEGORY_PRESETS).map(([key, p]) => {
                      const active = form.category === key;
                      return (
                        <button key={key} type="button" aria-pressed={active} onClick={() => pickCategory(key)} className={`${choiceCls(active)} flex flex-col items-center gap-2 rounded-xl p-3 text-xs last:col-span-3 sm:last:col-span-1`}>
                          <span className={cn("grid h-9 w-9 place-items-center rounded-[10px]", active ? "bg-primary text-primary-foreground" : "bg-secondary text-primary")}>
                            <p.Icon className="h-[17px] w-[17px]" />
                          </span>
                          <span className="text-center leading-[18px]">{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Field label="اسم المناسبة" error={showErrors ? errors.title : null}>
                  <Input value={form.title || ""} onChange={(e) => patch({ title: e.target.value })} placeholder={`مثال: ${preset.example}`} aria-invalid={showErrors && !!errors.title} autoFocus={!editing} />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="التاريخ" error={showErrors ? errors.date : null}>
                    <Input dir="ltr" className="block" type="date" value={date} min={editing ? undefined : toDateInput(new Date())} onChange={(e) => { setDate(e.target.value); setDirty(true); }} aria-invalid={showErrors && !!errors.date} />
                  </Field>
                  <Field label="الوقت">
                    <Input dir="ltr" className="block" type="time" value={time} onChange={(e) => { setTime(e.target.value); setDirty(true); }} />
                  </Field>
                </div>
                {eventDate && !errors.date && (
                  <p className="-mt-2 text-[13px] leading-5 text-muted-foreground">
                    <b className="font-semibold text-foreground">{formatDateTime(eventDate)}</b>، {daysLeftLabel(eventDate)}
                  </p>
                )}

                <Field label={form.formality === "business" ? "الجهة الداعية" : "اسم الداعي أو العائلة"} optional hint="يظهر على البطاقة وفي رسالة الدعوة.">
                  <Input value={form.host_name || ""} onChange={(e) => patch({ host_name: e.target.value })} placeholder={form.formality === "business" ? "مثال: شركة الأفق" : "مثال: عائلة الأحمد"} />
                </Field>

                <Field
                  label="نص الدعوة"
                  optional
                  hint={
                    messageTouched.current && preset.message && form.custom_message !== preset.message ? (
                      <button type="button" onClick={() => { messageTouched.current = false; patch({ custom_message: preset.message }); }} className={`inline-flex items-center gap-1 rounded-md font-semibold text-primary hover:underline ${FOCUS}`}>
                        <RotateCcw className="h-3 w-3" /> استرجاع النص المقترح
                      </button>
                    ) : "نص مقترح حسب نوع المناسبة، عدّله كما تحب."
                  }
                >
                  <Textarea rows={3} value={form.custom_message || ""} onChange={(e) => { messageTouched.current = true; patch({ custom_message: e.target.value }); }} className="leading-7" />
                </Field>
              </div>
            )}

            {step === "venue" && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="اسم المكان" optional><Input value={form.venue_name || ""} onChange={(e) => patch({ venue_name: e.target.value })} placeholder="مثال: قاعة الماسة" /></Field>
                  <Field label="المدينة أو الحي" optional><Input value={form.venue_address || ""} onChange={(e) => patch({ venue_address: e.target.value })} placeholder="مثال: الرياض، حي الملقا" /></Field>
                </div>
                <Field label="رابط الموقع على الخريطة" optional hint="افتح المكان في خرائط قوقل، اضغط «مشاركة» ثم «نسخ الرابط» والصقه هنا. يفتحه المدعو بضغطة من دعوته.">
                  <Input dir="ltr" className="text-end" inputMode="url" value={form.venue_map_url || ""} onChange={(e) => patch({ venue_map_url: e.target.value })} placeholder="https://maps.app.goo.gl/..." />
                </Field>
                <Field label="الزي" optional>
                  <Input value={form.dress_code || ""} onChange={(e) => patch({ dress_code: e.target.value })} placeholder="مثال: رسمي" />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {DRESS_CHOICES.map((d) => (
                      <button key={d} type="button" aria-pressed={form.dress_code === d} onClick={() => patch({ dress_code: d })} className={`${choiceCls(form.dress_code === d)} h-8 rounded-lg px-3 text-xs font-semibold`}>{d}</button>
                    ))}
                  </div>
                </Field>
              </div>
            )}

            {step === "design" && (
              <div className="space-y-5 [--studio-sticky-top:6rem]">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {[
                    { custom: false, Icon: Palette, title: "قوالب نكفيك", desc: "اختر قالباً جاهزاً وعدّل ألوانه وخطوطه. اسم كل مدعو يُكتب على بطاقته." },
                    { custom: true, Icon: ImageIcon, title: "تصميمي الخاص", desc: "ارفع صورة بطاقتك الجاهزة وحدد مكان اسم المدعو عليها." },
                  ].map((o) => (
                    <button key={o.title} type="button" aria-pressed={customMode === o.custom} onClick={() => patch({ use_custom_template: o.custom })} className={`${choiceCls(customMode === o.custom)} flex items-start gap-3 rounded-xl p-4 text-start`}>
                      <span className={cn("grid h-9 w-9 flex-none place-items-center rounded-[10px]", customMode === o.custom ? "bg-primary text-primary-foreground" : "bg-secondary text-primary")}><o.Icon className="h-[17px] w-[17px]" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-[22px] text-foreground">{o.title}</span>
                        <span className="block text-xs font-normal leading-[18px] text-muted-foreground">{o.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>

                {customMode ? (
                  <CustomTemplateDesigner
                    templateUrl={form.custom_template_url || null}
                    overlay={(form.name_overlay as NameOverlay) || DEFAULT_OVERLAY}
                    onTemplateChange={(url) => patch({ custom_template_url: url })}
                    onOverlayChange={(o) => patch({ name_overlay: o })}
                  />
                ) : (
                  <DesignStudio
                    mode="invitation"
                    value={{
                      theme_color: form.theme_color || "#492C5A",
                      accent_color: form.accent_color || "#CC8E3D",
                      background_color: "#FFFFFF",
                      text_color: form.text_color || "#FFFFFF",
                      heading_font: form.font_family || "Cairo",
                      body_font: form.body_font || form.font_family || "Cairo",
                      layout_style: form.layout_style || "classic",
                      ornament_style: form.ornament_style || "none",
                      background_image_url: form.background_image_url || null,
                      template_key: form.template_key || null,
                      ...((form.design_extras as Record<string, unknown>) || {}),
                    }}
                    onChange={(p) => {
                      const next: Partial<Inv> = {
                        ...(p.theme_color !== undefined && { theme_color: p.theme_color }),
                        ...(p.accent_color !== undefined && { accent_color: p.accent_color }),
                        ...(p.text_color !== undefined && { text_color: p.text_color }),
                        ...(p.heading_font !== undefined && { font_family: p.heading_font }),
                        ...(p.body_font !== undefined && { body_font: p.body_font }),
                        ...(p.layout_style !== undefined && { layout_style: p.layout_style }),
                        ...(p.ornament_style !== undefined && { ornament_style: p.ornament_style }),
                        ...(p.background_image_url !== undefined && { background_image_url: p.background_image_url }),
                        ...(p.template_key !== undefined && { template_key: p.template_key }),
                      };
                      // خيارات التخصيص المتقدم تُجمع في design_extras
                      const extras: Record<string, unknown> = {};
                      for (const k of EXTRA_KEYS) if ((p as Record<string, unknown>)[k] !== undefined) extras[k] = (p as Record<string, unknown>)[k];
                      setForm((f) => ({ ...f, ...next, ...(Object.keys(extras).length ? { design_extras: { ...((f.design_extras as Record<string, unknown>) || {}), ...extras } } : {}) }));
                      setDirty(true);
                    }}
                    previewTitle={form.title || "اسم المناسبة"}
                    previewSubtitle={form.host_name ? `يتشرف بدعوتكم · ${form.host_name}` : "دعوة كريمة"}
                    previewBody={form.custom_message || "يسعدنا حضوركم بيننا في هذه المناسبة."}
                    previewFooter={form.host_name || ""}
                    previewGuestName="اسم المدعو"
                    uploadPathPrefix="invitations"
                  />
                )}
              </div>
            )}

            {step === "options" && (
              <div className="space-y-6">
                <section className="space-y-3">
                  <h2 className={SECTION}>المرافقون والعدد</h2>
                  <SettingRow title="السماح بالمرافقين" hint="يحدد المدعو عدد مرافقيه عند تأكيد حضوره">
                    <Switch checked={!!form.allow_companions} onCheckedChange={(v) => patch({ allow_companions: v, max_companions: v ? Number(form.max_companions) || 1 : 0 })} aria-label="السماح بالمرافقين" />
                  </SettingRow>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {form.allow_companions && (
                      <Field label="أقصى عدد مرافقين لكل مدعو" error={showErrors ? errors.max_companions : null}>
                        <Select value={String(form.max_companions || 1)} onValueChange={(v) => patch({ max_companions: Number(v) })}>
                          <SelectTrigger aria-label="أقصى عدد مرافقين"><SelectValue /></SelectTrigger>
                          <SelectContent>{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <SelectItem key={n} value={String(n)}>{formatNumber(n)}</SelectItem>)}</SelectContent>
                        </Select>
                      </Field>
                    )}
                    <Field label="سعة المكان" optional hint="يتوقف قبول التأكيدات عند بلوغ هذا العدد، شاملاً المرافقين.">
                      <Input type="number" inputMode="numeric" min={0} placeholder="بلا حد" value={form.max_attendees ?? ""} onChange={(e) => patch({ max_attendees: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
                    </Field>
                  </div>
                </section>

                <section className="space-y-3 border-t border-border pt-6">
                  <h2 className={SECTION}>التواصل والتذكير</h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="جوال للاستفسار" optional hint="يظهر للمدعوين في صفحة الدعوة."><Input dir="ltr" className="text-end" inputMode="tel" value={form.contact_phone || ""} onChange={(e) => patch({ contact_phone: e.target.value })} placeholder="05XXXXXXXX" /></Field>
                    <Field label="رقم واتساب" optional><Input dir="ltr" className="text-end" inputMode="tel" value={form.contact_whatsapp || ""} onChange={(e) => patch({ contact_whatsapp: e.target.value })} placeholder="05XXXXXXXX" /></Field>
                  </div>
                  <Field label="تنبيه قرب الموعد" hint="يظهر للمدعو تنبيه بارز أعلى صفحة دعوته إذا فتحها خلال هذه المدة قبل بداية المناسبة.">
                    <Select value={form.reminder_hours_before == null ? "none" : String(form.reminder_hours_before)} onValueChange={(v) => patch({ reminder_hours_before: v === "none" ? null : Number(v) })}>
                      <SelectTrigger aria-label="تنبيه قرب الموعد"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">بدون تنبيه</SelectItem>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{reminderLabel(h)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                </section>

                <section className="space-y-3 border-t border-border pt-6">
                  <div>
                    <h2 className={SECTION}>مرفقات الدعوة</h2>
                    <p className={HINT}>جدول الفقرات، تعليمات الدخول، خريطة القاعة. تظهر للمدعو في صفحة دعوته.</p>
                  </div>
                  {(form.attachments || []).length > 0 && (
                    <ul className="divide-y divide-border rounded-xl bg-muted/50">
                      {(form.attachments || []).map((a, i) => (
                        <li key={`${a.url}-${i}`} className="flex items-center gap-3 px-3 py-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{a.name}</span>
                          {a.size ? <span className="text-xs text-muted-foreground"><bdi dir="ltr">{formatNumber(Math.max(1, Math.round(a.size / 1024)))} KB</bdi></span> : null}
                          <Button type="button" size="icon" variant="ghost" className="h-9 w-9 text-muted-foreground hover:text-destructive" aria-label={`حذف ${a.name}`} onClick={() => patch({ attachments: (form.attachments || []).filter((_, j) => j !== i) })}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label className="inline-block cursor-pointer">
                    <input type="file" className="hidden" disabled={uploadingFile} onChange={(e) => { uploadAttachment(e.target.files?.[0]); e.target.value = ""; }} />
                    <Button asChild variant="outline" size="sm">
                      <span>{uploadingFile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} إضافة مرفق</span>
                    </Button>
                  </label>
                </section>

                <section className="space-y-4 border-t border-border pt-6">
                  <div>
                    <h2 className={SECTION}>الهدايا</h2>
                    <p className={HINT}>اختياري. إن فعّلت خياراً ظهر للمدعو قسم الهدايا في دعوته.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {GIFT_TYPES.map((t) => {
                      const active = giftTypes.includes(t.key);
                      return (
                        <button key={t.key} type="button" aria-pressed={active} onClick={() => patch({ gift_options: { ...(form.gift_options || {}), types: active ? giftTypes.filter((x) => x !== t.key) : [...giftTypes, t.key] } })} className={`${choiceCls(active)} rounded-xl p-3 text-center`}>
                          <span className="block text-sm font-semibold leading-[22px]">{t.label}</span>
                          <span className="block text-xs font-normal leading-[18px] text-muted-foreground">{t.amount ? `${formatNumber(t.amount)} ريال` : "يحددها المدعو"}</span>
                        </button>
                      );
                    })}
                  </div>
                  {giftTypes.length > 0 && (
                    <div className="space-y-2">
                      <Label>طرق الدفع المقبولة</Label>
                      <div className="grid grid-cols-3 gap-2.5">
                        {GIFT_PAY_METHODS.map((m) => {
                          const active = payMethods.includes(m.key);
                          return (
                            <button key={m.key} type="button" aria-pressed={active} onClick={() => patch({ gift_options: { ...(form.gift_options || {}), payment_methods: active ? payMethods.filter((x) => x !== m.key) : [...payMethods, m.key] } })} className={`${choiceCls(active)} h-10 rounded-lg px-2 text-[13px] font-semibold`}>
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <Field label="كلمة عن الهدايا" optional><Textarea rows={2} value={form.gift_notes || ""} onChange={(e) => patch({ gift_notes: e.target.value })} placeholder="مثال: حضوركم هديتنا" /></Field>
                </section>
              </div>
            )}
          </section>

          {step !== "design" && (
            <aside className="sticky top-24 hidden space-y-3 lg:block">
              <p className="text-[13px] font-semibold leading-5 text-muted-foreground">معاينة البطاقة</p>
              <InvitationCardPreview inv={form} className="!shadow-soft" />
              <p className={HINT}>تتحدث مع كتابتك. الألوان والقالب من خطوة «البطاقة».</p>
            </aside>
          )}
        </div>

        <div data-sticky-actions className="sticky bottom-0 z-20 -mx-4 flex items-center gap-2.5 border-t border-border bg-background/90 px-4 py-3 backdrop-blur-md lg:-mx-8 lg:px-8">
          {editing ? (
            <>
              <Button className="h-11 flex-1 sm:flex-none sm:min-w-[10rem]" onClick={save} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} حفظ التعديلات
              </Button>
              <Button variant="outline" className="h-11" onClick={leave} disabled={saving}>إلغاء</Button>
            </>
          ) : (
            <>
              {isLast ? (
                <Button className="h-11 flex-1 sm:flex-none sm:min-w-[11rem]" onClick={save} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} إنشاء المناسبة
                </Button>
              ) : (
                <Button className="h-11 flex-1 sm:flex-none sm:min-w-[9rem]" onClick={() => goTo(STEPS[stepIndex + 1].key)}>
                  التالي: {STEPS[stepIndex + 1].label} <ArrowLeft className="h-4 w-4" />
                </Button>
              )}
              {stepIndex > 0 && <Button variant="outline" className="h-11" onClick={() => goTo(STEPS[stepIndex - 1].key)} disabled={saving}>السابق</Button>}
              {!isLast && eventValid && (
                <Button variant="ghost" className="h-11 text-muted-foreground max-sm:hidden" onClick={save} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} إنشاء الآن وإكمال الباقي لاحقاً
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent dir="rtl" className="w-[calc(100%-1.5rem)] max-w-sm rounded-2xl outline-none">
          <DialogHeader className="pe-6 text-start"><DialogTitle>معاينة البطاقة</DialogTitle></DialogHeader>
          <InvitationCardPreview inv={form} className="!shadow-soft" />
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default InvitationEditor;
