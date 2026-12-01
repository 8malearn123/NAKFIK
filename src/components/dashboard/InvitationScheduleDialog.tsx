// حوار إلغاء / إعادة جدولة الدعوة الخاصة:
// المدعوون ليسوا مستخدمين مسجلين، لذا يصلهم الإشعار من صفحة دعوتهم نفسها —
// الرابط يعرض تلقائياً اعتذار الإلغاء أو الموعد الجديد، ويوفّر الحوار نصاً
// جاهزاً يرسله المنظم عبر واتساب. كل عملية تُحفظ في سجل الدعوة.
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
import { formatDateTime } from "@/lib/format";
import { toast } from "sonner";
import { CalendarClock, XCircle, Copy, CheckCircle2 } from "lucide-react";

interface ScheduleChange {
  id: string;
  action: "cancelled" | "rescheduled";
  reason: string | null;
  old_event_date: string | null;
  new_event_date: string | null;
  created_at: string;
}

interface Props {
  inv: { id: string; title: string; event_date: string; status: string } | null;
  onOpenChange: (open: boolean) => void;
  onDone: (patch: Record<string, unknown>) => void;
}

// قاعدة بيانات لم تُضف لها أعمدة السبب والموعد السابق بعد: تُحفظ الحالة والموعد فقط، والتنبيه للمطور لا للمستخدم
const warnMissingColumns = () => console.warn("[nakfeek] invitation schedule columns are missing; saved the basic change only");

