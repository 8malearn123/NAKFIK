// حوار إلغاء الفعالية أو إعادة جدولتها.
// الخادم ينفّذ العملية ويرسل إشعاراً داخل المنصة لكل مسجّل في الفعالية،
// ويحفظ كل عملية في سجل الفعالية (event_schedule_changes).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import StatusBadge from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatDateTime, formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { ArrowRight, Bell, CalendarClock, History, Loader2, XCircle } from "lucide-react";

type Mode = "cancel" | "reschedule";

interface ScheduleChange {
  id: string;
  action: "cancelled" | "rescheduled";
  reason: string | null;
  old_start_date: string | null;
  new_start_date: string | null;
  notified_count: number;
  created_at: string;
}

interface Props {
  event: { id: string; title_ar: string; start_date: string; status: string; type?: string | null } | null;
  // يفتح الحوار مباشرة على أحد الإجراءين بدل شاشة الاختيار
  initialMode?: Mode;
  onOpenChange: (open: boolean) => void;
  onDone: (patch: { status?: string; start_date?: string }) => void;
}

// تنسيق التاريخ للعرض
const fmt = (d: string | null) => (d ? formatDateTime(d) : "غير محدد");

// عدد المسجلين بصياغة عربية صحيحة، مثل: مسجّل واحد، مسجّلَين، 5 مسجّلين، 23 مسجّلاً
const registrants = (count: number) => {
  if (count === 1) return "مسجّل واحد";
  if (count === 2) return "مسجّلَين";
  const tail = count % 100;
  if (tail >= 3 && tail <= 10) return `${formatNumber(count)} مسجّلين`;
  if (tail >= 11) return `${formatNumber(count)} مسجّلاً`;
  return `${formatNumber(count)} مسجّل`;
};

