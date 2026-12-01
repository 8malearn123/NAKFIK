import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, ChevronDown, MapPin, MessageCircle, Plus, RefreshCw, Send, Users } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope } from "@/hooks/usePlanScope";
import { useTerms } from "@/hooks/useTerms";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatDateShort, formatNumber, formatTime } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import WhatsAppQueueDialog, { type QueueResult } from "./WhatsAppQueueDialog";
import {
  METHOD_META, NAME_FALLBACK, NO_CONTEXT, fetchActiveMethod, fetchAllRows, fillTemplate, hasProblems, logMessage, recipientsLabel,
  sendViaProvider, templateProblems, usesVariable, valuesFor,
  type MessageContext, type Recipient, type SendMethod, type SkippedRecipient, type VariableKey,
} from "./messaging";

type TargetKind = "event" | "invitation";

/** ما تُرسل الرسالة بشأنه: فعالية عامة أو مناسبة خاصة، ومنه تُملأ متغيرات الرسالة */
interface Target {
  key: string;
  id: string;
  kind: TargetKind;
  title: string;
  date: string;
  venue: string;
  cancelled: boolean;
}

type Mode = "all" | "confirmed" | "pending" | "custom";
const MODES: Mode[] = ["all", "confirmed", "pending", "custom"];

interface Person {
  name: string;
  phone: string | null;
  status: "confirmed" | "pending" | "declined";
  // قائمة المدعوين أم المسجّلون بتذاكر
  source: "invited" | "registered";
}

type LoadState = "loading" | "ready" | "error";

type Summary =
  | { kind: "manual"; opened: number; passed: number }
  | { kind: "auto"; sent: number; failed: number; left: number };

// مفردات الواجهة تتبع ما اختاره المستخدم: مناسبة خاصة أم فعالية عامة
const WORDS = {
  invitation: { the: "المناسبة", all: "جميع المدعوين", pending: "لم يردّوا", titleToken: "{{اسم_المناسبة}}" },
  event: { the: "الفعالية", all: "جميع المسجّلين", pending: "لم يؤكدوا", titleToken: "{{اسم_الفعالية}}" },
} as const;

const HINT = "text-xs leading-[18px] text-muted-foreground";
const NOTE = "text-xs leading-[18px] text-[#9A5F12]";
const TEXT_LINK = "inline-flex h-10 items-center rounded-md text-[13px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/* ======================= المسودة ======================= */

// المسودة وتقدم الإرسال اليدوي يبقيان في الجلسة: فتح واتساب على الجوال قد يعيد تحميل الصفحة عند الرجوع إليها
const DRAFT_KEY = "nakfeek-notify-draft";

interface Draft {
  user: string;
  targetKey: string;
  mode: Mode;
  customPhones: string;
  message: string;
  // من فُتحت محادثاتهم في إرسال يدوي لم يكتمل
  opened: string[];
}

const readDraft = (user: string): Draft | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<Draft> | null;
    if (!saved || saved.user !== user) return null;
    return {
      user,
      targetKey: typeof saved.targetKey === "string" ? saved.targetKey : "",
      mode: MODES.includes(saved.mode as Mode) ? (saved.mode as Mode) : "all",
      customPhones: typeof saved.customPhones === "string" ? saved.customPhones : "",
      message: typeof saved.message === "string" ? saved.message : "",
      opened: Array.isArray(saved.opened) ? saved.opened.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return null;
  }
};

const writeDraft = (draft: Draft) => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // التخزين محجوب: تبقى المسودة ما دامت الصفحة مفتوحة
  }
};

/* ======================= التحميل ======================= */

const venueOf = (name: string | null, address: string | null) => [name, address].filter(Boolean).join("، ");