const fmt = (d: string | null) => (d ? formatDateTime(d) : "—");

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const InvitationScheduleDialog = ({ inv, onOpenChange, onDone }: Props) => {
  const [mode, setMode] = useState<null | "cancel" | "reschedule">(null);
  const [reason, setReason] = useState("");
  const [newDate, setNewDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ScheduleChange[]>([]);
  // نص جاهز للإرسال بعد نجاح العملية
  const [shareText, setShareText] = useState<string | null>(null);

  useEffect(() => {
    if (!inv) return;
    setMode(null);
    setReason("");
    setShareText(null);
    setNewDate(toLocalInput(inv.event_date));
    (async () => {
      const { data } = await (supabase as any)
        .from("invitation_schedule_changes")
        .select("*")
        .eq("invitation_id", inv.id)
        .order("created_at", { ascending: false });
      setLog((data as ScheduleChange[]) || []);
    })();
  }, [inv]);

  if (!inv) return null;

  const writeLog = async (action: "cancelled" | "rescheduled", newEventDate: string | null) => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    await (supabase as any).from("invitation_schedule_changes").insert({
      invitation_id: inv.id,
      action,
      reason: reason.trim() || null,
      old_event_date: inv.event_date,
      new_event_date: newEventDate,
      created_by: u.user.id,
    });
  };

  const doCancel = async () => {
    // الزر الأحمر داخل النافذة مع التنبيه فوقه هو خطوة التأكيد، فلا نافذة تأكيد ثانية
    setBusy(true);
    // مع سبب الإلغاء — ولو العمود غير موجود بعد نحدّث الحالة فقط مع تنبيه
    let { error } = await supabase
      .from("private_invitations")
      .update({ status: "cancelled", cancel_reason: reason.trim() || null } as any)
      .eq("id", inv.id);
    if (error) {
      const retry = await supabase
        .from("private_invitations")
        .update({ status: "cancelled" } as any)
        .eq("id", inv.id);
      error = retry.error;
      if (!error) warnMissingColumns();
    }
    if (!error) await writeLog("cancelled", null);
    setBusy(false);
    if (error) {
      toast.error("تعذّر إلغاء الدعوة");
      return;
    }
    toast.success("أُلغيت المناسبة، ويرى المدعوون الاعتذار عند فتح دعواتهم");
    onDone({ status: "cancelled", cancel_reason: reason.trim() || null });
    setShareText(
      `نعتذر منكم 🙏\nتم إلغاء "${inv.title}" التي كانت مقررة بتاريخ ${fmt(inv.event_date)}.` +
      (reason.trim() ? `\nالسبب: ${reason.trim()}` : "") +
      `\nنشكر تفهمكم ونعتذر عن أي إزعاج، ونتطلع للقائكم في مناسبة قادمة بإذن الله.`
    );
    setMode(null);
  };

  const doReschedule = async () => {
    if (!newDate) {
      toast.error("حدد الموعد الجديد أولاً");
      return;
    }
    const picked = new Date(newDate);
    if (picked.getTime() <= Date.now()) {
      toast.error("اختر موعداً في المستقبل");
      return;
    }
    if (Math.abs(picked.getTime() - new Date(inv.event_date).getTime()) < 60000) {
      toast.error("الموعد الجديد هو نفسه الموعد الحالي");
      return;
    }
    const iso = picked.toISOString();
    setBusy(true);
    const fullPatch = {
      event_date: iso,
      rescheduled_from: inv.event_date,
      reschedule_note: reason.trim() || null,
      cancel_reason: null,
      status: inv.status === "cancelled" ? "active" : inv.status,
    };
    let { error } = await supabase
      .from("private_invitations")
      .update(fullPatch as any)
      .eq("id", inv.id);
    if (error) {
      const retry = await supabase
        .from("private_invitations")
        .update({ event_date: iso } as any)
        .eq("id", inv.id);
      error = retry.error;
      if (!error) warnMissingColumns();
    }
    if (!error) {
      await writeLog("rescheduled", iso);
      // إعادة فتح خيارَي التأكيد والاعتذار: من رد سابقاً (تأكيد أو اعتذار)
      // يرجع لحالة "أُرسلت الدعوة" ليؤكد من جديد على الموعد الجديد
      await supabase
        .from("private_invitation_guests")
        .update({ rsvp_status: "invited", confirmed_at: null } as any)
        .eq("invitation_id", inv.id)
        .in("rsvp_status", ["confirmed", "declined"]);
    }
    setBusy(false);
    if (error) {
      toast.error("تعذّر تحديث الموعد");
      return;
    }
    toast.success("تغيّر الموعد، وفُتح تأكيد الحضور من جديد لكل المدعوين");
    onDone(fullPatch);
    setShareText(
      `تنبيه بتغيير الموعد 📅\nتم تأجيل "${inv.title}" إلى موعد جديد: ${fmt(iso)}.` +
      (reason.trim() ? `\nالسبب: ${reason.trim()}` : "") +
      `\nرابط دعوتكم كما هو ويعرض الموعد الجديد — نرجو تأكيد حضوركم من جديد عبر الرابط. نتشرف بكم.`
    );
    setMode(null);
  };

  return (
    <Dialog open={!!inv} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none">
        <DialogHeader className="px-6 pb-4 pe-12 pt-6 text-start">
          <DialogTitle>{inv.status === "cancelled" ? "إعادة جدولة المناسبة" : "تأجيل أو إلغاء المناسبة"}</DialogTitle>
          <DialogDescription>
            الموعد الحالي: <span className="font-semibold text-foreground">{fmt(inv.event_date)}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
          {shareText ? (
            <>
              <div className="flex items-start gap-2 rounded-xl bg-[#E8F5EE] p-3 text-[13px] leading-5 text-[#0E7A4F]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" />
                تم. صفحة كل مدعو تعرض التحديث تلقائياً. هذا نص جاهز تنسخه لمجموعة واتساب، وتقدر أيضاً إبلاغ كل مدعو برسالة من صفحة المناسبة.
              </div>
              <Textarea value={shareText} onChange={(e) => setShareText(e.target.value)} rows={6} />
            </>
          ) : !mode ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode("cancel")}
                className="rounded-xl bg-muted/50 p-4 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary"><XCircle className="h-[17px] w-[17px]" /></span>
                <span className="mt-3 block text-sm font-bold leading-[22px]">إلغاء المناسبة</span>
                <span className="mt-0.5 block text-xs leading-[18px] text-muted-foreground">
                  رسالة اعتذار رسمية تظهر لكل مدعو يفتح رابط دعوته، مع إمكانية ذكر السبب
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMode("reschedule")}
                className="rounded-xl bg-muted/50 p-4 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary"><CalendarClock className="h-[17px] w-[17px]" /></span>
                <span className="mt-3 block text-sm font-bold leading-[22px]">تغيير الموعد</span>
                <span className="mt-0.5 block text-xs leading-[18px] text-muted-foreground">
                  موعد جديد يظهر تلقائياً في كل الدعوات مع تنبيه واضح بالتغيير
                </span>
              </button>
            </div>
          ) : mode === "cancel" ? (
            <>
              <div className="rounded-xl bg-[#FBECEA] p-3 text-[13px] leading-5 text-[#B42F24]">
                تصبح المناسبة «ملغاة»، وكل مدعو يفتح رابط دعوته يرى رسالة الاعتذار بدل زرَّي التأكيد والاعتذار.
              </div>
              <div className="space-y-1.5">
                <Label>سبب الإلغاء (اختياري، يظهر للمدعوين)</Label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: ظرف طارئ، سنوافيكم بموعد بديل قريباً..."
                  rows={3}
                />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>الموعد الجديد</Label>
                <Input type="datetime-local" className="block" value={newDate} onChange={(e) => setNewDate(e.target.value)} dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label>سبب التأجيل (اختياري، يظهر للمدعوين)</Label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: تعارض مع مناسبة أخرى..."
                  rows={2}
                />
              </div>
              <div className="rounded-xl bg-muted/50 p-3 text-[13px] leading-5 text-muted-foreground">
                تعرض كل الدعوات الموعد الجديد مع تنبيه «تم تغيير الموعد»، وروابط المدعوين تبقى كما هي.
                ويُفتح <b className="font-semibold text-foreground">تأكيد الحضور من جديد</b> لكل من ردّ سابقاً، ليؤكدوا على الموعد الجديد.
              </div>
            </>
          )}

          {/* سجل التعديلات */}
          {log.length > 0 && !shareText && (
            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-[15px] font-bold leading-6">سجل التعديلات</h3>
              <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
                {log.map((l) => (
                  <div key={l.id} className="space-y-1 p-3 text-xs leading-[18px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge tone={l.action === "cancelled" ? "danger" : "primary"}>
                        {l.action === "cancelled" ? "إلغاء" : "إعادة جدولة"}
                      </StatusBadge>
                      <span className="text-muted-foreground">{fmt(l.created_at)}</span>
                    </div>
                    {l.action === "rescheduled" && (
                      <p className="text-muted-foreground">
                        من {fmt(l.old_event_date)} إلى <span className="font-semibold text-foreground">{fmt(l.new_event_date)}</span>
                      </p>
                    )}
                    {l.reason && <p>السبب: {l.reason}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-row flex-wrap gap-2 border-t border-border px-6 py-4">
          {shareText && (
            <Button
              className="flex-1 sm:flex-none"
              onClick={() => {
                navigator.clipboard.writeText(shareText);
                toast.success("نُسخ النص، ألصقه في واتساب");
              }}
            >
              <Copy className="h-4 w-4" /> نسخ النص
            </Button>
          )}
          {!shareText && mode === "cancel" && (
            <Button variant="destructive" className="flex-1 sm:flex-none" onClick={doCancel} disabled={busy}>
              {busy ? "جارٍ الإلغاء..." : "تأكيد إلغاء المناسبة"}
            </Button>
          )}
          {!shareText && mode === "reschedule" && (
            <Button className="flex-1 sm:flex-none" onClick={doReschedule} disabled={busy}>
              {busy ? "جارٍ التحديث..." : "تأكيد التأجيل"}
            </Button>
          )}
          {mode && !shareText && (
            <Button variant="ghost" onClick={() => setMode(null)} disabled={busy}>رجوع</Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>إغلاق</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default InvitationScheduleDialog;
