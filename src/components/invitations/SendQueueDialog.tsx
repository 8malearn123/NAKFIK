import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, MessageCircle, PencilLine, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber } from "@/lib/format";
import { NAME_TOKEN, defaultMessage, fillMessage, guestsOf, inviteUrl, loadMessage, saveMessage, type Guest, type Inv, type MessageKind } from "@/lib/invitations";
import { isValidPhone, whatsappUrl } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, FOCUS, HINT } from "./ui";

interface SendQueueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inv: Inv;
  // المدعوون المقصودون بهذه الدفعة
  guests: Guest[];
  kind: MessageKind;
  // يُستدعى عند فتح محادثة المدعو أو نسخ رابطه، مع نص الرسالة كما أُرسل
  onSent: (guest: Guest, message?: string) => void;
}

const TITLES: Record<MessageKind, { title: string; done: string }> = {
  invite: { title: "إرسال الدعوات", done: "أُرسلت الدعوات" },
  remind: { title: "تذكير من لم يردّوا", done: "أُرسل التذكير" },
  thanks: { title: "شكر الحاضرين", done: "أُرسل الشكر" },
  notice: { title: "إبلاغ المدعوين", done: "أُبلغ المدعوون" },
};

/**
 * طابور الإرسال عبر واتساب: مدعو واحد في كل مرة ورسالته جاهزة.
 * الإرسال من واتساب صاحب المناسبة نفسه، وكل فتح محادثة يأتي بضغطة منه،
 * فلا يحجب المتصفح النوافذ كما يحدث عند فتح عشرات المحادثات دفعة واحدة.
 */