const loadTargets = async (organizationId: string, canPublic: boolean, canPrivate: boolean): Promise<Target[]> => {
  const targets: Target[] = [];
  if (canPublic) {
    const { data, error } = await supabase
      .from("events")
      .select("id, title_ar, start_date, venue_name, venue_address, is_online, status")
      .eq("organization_id", organizationId)
      .order("start_date", { ascending: false });
    if (error) throw error;
    for (const e of data ?? []) {
      targets.push({
        key: `event:${e.id}`, id: e.id, kind: "event", title: e.title_ar, date: e.start_date,
        venue: venueOf(e.venue_name, e.venue_address) || (e.is_online ? "عبر الإنترنت" : ""),
        cancelled: e.status === "cancelled",
      });
    }
  }
  if (canPrivate) {
    const { data, error } = await supabase
      .from("private_invitations")
      .select("id, title, event_date, venue_name, venue_address, status")
      .eq("organization_id", organizationId)
      .order("event_date", { ascending: false });
    if (error) throw error;
    for (const i of data ?? []) {
      targets.push({
        key: `inv:${i.id}`, id: i.id, kind: "invitation", title: i.title, date: i.event_date,
        venue: venueOf(i.venue_name, i.venue_address), cancelled: i.status === "cancelled",
      });
    }
  }
  return targets;
};

/** كل من يمكن مراسلته بشأن الهدف المختار، بكل حالاته. التصفية بحسب الفئة تتم في الواجهة فتظهر الأعداد دون تحميل جديد */
const loadPeople = async (target: Target): Promise<Person[]> => {
  if (target.kind === "invitation") {
    const guests = await fetchAllRows((from, to) =>
      supabase.from("private_invitation_guests").select("guest_name, guest_phone, rsvp_status").eq("invitation_id", target.id).order("created_at").order("id").range(from, to),
    );
    return guests.map((g) => ({
      name: g.guest_name,
      phone: g.guest_phone,
      status: g.rsvp_status === "confirmed" ? "confirmed" : g.rsvp_status === "declined" ? "declined" : "pending",
      source: "invited",
    }));
  }

  // الفعالية العامة لها مصدران: من أضافهم المنظم إلى قائمة المدعوين، ومن سجّلوا بتذاكر. الملغاة تسجيلاتهم لا يُراسلون
  const [guests, registrations] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase.from("event_guests").select("guest_name, guest_phone, rsvp_status").eq("event_id", target.id).order("created_at").order("id").range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from("registrations").select("attendee_id, status").eq("event_id", target.id).neq("status", "cancelled").order("registered_at").order("id").range(from, to),
    ),
  ]);

  // صاحب أكثر من تذكرة يُراسل مرة واحدة
  const statusByAttendee = new Map<string, Person["status"]>();
  for (const r of registrations) {
    if (statusByAttendee.get(r.attendee_id) === "confirmed") continue;
    statusByAttendee.set(r.attendee_id, r.status === "pending" ? "pending" : "confirmed");
  }
  const attendeeIds = [...statusByAttendee.keys()];
  const profiles = new Map<string, { full_name: string | null; phone: string | null }>();
  for (let i = 0; i < attendeeIds.length; i += 200) {
    const { data, error } = await supabase.from("profiles").select("id, full_name, phone").in("id", attendeeIds.slice(i, i + 200));
    if (error) throw error;
    for (const p of data ?? []) profiles.set(p.id, p);
  }

  return [
    ...guests.map<Person>((g) => ({ name: g.guest_name, phone: g.guest_phone, status: g.rsvp_status === "confirmed" ? "confirmed" : "pending", source: "invited" })),
    ...attendeeIds.map<Person>((id) => ({
      name: profiles.get(id)?.full_name ?? "",
      phone: profiles.get(id)?.phone ?? null,
      status: statusByAttendee.get(id) ?? "pending",
      source: "registered",
    })),
  ];
};