// تحويل تاريخ الفعالية إلى قيمة datetime-local محلية
const toLocalInput = (value: string | number) => {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// حقل الموعد بدقة الدقيقة، فنقارن بها
const minuteOf = (value: string | number) => Math.floor(new Date(value).getTime() / 60_000);

/** سبب رفض الموعد الجديد، أو null إن كان صالحاً */
const newDateProblem = (newDate: string, currentStart: string, now = Date.now()): string | null => {
  if (!newDate || isNaN(new Date(newDate).getTime())) return "حدد الموعد الجديد";
  if (minuteOf(newDate) === minuteOf(currentStart)) return "هذا هو الموعد الحالي. اختر موعداً مختلفاً";
  if (new Date(newDate).getTime() <= now) return "هذا الموعد مضى. اختر موعداً قادماً";
  return null;
};

// رسالة مفهومة للمنظم، والتفاصيل التقنية تبقى في الكونسول
const failureText = (error: unknown, fallback: string) => {
  const e = (error ?? {}) as { message?: string; code?: string };
  const raw = `${e.code ?? ""} ${e.message ?? ""}`;
  if (raw.includes("NOT_AUTHORIZED")) return "ليست لديك صلاحية تعديل هذه الفعالية";
  if (raw.includes("ALREADY_CANCELLED")) return "الفعالية ملغاة مسبقاً";
  if (raw.includes("EVENT_NOT_FOUND")) return "الفعالية غير موجودة. حدّث الصفحة وحاول مرة أخرى";
  // الخدمة غير مهيأة على الخادم: إعادة المحاولة لا تفيد
  if (/PGRST202|schema cache|function/i.test(raw)) {
    console.warn("[nakfeek]", raw.trim());
    return "الإلغاء وإعادة الجدولة غير متاحين حالياً. تواصل مع فريق نكفيك";
  }
  return describeError(error, fallback);
};

const CHOICE = "rounded-xl bg-muted/50 p-4 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

const EventScheduleDialog = ({ event, initialMode, onOpenChange, onDone }: Props) => {
  const [mode, setMode] = useState<Mode | null>(null);
  // الخطوة الأخيرة تعرض ما سيحدث بالضبط قبل التنفيذ
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [newDate, setNewDate] = useState("");
  const [dateTried, setDateTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ScheduleChange[]>([]);
  // عدد من سيصلهم الإشعار، أو null إن تعذّر عدّهم
  const [audience, setAudience] = useState<number | null>(null);

  // القيم الأولية بدل الكائن نفسه: الصفحة قد تمرر كائناً جديداً مع كل رسم
  const eventId = event?.id;
  const eventStart = event?.start_date;
  const cancelled = event?.status === "cancelled";

  // تهيئة الحوار عند فتحه لفعالية
  useEffect(() => {
    if (!eventId || !eventStart) return;
    // الفعالية الملغاة لا تُلغى مرة أخرى، فيبدأ الحوار عند إعادة الجدولة
    setMode(cancelled ? "reschedule" : initialMode ?? null);
    setConfirming(false);
    setReason("");
    setNewDate(toLocalInput(eventStart));
    setDateTried(false);
    setAudience(null);
    setLog([]);
    let alive = true;
    (async () => {
      const [changes, regs] = await Promise.all([
        (supabase as any)
          .from("event_schedule_changes")
          .select("*")
          .eq("event_id", eventId)
          .order("created_at", { ascending: false }),
        // الخادم يُشعر أصحاب التسجيلات غير الملغاة
        supabase
          .from("registrations")
          .select("id", { count: "exact", head: true })
          .eq("event_id", eventId)
          .neq("status", "cancelled"),
      ]);
      if (!alive) return;
      setLog((changes.data as ScheduleChange[]) || []);
      setAudience(regs.error ? null : regs.count ?? null);
    })();
    return () => { alive = false; };
  }, [eventId, eventStart, cancelled, initialMode]);

  if (!event) return null;

  const isPrivate = event.type === "private";
  const dateProblem = mode === "reschedule" ? newDateProblem(newDate, event.start_date) : null;
  const trimmedReason = reason.trim();
  // من يختار بين الإجراءين يستطيع الرجوع إلى الاختيار
  const canChoose = !cancelled;

  const audienceLine = (what: string) => {
    if (audience === 0) return "لا يوجد مسجلون في الفعالية، فلن يُرسل أي إشعار.";
    const who = audience === null ? "كل من سجّل في الفعالية" : registrants(audience);
    return `يصل ${what} إلى ${who} داخل المنصة فقط، دون رسائل واتساب أو بريد.`;
  };

  const next = () => {
    if (mode === "reschedule") {
      setDateTried(true);
      if (dateProblem) return;
    }
    setConfirming(true);
  };

  const back = () => {
    if (confirming) setConfirming(false);
    else setMode(null);
  };

  const doCancel = async () => {
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("cancel_event", {
      p_event_id: event.id,
      p_reason: trimmedReason || null,
    });
    setBusy(false);
    // الخادم يعيد عدد من أُشعروا، وغياب العدد يعني أن الإلغاء لم يُنفَّذ
    if (error || typeof data !== "number") {
      toast.error(failureText(error ?? { message: "function unavailable" }, "تعذّر إلغاء الفعالية. حاول مرة أخرى"));
      return;
    }
    toast.success(data > 0 ? `أُلغيت الفعالية ووصل الإشعار إلى ${registrants(data)}` : "أُلغيت الفعالية. لا يوجد مسجلون لإشعارهم");
    onDone({ status: "cancelled" });
    onOpenChange(false);
  };

  const doReschedule = async () => {
    // قد يمضي الموعد المختار والحوار مفتوح
    if (newDateProblem(newDate, event.start_date)) {
      setConfirming(false);
      setDateTried(true);
      return;
    }
    const iso = new Date(newDate).toISOString();
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("reschedule_event", {
      p_event_id: event.id,
      p_new_start: iso,
      p_reason: trimmedReason || null,
    });
    setBusy(false);
    if (error || typeof data !== "number") {
      toast.error(failureText(error ?? { message: "function unavailable" }, "تعذّر تغيير الموعد. حاول مرة أخرى"));
      return;
    }
    toast.success(data > 0 ? `تغيّر الموعد ووصل الإشعار إلى ${registrants(data)}` : "تغيّر موعد الفعالية. لا يوجد مسجلون لإشعارهم");
    onDone({ start_date: iso, ...(cancelled ? { status: "published" } : {}) });
    onOpenChange(false);
  };

  const title = mode === "cancel" ? "إلغاء الفعالية" : mode === "reschedule" ? "إعادة جدولة الفعالية" : "إلغاء أو إعادة جدولة";

  return (
    <Dialog open={!!event} onOpenChange={(open) => { if (open || !busy) onOpenChange(open); }}>
      <DialogContent dir="rtl" className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none">
        <DialogHeader className="px-6 pb-4 pe-12 pt-6 text-start">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="leading-6">
            «{event.title_ar}»، الموعد الحالي: <span className="font-semibold text-foreground">{fmt(event.start_date)}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
          {!mode ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setMode("cancel")} className={CHOICE}>
                <span className="mb-3 grid h-9 w-9 place-items-center rounded-[10px] bg-[#FBECEA] text-[#B42F24]"><XCircle className="h-[18px] w-[18px]" /></span>
                <p className="text-sm font-bold">إلغاء الفعالية</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">تُلغى الفعالية ويصل المسجلين إشعار اعتذار داخل المنصة</p>
              </button>
              <button type="button" onClick={() => setMode("reschedule")} className={CHOICE}>
                <span className="mb-3 grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary"><CalendarClock className="h-[18px] w-[18px]" /></span>
                <p className="text-sm font-bold">إعادة جدولة</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">موعد جديد للفعالية مع إشعار المسجلين به داخل المنصة</p>
              </button>
            </div>
          ) : confirming ? (
            <div className={`space-y-2.5 rounded-xl p-4 text-[13px] leading-6 ${mode === "cancel" ? "bg-[#FBECEA]" : "bg-muted/60"}`}>
              <p className={`text-sm font-bold ${mode === "cancel" ? "text-[#B42F24]" : ""}`}>
                {mode === "cancel" ? "راجع ما سيحدث قبل تأكيد الإلغاء" : "راجع ما سيحدث قبل تأكيد الموعد"}
              </p>
              <ul className="list-disc space-y-1.5 ps-5 text-foreground">
                {mode === "cancel" ? (
                  <li>تصبح حالة الفعالية «ملغاة»{isPrivate ? "." : " وتختفي من قائمة الفعاليات العامة."}</li>
                ) : (
                  <>
                    <li>ينتقل الموعد إلى <span className="font-semibold">{fmt(newDate)}</span>، وينتقل موعد النهاية إن وُجد بالمدة نفسها.</li>
                    {cancelled && <li>تعود الفعالية منشورة بعد أن كانت ملغاة.</li>}
                  </>
                )}
                <li>{audienceLine(mode === "cancel" ? "إشعار اعتذار" : "إشعار بالموعد الجديد")}</li>
                {isPrivate && <li>المدعوون في قائمة الدعوات لا يصلهم إشعار، فأبلغهم بنفسك.</li>}
                {audience !== 0 && (
                  <li>{trimmedReason ? <>يُذكر في الإشعار السبب الذي كتبته: «{trimmedReason}»</> : "لم تكتب سبباً، فيصل الإشعار دون ذكر السبب."}</li>
                )}
                {mode === "cancel" && <li>لا يُسحب الإشعار بعد إرساله. تستطيع لاحقاً إعادة جدولة الفعالية لتُنشر من جديد.</li>}
              </ul>
            </div>
          ) : mode === "cancel" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="schedule-reason">سبب الإلغاء (اختياري)</Label>
                <Textarea
                  id="schedule-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: ظروف خارجة عن الإرادة، وسنعلن موعداً بديلاً قريباً"
                  rows={3}
                />
                <p className="text-xs leading-[18px] text-muted-foreground">يظهر السبب في إشعار الاعتذار الذي يصل المسجلين.</p>
              </div>
              <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-[13px] leading-5 text-muted-foreground">
                <Bell className="mt-0.5 h-4 w-4 flex-none" /> {audienceLine("إشعار اعتذار")}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {cancelled && (
                <p className="rounded-xl bg-[#FDF3E3] p-3 text-[13px] leading-5 text-[#9A5F12]">
                  الفعالية ملغاة الآن. إعادة جدولتها تعيدها منشورة بالموعد الجديد.
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="schedule-date">الموعد الجديد</Label>
                <Input
                  id="schedule-date"
                  type="datetime-local"
                  value={newDate}
                  min={toLocalInput(Date.now())}
                  onChange={(e) => setNewDate(e.target.value)}
                  dir="ltr"
                  aria-invalid={(dateTried && !!dateProblem) || undefined}
                  aria-describedby="schedule-date-message"
                />
                {dateTried && dateProblem && <p id="schedule-date-message" className="text-xs leading-[18px] text-destructive">{dateProblem}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="schedule-reason">سبب تغيير الموعد (اختياري)</Label>
                <Textarea
                  id="schedule-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: بناءً على طلب الجهة المستضيفة"
                  rows={2}
                />
              </div>
              <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-[13px] leading-5 text-muted-foreground">
                <Bell className="mt-0.5 h-4 w-4 flex-none" /> {audienceLine("إشعار بالموعد الجديد")}{audience !== 0 && " التذاكر الصادرة تبقى صالحة."}
              </p>
            </div>
          )}

          {/* سجل ما سبق من إلغاء وإعادة جدولة */}
          {log.length > 0 && !confirming && (
            <div className="border-t border-border pt-4">
              <p className="mb-2.5 flex items-center gap-1.5 text-[13px] font-bold leading-5">
                <History className="h-4 w-4 text-muted-foreground" /> سجل التعديلات
              </p>
              <div className="space-y-2">
                {log.map((l) => {
                  const notified = Number(l.notified_count) || 0;
                  return (
                    <div key={l.id} className="space-y-1 rounded-xl bg-muted/50 p-3 text-xs leading-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <StatusBadge tone={l.action === "cancelled" ? "danger" : "primary"}>
                          {l.action === "cancelled" ? "إلغاء" : "إعادة جدولة"}
                        </StatusBadge>
                        <span className="text-muted-foreground">{fmt(l.created_at)}</span>
                      </div>
                      {l.action === "rescheduled" && (
                        <p className="text-muted-foreground">
                          من {fmt(l.old_start_date)} إلى <span className="font-semibold text-foreground">{fmt(l.new_start_date)}</span>
                        </p>
                      )}
                      {l.reason && <p>السبب: {l.reason}</p>}
                      <p className="text-muted-foreground">{notified > 0 ? `وصل الإشعار إلى ${registrants(notified)}` : "لم يكن فيها مسجلون لإشعارهم"}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-row flex-wrap gap-2 border-t border-border px-6 py-4 sm:justify-start">
          {mode && !confirming && (
            <Button className="flex-1 sm:flex-none" onClick={next}>متابعة</Button>
          )}
          {mode === "cancel" && confirming && (
            <Button variant="destructive" className="flex-1 sm:flex-none" onClick={doCancel} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? "جارٍ الإلغاء" : "تأكيد إلغاء الفعالية"}
            </Button>
          )}
          {mode === "reschedule" && confirming && (
            <Button className="flex-1 sm:flex-none" onClick={doReschedule} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? "جارٍ تغيير الموعد" : "تأكيد الموعد الجديد"}
            </Button>
          )}
          {mode && (confirming || canChoose) && (
            <Button variant="ghost" onClick={back} disabled={busy}>
              <ArrowRight className="h-4 w-4" /> رجوع
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>إغلاق</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EventScheduleDialog;