const SendQueueDialog = ({ open, onOpenChange, inv, guests, kind, onSent }: SendQueueDialogProps) => {
  // القائمة تُثبَّت عند الفتح حتى لا يتغير ترتيبها مع تحديث حالات المدعوين أثناء الإرسال
  const [queue, setQueue] = useState<Guest[]>([]);
  // من لا رقم صالحاً لهم، مثبَّتون عند الفتح أيضاً
  const [noPhone, setNoPhone] = useState<Guest[]>([]);
  const [index, setIndex] = useState(0);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [template, setTemplate] = useState("");
  const [editing, setEditing] = useState(false);
  const sendRef = useRef<HTMLAnchorElement>(null);

  // بعد كل انتقال يعود التركيز إلى زر واتساب، فيكفي Enter للمدعو التالي.
  // على شاشات اللمس لا لوحة مفاتيح، والتركيز التلقائي يرسم حلقة حول الزر بلا فائدة
  useEffect(() => {
    if (!open || !window.matchMedia("(pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => sendRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open, index, queue.length]);

  useEffect(() => {
    if (!open) return;
    setQueue(guests.filter((g) => isValidPhone(g.guest_phone)));
    setNoPhone(guests.filter((g) => !isValidPhone(g.guest_phone)));
    setIndex(0);
    setDoneIds(new Set());
    setEditing(false);
    setTemplate(loadMessage(inv.id, kind) ?? defaultMessage(kind, inv));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, inv.id]);

  const [copied, setCopied] = useState<Set<string>>(new Set());
  useEffect(() => { if (open) setCopied(new Set()); }, [open]);

  const meta = TITLES[kind];
  const current = queue[index];
  const finished = queue.length > 0 && index >= queue.length;
  const doneCount = doneIds.size;
  const original = defaultMessage(kind, inv);
  const isCustom = template.trim() !== original.trim();

  const markDone = (g: Guest) => {
    setDoneIds((prev) => new Set(prev).add(g.id));
    onSent(g, fillMessage(template, g));
    setIndex((i) => i + 1);
  };

  const copyLink = async (g: Guest) => {
    try {
      await navigator.clipboard.writeText(fillMessage(template, g));
      setCopied((prev) => new Set(prev).add(g.id));
      onSent(g);
      toast.success("نُسخت الرسالة مع الرابط");
    } catch {
      toast.error(`تعذّر النسخ. الرابط: ${inviteUrl(g.token)}`);
    }
  };

  const saveTemplate = () => {
    saveMessage(inv.id, kind, isCustom ? template : null);
    setEditing(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>{meta.title}</DialogTitle>
          <DialogDescription>ترسل من واتسابك أنت: نفتح محادثة كل مدعو والرسالة مكتوبة، وأنت تضغط إرسال.</DialogDescription>
        </DialogHeader>

        <div className={DIALOG_BODY}>
          {queue.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs leading-[18px] text-muted-foreground">
                <span><b className="text-sm font-bold text-foreground">{formatNumber(doneCount)}</b> من {formatNumber(queue.length)}</span>
                {!finished && <span>بقي {formatNumber(Math.max(queue.length - index, 0))}</span>}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={doneCount}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(Math.min(index, queue.length) / queue.length) * 100}%` }} />
              </div>
            </div>
          )}

          {queue.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-4 text-center text-sm text-muted-foreground">
              {noPhone.length ? "لا يوجد في هذه الدفعة مدعوون بأرقام جوال صالحة. انسخ روابطهم من القائمة أدناه." : "لا يوجد مدعوون في هذه الدفعة."}
            </p>
          ) : finished ? (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-[#E8F5EE] px-5 py-7 text-center">
              <CheckCircle2 className="h-10 w-10 text-[#0E7A4F]" />
              <p className="text-base font-bold leading-6 text-[#0E7A4F]">{meta.done}</p>
              <p className="text-[13px] leading-5 text-[#0E7A4F]/90">
                فتحنا محادثات {guestsOf(doneCount)}
                {queue.length - doneCount > 0 && `، وتخطّيت ${formatNumber(queue.length - doneCount)}`}. تظهر الردود في صفحة المناسبة فور وصولها.
              </p>
              {queue.length - doneCount > 0 && (
                <Button variant="outline" size="sm" className="mt-1" onClick={() => { setQueue((q) => q.filter((g) => !doneIds.has(g.id))); setIndex(0); setDoneIds(new Set()); }}>
                  <RotateCcw className="h-4 w-4" /> أرسل لمن تخطّيتهم
                </Button>
              )}
            </div>
          ) : (
            current && (
              <div className="rounded-xl bg-muted/50 p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-secondary text-base font-bold text-primary">{current.guest_name.trim().charAt(0)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold leading-6">{current.guest_name}</p>
                    <p className="text-[13px] leading-5 text-muted-foreground"><bdi dir="ltr">{current.guest_phone}</bdi></p>
                  </div>
                </div>
                <Button asChild className="mt-4 h-12 w-full bg-[#128C4B] text-base text-white hover:bg-[#0F7A41]">
                  {/* الانتقال للمدعو التالي يؤجَّل لحظة: لو تغيّر الرابط أثناء الضغطة لفتح المتصفح محادثة المدعو التالي */}
                  <a ref={sendRef} href={whatsappUrl(current.guest_phone, fillMessage(template, current)) ?? "#"} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(() => markDone(current), 0)}>
                    <MessageCircle className="!h-5 !w-5" /> افتح واتساب وأرسل
                  </a>
                </Button>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
                    <ChevronRight className="h-4 w-4" /> السابق
                  </Button>
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setIndex((i) => i + 1)}>
                    تخطَّ <ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )
          )}

          {!finished && queue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold leading-5">نص الرسالة</p>
                {!editing && (
                  <button type="button" onClick={() => setEditing(true)} className={`inline-flex items-center gap-1 rounded-md text-[13px] font-semibold text-primary hover:underline ${FOCUS}`}>
                    <PencilLine className="h-3.5 w-3.5" /> تعديل النص
                  </button>
                )}
              </div>
              {editing ? (
                <div className="space-y-2">
                  <Textarea rows={6} value={template} onChange={(e) => setTemplate(e.target.value)} className="leading-7" aria-label="نص الرسالة" />
                  <p className={HINT}>اكتب <bdi className="font-semibold text-foreground">{NAME_TOKEN}</bdi> حيث تريد اسم المدعو. رابط دعوته يُضاف آخر الرسالة تلقائياً.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="soft" onClick={saveTemplate}><Check className="h-4 w-4" /> اعتماد النص</Button>
                    {isCustom && <Button size="sm" variant="ghost" onClick={() => setTemplate(original)}><RotateCcw className="h-4 w-4" /> النص الأصلي</Button>}
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3.5 text-sm leading-6">{current ? fillMessage(template, current) : template}</p>
              )}
            </div>
          )}

          {noPhone.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-[13px] font-semibold leading-5">بلا رقم جوال صالح ({formatNumber(noPhone.length)})</p>
              <p className={HINT}>انسخ رسالة كل واحد وأرسلها له بالطريقة التي تناسبك.</p>
              <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
                {noPhone.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 px-3.5 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{g.guest_name}</span>
                    <Button size="sm" variant="ghost" className={cn("h-8 px-2", copied.has(g.id) && "text-[#0E7A4F]")} onClick={() => copyLink(g)}>
                      {copied.has(g.id) ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied.has(g.id) ? "نُسخت" : "نسخ"}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className={DIALOG_FOOT}>
          <Button variant={finished || queue.length === 0 ? "default" : "outline"} className="flex-1 sm:flex-none" onClick={() => onOpenChange(false)}>
            {finished || queue.length === 0 ? "تم" : "إغلاق والمتابعة لاحقاً"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SendQueueDialog;