const parseCustomPhones = (text: string): Person[] =>
  text
    .split(/[\n,،;؛]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((phone) => ({ name: "", phone, status: "pending", source: "invited" }));

/* ======================= الواجهة ======================= */

const InlineError = ({ children, onRetry }: { children: React.ReactNode; onRetry: () => void }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FBECEA] px-3.5 py-2 text-[13px] leading-5 text-[#B42F24]" role="alert">
    <span>{children}</span>
    <Button type="button" variant="outline" onClick={onRetry}>
      <RefreshCw className="h-4 w-4" /> إعادة المحاولة
    </Button>
  </div>
);

interface SendNotificationProps {
  onOpenLog?: () => void;
  onOpenSettings?: () => void;
}

const Composer = ({ userId, onOpenLog, onOpenSettings }: SendNotificationProps & { userId: string }) => {
  const { effectiveOrganization, loading: organizationLoading } = useEffectiveUser();
  const { canPublic, canPrivate } = usePlanScope();
  const terms = useTerms();
  const organizationId = effectiveOrganization?.id ?? null;

  const [draft] = useState(() => readDraft(userId));
  const [method, setMethod] = useState<SendMethod>("deeplink");
  const [targets, setTargets] = useState<Target[]>([]);
  const [targetsState, setTargetsState] = useState<LoadState>("loading");
  const [targetKey, setTargetKey] = useState(draft?.targetKey ?? "");
  const [mode, setMode] = useState<Mode>(draft?.mode ?? "all");
  const [customPhones, setCustomPhones] = useState(draft?.customPhones ?? "");
  const [message, setMessage] = useState(draft?.message ?? "");
  const [opened, setOpened] = useState<string[]>(draft?.opened ?? []);
  const [people, setPeople] = useState<Person[]>([]);
  const [peopleState, setPeopleState] = useState<LoadState | "idle">("idle");
  const [peopleReload, setPeopleReload] = useState(0);
  const [showSkipped, setShowSkipped] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState<Summary | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  // قبل أول تركيز لا يُعتمد على موضع المؤشر، فيُدرج المتغير آخر النص
  const touchedRef = useRef(false);
  const stopRef = useRef(false);

  useEffect(() => {
    let alive = true;
    fetchActiveMethod(userId)
      .then((active) => { if (alive) setMethod(active); })
      .catch(() => { /* تبقى الطريقة اليدوية */ });
    return () => { alive = false; };
  }, [userId]);

  const loadTargetList = useCallback(async () => {
    // عند «الدخول كمنظم» تُجلب منظمته بعد أول رسم، فننتظرها بدل عرض قائمة فارغة
    if (organizationLoading) return;
    if (!organizationId) {
      setTargets([]);
      setTargetsState("ready");
      return;
    }
    setTargetsState("loading");
    try {
      setTargets(await loadTargets(organizationId, canPublic, canPrivate));
      setTargetsState("ready");
    } catch {
      setTargetsState("error");
    }
  }, [organizationId, organizationLoading, canPublic, canPrivate]);

  useEffect(() => { loadTargetList(); }, [loadTargetList]);

  // هدف محفوظ في المسودة ولم يعد موجوداً يُلغى، وصاحب مناسبة واحدة تُختار له مباشرة
  useEffect(() => {
    if (targetsState !== "ready" || !organizationId) return;
    if (targetKey && !targets.some((t) => t.key === targetKey)) {
      setTargetKey("");
      setOpened([]);
    } else if (!targetKey && targets.length === 1) {
      setTargetKey(targets[0].key);
    }
  }, [targetsState, organizationId, targets, targetKey]);

  const target = useMemo(() => targets.find((t) => t.key === targetKey) ?? null, [targets, targetKey]);

  useEffect(() => {
    setPeople([]);
    if (!target) {
      setPeopleState("idle");
      return;
    }
    let alive = true;
    setPeopleState("loading");
    loadPeople(target)
      .then((list) => {
        if (!alive) return;
        setPeople(list);
        setPeopleState("ready");
      })
      .catch(() => { if (alive) setPeopleState("error"); });
    return () => { alive = false; };
  }, [target, peopleReload]);

  useEffect(() => {
    writeDraft({ user: userId, targetKey, mode, customPhones, message, opened });
  }, [userId, targetKey, mode, customPhones, message, opened]);

  const kind: TargetKind = target?.kind ?? (terms.privateOnly ? "invitation" : "event");
  const words = WORDS[kind];
  const bothScopes = canPublic && canPrivate;
  // الحساب الشامل لم يختر بعد: قد يختار فعالية أو مناسبة
  const pickWord = bothScopes && !target ? "الفعالية أو المناسبة" : words.the;
  const meta = METHOD_META[method];
  const manual = method === "deeplink";

  const context: MessageContext = useMemo(
    () => (target ? { title: target.title, date: formatDate(target.date), time: formatTime(target.date), venue: target.venue } : NO_CONTEXT),
    [target],
  );

  const counts = useMemo(
    () => ({
      all: people.length,
      confirmed: people.filter((p) => p.status === "confirmed").length,
      pending: people.filter((p) => p.status === "pending").length,
    }),
    [people],
  );

  // المستلمون الفعليون: رقم صالح بالصيغة الدولية، ومن تكرر بالاسم والرقم نفسيهما يُراسل مرة واحدة
  const audience = useMemo(() => {
    const pool = mode === "custom" ? parseCustomPhones(customPhones) : people.filter((p) => mode === "all" || p.status === mode);
    const seen = new Set<string>();
    const recipients: Recipient[] = [];
    const skipped: SkippedRecipient[] = [];
    let duplicates = 0;
    pool.forEach((person, i) => {
      const phone = normalizePhone(person.phone);
      const name = person.name.trim();
      if (!phone) {
        skipped.push({ id: `skipped-${i}`, name, phone: person.phone?.trim() || null });
        return;
      }
      const id = `${phone}|${name}`;
      if (seen.has(id)) {
        duplicates += 1;
        return;
      }
      seen.add(id);
      recipients.push({ id, name, phone });
    });
    return {
      recipients,
      skipped,
      duplicates,
      invited: pool.filter((p) => p.source === "invited").length,
      registered: pool.filter((p) => p.source === "registered").length,
    };
  }, [mode, customPhones, people]);

  const audienceReady = mode === "custom" || peopleState === "ready";
  const openedSet = useMemo(() => new Set(opened), [opened]);
  const remaining = useMemo(() => audience.recipients.filter((r) => !openedSet.has(r.id)), [audience.recipients, openedSet]);
  const openedCount = audience.recipients.length - remaining.length;
  // إرسال يدوي توقف في منتصفه: يُستأنف ممن لم تُفتح محادثاتهم
  const resuming = manual && audienceReady && openedCount > 0 && remaining.length > 0;

  const variableLabels: Record<VariableKey, string> = {
    name: "اسم الضيف",
    title: `اسم ${words.the}`,
    date: "التاريخ",
    time: "الوقت",
    venue: "المكان",
  };
  const chips = [
    { label: variableLabels.name, token: "{{اسم_الضيف}}" },
    { label: variableLabels.title, token: words.titleToken },
    { label: variableLabels.date, token: "{{التاريخ}}" },
    { label: variableLabels.time, token: "{{الوقت}}" },
    { label: variableLabels.venue, token: "{{المكان}}" },
  ];

  const problems = useMemo(() => templateProblems(message, context), [message, context]);
  const namelessCount = audience.recipients.filter((r) => !r.name).length;
  // المعاينة باسم أول من ستصله الرسالة: عند الاستئناف هو أول من بقي
  const first = (manual ? remaining[0] : undefined) ?? audience.recipients[0];
  const namePending = !first && mode !== "custom" && usesVariable(message, "name");

  // المعاينة تمر من دالة التعبئة نفسها التي تُرسل بها الرسالة، وما لم يُحدَّد بعد يظهر بين «»
  const preview = message.trim()
    ? fillTemplate(message, {
        name: first ? first.name || NAME_FALLBACK : mode === "custom" ? NAME_FALLBACK : `«${variableLabels.name}»`,
        title: context.title || `«${variableLabels.title}»`,
        date: context.date || `«${variableLabels.date}»`,
        time: context.time || `«${variableLabels.time}»`,
        venue: context.venue || `«${variableLabels.venue}»`,
      })
    : "";
  const previewCaption =
    problems.missing.length > 0
      ? target
        ? `ما بين «» لا قيمة له في ${words.the} المختارة`
        : `ما بين «» يُملأ بعد اختيار ${pickWord}`
      : namePending
        ? "يظهر الاسم بعد تحديد المستلمين"
        : first?.name
          ? `كما تصل إلى «${first.name}»`
          : "كما تصل إلى المستلم";

  const chooseTarget = (key: string) => {
    setTargetKey(key);
    setOpened([]);
    setSummary(null);
    setShowSkipped(false);
  };

  const chooseMode = (next: Mode) => {
    setMode(next);
    setShowSkipped(false);
  };

  const insertChip = (token: string) => {
    const el = messageRef.current;
    const start = touchedRef.current && el ? el.selectionStart : message.length;
    const end = touchedRef.current && el ? el.selectionEnd : message.length;
    const before = message.slice(0, start);
    const after = message.slice(end);
    const lead = before && !/\s$/.test(before) ? " " : "";
    const tail = after && !/^\s/.test(after) ? " " : "";
    const caret = before.length + lead.length + token.length;
    setMessage(`${before}${lead}${token}${tail}${after}`);
    touchedRef.current = true;
    requestAnimationFrame(() => {
      if (!el) return;
      // على الجوال لا نفتح لوحة المفاتيح مع كل ضغطة زر
      if (window.matchMedia?.("(pointer: fine)").matches) el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  const handleOpened = (recipient: Recipient, text: string) => {
    setOpened((prev) => (prev.includes(recipient.id) ? prev : [...prev, recipient.id]));
    void logMessage({ userId, phone: recipient.phone, name: recipient.name, message: text, status: "sent", manual: true });
  };

  const handleQueueClosed = (result: QueueResult) => {
    setQueueOpen(false);
    if (!result.finished) return;
    // انتهت الجولة: الإرسال التالي يبدأ من أول القائمة
    setSummary({ kind: "manual", opened: openedCount, passed: remaining.length });
    setOpened([]);
  };

  const sendAutomatically = async (list: Recipient[]) => {
    const ok = await confirmAction({
      title: `إرسال الرسالة إلى ${recipientsLabel(list.length, true)}؟`,
      description: `تُرسل الآن تلقائياً عبر «${meta.label}»، ولا يمكن التراجع بعد الإرسال.`,
      confirmLabel: "إرسال",
    });
    if (!ok) return;

    stopRef.current = false;
    setSending(true);
    setProgress({ done: 0, total: list.length });
    let sent = 0;
    let failed = 0;
    for (const recipient of list) {
      if (stopRef.current) break;
      const text = fillTemplate(message, valuesFor(context, recipient.name));
      const result = await sendViaProvider(recipient.phone, text, recipient.name);
      if (result.ok) sent += 1;
      else failed += 1;
      void logMessage({
        userId, phone: recipient.phone, name: recipient.name, message: text,
        status: result.ok ? "sent" : "failed", error: result.reason,
      });
      setProgress({ done: sent + failed, total: list.length });
    }
    const left = list.length - sent - failed;
    setSending(false);
    setSummary({ kind: "auto", sent, failed, left });
    if (failed === 0 && left === 0) {
      toast.success(`أُرسلت الرسالة إلى ${recipientsLabel(sent, true)}`);
      return;
    }
    const parts = [`أُرسلت ${formatNumber(sent)}`];
    if (failed > 0) parts.push(`فشلت ${formatNumber(failed)}`);
    if (left > 0) parts.push(`لم تُرسل ${formatNumber(left)}`);
    toast.warning(parts.join("، "));
  };

  const startSend = () => {
    if (!message.trim()) {
      toast.error("اكتب نص الرسالة أولاً");
      messageRef.current?.focus();
      return;
    }
    if (hasProblems(problems)) {
      toast.error("في نص الرسالة متغيرات لم تكتمل. التفاصيل تحت خانة النص");
      return;
    }
    if (audience.recipients.length === 0) {
      toast.error("لا يوجد مستلمون بأرقام جوال صالحة");
      return;
    }
    setSummary(null);
    if (!manual) {
      void sendAutomatically(audience.recipients);
      return;
    }
    // فُتحت محادثات الجميع من قبل: الضغط يعني جولة جديدة
    if (remaining.length === 0) setOpened([]);
    setQueueOpen(true);
  };

  const modeOptions: { key: Mode; label: string; count?: number }[] = [
    { key: "all", label: words.all, count: counts.all },
    { key: "confirmed", label: "المؤكدون فقط", count: counts.confirmed },
    { key: "pending", label: words.pending, count: counts.pending },
    { key: "custom", label: "أرقام مخصصة" },
  ];
  const showCounts = !!target && peopleState === "ready";

  const events = targets.filter((t) => t.kind === "event");
  const invitations = targets.filter((t) => t.kind === "invitation");
  const targetItem = (t: Target) => (
    <SelectItem key={t.key} value={t.key}>
      {t.title}
      <span className="text-muted-foreground"> · {formatDateShort(t.date)}{t.cancelled ? " · ملغاة" : ""}</span>
    </SelectItem>
  );

  const sendCount = manual && resuming ? remaining.length : audience.recipients.length;
  const sendLabel = sending
    ? `جارٍ الإرسال: ${formatNumber(progress.done)} من ${formatNumber(progress.total)}`
    : resuming
      ? `متابعة الإرسال (بقي ${formatNumber(sendCount)})`
      : `${manual ? "ابدأ الإرسال" : "إرسال"}${audienceReady ? ` (${recipientsLabel(sendCount)})` : ""}`;

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Panel className="xl:col-span-2" title="إرسال رسالة واتساب" bodyClassName="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="notify-target">{bothScopes ? "اختر الفعالية أو المناسبة" : `اختر ${terms.theEvent}`}</Label>
          {targetsState === "error" ? (
            <InlineError onRetry={loadTargetList}>تعذّر تحميل القائمة.</InlineError>
          ) : (
            <Select value={targetKey} onValueChange={chooseTarget} disabled={sending || targetsState === "loading" || targets.length === 0}>
              <SelectTrigger id="notify-target">
                <SelectValue placeholder={targetsState === "loading" ? "جارٍ التحميل..." : bothScopes ? "اختر فعالية أو مناسبة" : `اختر ${terms.event}`} />
              </SelectTrigger>
              <SelectContent>
                {bothScopes ? (
                  <>
                    {events.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="text-xs font-medium text-muted-foreground">الفعاليات</SelectLabel>
                        {events.map(targetItem)}
                      </SelectGroup>
                    )}
                    {invitations.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="text-xs font-medium text-muted-foreground">المناسبات الخاصة</SelectLabel>
                        {invitations.map(targetItem)}
                      </SelectGroup>
                    )}
                  </>
                ) : (
                  targets.map(targetItem)
                )}
              </SelectContent>
            </Select>
          )}
          {target && (
            <p className={cn(HINT, "flex flex-wrap items-center gap-x-4 gap-y-1")}>
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 flex-none" /> {context.date}، {context.time}</span>
              <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin className="h-3.5 w-3.5 flex-none" /> <span className="truncate">{context.venue || "لم يُحدَّد المكان"}</span></span>
            </p>
          )}
          {targetsState === "ready" && targets.length === 0 && (
            <p className={HINT}>
              {bothScopes ? "لا توجد فعاليات ولا مناسبات بعد." : `لا توجد ${terms.events} بعد.`} يمكنك الإرسال إلى أرقام مخصصة
              {(terms.privateOnly ? canPrivate : canPublic) && (
                <>
                  ، أو <Link to={terms.listPath} className="font-semibold text-primary hover:underline">إنشاء {terms.event}</Link>
                </>
              )}
              .
            </p>
          )}
        </div>

        {canPrivate && kind === "invitation" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/60 p-3.5">
            <p className="min-w-0 flex-1 basis-60 text-[13px] leading-5 text-muted-foreground">
              الدعوات والتذكير برابط كل مدعو الخاص تُرسل من صفحة المناسبة نفسها. هذا التبويب للرسائل العامة، مثل تغيير الموعد أو المكان.
            </p>
            {target?.kind === "invitation" && (
              <Button asChild variant="outline" className="flex-none bg-card">
                <Link to={`/dashboard/invitations/${target.id}`}>افتح صفحة المناسبة <ArrowLeft className="h-4 w-4" /></Link>
              </Button>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <Label id="notify-recipients">المستلمون</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="notify-recipients">
            {modeOptions.map((option) => (
              <Button
                key={option.key}
                type="button"
                variant={mode === option.key ? "soft" : "outline"}
                className="gap-1.5 px-3"
                aria-pressed={mode === option.key}
                disabled={sending}
                onClick={() => chooseMode(option.key)}
              >
                {option.label}
                {showCounts && option.count != null && <span className="text-xs font-medium opacity-70">{formatNumber(option.count)}</span>}
              </Button>
            ))}
          </div>

          {mode === "custom" ? (
            <div className="space-y-1.5">
              <Textarea
                aria-label="أرقام الجوال"
                placeholder="اكتب الأرقام، كل رقم في سطر أو بينها فواصل"
                value={customPhones}
                onChange={(e) => setCustomPhones(e.target.value)}
                rows={3}
                dir="ltr"
                className="placeholder:text-end"
                disabled={sending}
              />
              <p className={HINT}>
                تُقبل الصيغتان <bdi dir="ltr">05XXXXXXXX</bdi> و <bdi dir="ltr">+9665XXXXXXXX</bdi>.
                {audience.recipients.length > 0 && ` أرقام صالحة: ${formatNumber(audience.recipients.length)}.`}
                {audience.duplicates > 0 && ` مكرر: ${formatNumber(audience.duplicates)}.`}
              </p>
              {audience.skipped.length > 0 && (
                <p className={NOTE}>
                  أرقام غير صالحة لن يُرسل لها: <bdi dir="ltr">{audience.skipped.map((s) => s.phone).join(" , ")}</bdi>
                </p>
              )}
            </div>
          ) : !target ? (
            <p className={HINT}>اختر {pickWord} لتظهر قائمة المستلمين.</p>
          ) : peopleState === "error" ? (
            <InlineError onRetry={() => setPeopleReload((n) => n + 1)}>تعذّر تحميل المستلمين.</InlineError>
          ) : peopleState !== "ready" ? (
            <p className={HINT}>جارٍ تحميل المستلمين...</p>
          ) : (
            <div className={cn(HINT, "space-y-1")}>
              <p className="flex items-center gap-1.5 text-[13px] font-semibold leading-5 text-foreground">
                <Users className="h-4 w-4 flex-none text-primary" />
                {audience.recipients.length > 0 ? `${recipientsLabel(audience.recipients.length)} بأرقام جوال صالحة` : "لا يوجد في هذه الفئة مستلمون بأرقام جوال صالحة"}
              </p>
              {target.kind === "event" && (
                <p>من قائمة المدعوين: {formatNumber(audience.invited)}. من المسجّلين بتذاكر: {formatNumber(audience.registered)}.</p>
              )}
              {audience.duplicates > 0 && <p>مكرر بالاسم والرقم نفسيهما: {formatNumber(audience.duplicates)}، ويُرسل له مرة واحدة.</p>}
              {audience.skipped.length > 0 && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showSkipped}
                    onClick={() => setShowSkipped((v) => !v)}
                    className="inline-flex h-10 items-center gap-1 rounded-md font-semibold text-[#9A5F12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    بلا رقم جوال صالح ولن تصلهم الرسالة: {formatNumber(audience.skipped.length)}
                    <ChevronDown className={cn("h-3.5 w-3.5 flex-none transition-transform", showSkipped && "rotate-180")} />
                  </button>
                  {showSkipped && (
                    <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
                      {audience.skipped.map((person) => (
                        <li key={person.id} className="flex items-center justify-between gap-3 px-3.5 py-2 text-[13px] leading-5">
                          <span className="min-w-0 truncate font-medium text-foreground">{person.name || "بلا اسم"}</span>
                          <span className="flex-none">{person.phone ? <bdi dir="ltr">{person.phone}</bdi> : "بلا رقم"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="notify-message">نص الرسالة</Label>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <Button
                key={chip.token}
                type="button"
                variant="soft"
                className="h-10 gap-1 px-3 text-xs sm:h-8 sm:px-2.5 [&_svg]:size-3.5"
                disabled={sending}
                onClick={() => insertChip(chip.token)}
              >
                <Plus /> {chip.label}
              </Button>
            ))}
          </div>
          <Textarea
            id="notify-message"
            ref={messageRef}
            placeholder="اكتب رسالتك هنا. الأزرار أعلاه تدرج اسم الضيف وتفاصيل الموعد تلقائياً"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onFocus={() => { touchedRef.current = true; }}
            rows={6}
            disabled={sending}
          />
          {problems.unknown.length > 0 && (
            <p className={NOTE}>رموز غير معروفة ستصل للمستلم كما هي: <bdi>{problems.unknown.join(" ")}</bdi>. احذفها أو أدرج المتغير من الأزرار أعلاه.</p>
          )}
          {problems.missing.length > 0 && (
            <p className={NOTE}>
              {target
                ? `لا توجد قيمة لـ ${problems.missing.map((key) => `«${variableLabels[key]}»`).join(" و")} في ${words.the} المختارة. أضفها من صفحتها أو احذفها من الرسالة.`
                : `اختر ${pickWord} أولاً لتُملأ: ${problems.missing.map((key) => variableLabels[key]).join("، ")}.`}
            </p>
          )}
          {usesVariable(message, "name") && (mode === "custom" || namelessCount > 0) && (
            <p className={HINT}>
              {mode === "custom" ? "الأرقام المخصصة بلا أسماء" : `${formatNumber(namelessCount)} من المستلمين بلا اسم محفوظ`}، فيُكتب «{NAME_FALLBACK}» مكان الاسم.
            </p>
          )}
        </div>
      </Panel>

      <Panel title="المعاينة والإرسال" bodyClassName="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary"><meta.icon className="h-[17px] w-[17px]" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-[22px]">{meta.label}</p>
            <p className={HINT}>{meta.description}</p>
          </div>
          {onOpenSettings && (
            <button type="button" onClick={onOpenSettings} className={cn(TEXT_LINK, "-my-2 flex-none px-1")}>تغيير</button>
          )}
        </div>

        <div className={cn("flex-1 flex-col gap-2", message ? "flex" : "hidden xl:flex")}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="text-xs font-medium text-muted-foreground">معاينة الرسالة</p>
            {preview && <p className={HINT}>{previewCaption}</p>}
          </div>
          <div className="flex-1 whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-4 text-sm leading-6">
            {preview || <span className="text-muted-foreground">تظهر رسالتك هنا كما ستصل للمستلم.</span>}
          </div>
        </div>

        {sending && (
          <div className="space-y-3 rounded-xl bg-muted/50 p-4" role="status">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">جارٍ الإرسال</span>
              <span className="text-xs text-muted-foreground">{formatNumber(progress.done)} من {formatNumber(progress.total)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#EFEDF2]" role="progressbar" aria-label="تقدم الإرسال" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
            </div>
            <Button type="button" variant="outline" className="w-full bg-card" onClick={() => { stopRef.current = true; }}>إيقاف الإرسال</Button>
          </div>
        )}

        {summary && !sending && (
          <div className="space-y-2.5 rounded-xl bg-muted/50 p-4">
            <p className="text-sm font-semibold">ملخص الإرسال</p>
            {summary.kind === "manual" ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge tone="primary">محادثات فتحتها: {formatNumber(summary.opened)}</StatusBadge>
                  {summary.passed > 0 && <StatusBadge>تخطّيت: {formatNumber(summary.passed)}</StatusBadge>}
                </div>
                <p className={HINT}>يكتمل الإرسال بضغطك زر الإرسال داخل واتساب، ولا يصلنا تأكيد بذلك.</p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge tone="success">أُرسلت: {formatNumber(summary.sent)}</StatusBadge>
                  {summary.failed > 0 && <StatusBadge tone="danger">فشلت: {formatNumber(summary.failed)}</StatusBadge>}
                  {summary.left > 0 && <StatusBadge>لم تُرسل بعد الإيقاف: {formatNumber(summary.left)}</StatusBadge>}
                </div>
                {summary.failed > 0 && <p className={HINT}>تجد سبب كل فشل في السجل، ومنه تعيد الإرسال.</p>}
              </>
            )}
            {onOpenLog && <button type="button" onClick={onOpenLog} className={TEXT_LINK}>عرض السجل</button>}
          </div>
        )}

        <div className="space-y-1.5">
          <Button className="h-11 w-full" onClick={startSend} disabled={sending || !audienceReady || audience.recipients.length === 0}>
            {manual ? <MessageCircle className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            {sendLabel}
          </Button>
          {resuming && (
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <p className={HINT}>فتحت {formatNumber(openedCount)} من {formatNumber(audience.recipients.length)} محادثة.</p>
              <button type="button" onClick={() => { setOpened([]); setSummary(null); }} className={TEXT_LINK}>ابدأ من جديد</button>
            </div>
          )}
        </div>
      </Panel>

      <WhatsAppQueueDialog
        open={queueOpen}
        onClose={handleQueueClosed}
        recipients={remaining}
        skipped={audience.skipped}
        template={message}
        context={context}
        variableLabels={variableLabels}
        onTemplateChange={setMessage}
        onOpened={handleOpened}
      />
    </div>
  );
};

const SendNotification = (props: SendNotificationProps) => {
  const { effectiveUserId } = useEffectiveUser();
  // المسودة وسجل الإرسال مرتبطان بالحساب: ننتظر معرفته، ونبدأ من جديد إن تغيّر
  if (!effectiveUserId) return <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />;
  return <Composer key={effectiveUserId} userId={effectiveUserId} {...props} />;
};

export default SendNotification;
