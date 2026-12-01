import { useEffect, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, MessageCircle, PencilLine, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber } from "@/lib/format";
import { whatsappUrl } from "@/lib/phone";
import { cn } from "@/lib/utils";
import {
  fillTemplate, hasProblems, templateProblems, valuesFor,
  type MessageContext, type Recipient, type SkippedRecipient, type VariableKey,
} from "./messaging";

export interface QueueResult {
  // محادثات فُتحت في هذه الجولة
  opened: number;
  total: number;
  // مرّ المستخدم على القائمة كلها، بالفتح أو بالتخطي
  finished: boolean;
}

interface WhatsAppQueueDialogProps {
  open: boolean;
  onClose: (result: QueueResult) => void;
  // أصحاب الأرقام الصالحة، بترتيب الإرسال
  recipients: Recipient[];
  // بلا رقم صالح: لا تُفتح لهم محادثات
  skipped: SkippedRecipient[];
  template: string;
  context: MessageContext;
  // أسماء المتغيرات كما تظهر في الصفحة، لرسالة التنبيه عند نقص أحدها
  variableLabels: Record<VariableKey, string>;
  // يُستدعى عند اعتماد نص معدَّل، فتبقى خانة الرسالة في الصفحة مطابقة لما يُرسل
  onTemplateChange: (template: string) => void;
  // يُستدعى عند فتح محادثة مستلم بضغطة المستخدم
  onOpened: (recipient: Recipient, text: string) => void;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
// ضغطة ثانية خلال هذه المدة تُعد ضغطاً مزدوجاً، لا طلباً لفتح محادثة المستلم التالي
const DOUBLE_PRESS_MS = 700;
const HINT = "text-xs leading-[18px] text-muted-foreground";

/**
 * الإرسال اليدوي عبر واتساب: مستلم واحد في كل مرة ورسالته مكتوبة.
 * كل محادثة تُفتح بضغطة من المستخدم نفسه، فلا يحجب المتصفح النوافذ
 * ولا تُحسب رسالة «مرسلة» وهي لم تُفتح أصلاً.
 */
const WhatsAppQueueDialog = ({ open, onClose, recipients, skipped, template, context, variableLabels, onTemplateChange, onOpened }: WhatsAppQueueDialogProps) => {
  // القائمة والنص يُثبَّتان عند الفتح حتى لا يتغير الترتيب أثناء الإرسال
  const [queue, setQueue] = useState<Recipient[]>([]);
  const [index, setIndex] = useState(0);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [text, setText] = useState("");
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<Set<string>>(new Set());
  const sendRef = useRef<HTMLAnchorElement>(null);
  const lastOpenedAt = useRef(0);

  useEffect(() => {
    if (!open) return;
    lastOpenedAt.current = 0;
    setQueue(recipients);
    setIndex(0);
    setDoneIds(new Set());
    setText(template);
    setEditing(false);
    setCopied(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // بعد كل انتقال يعود التركيز إلى زر واتساب، فيكفي Enter للمستلم التالي
  useEffect(() => {
    if (!open || editing) return;
    const frame = requestAnimationFrame(() => sendRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open, editing, index, queue.length]);

  const current = queue[index];
  const finished = queue.length > 0 && index >= queue.length;
  const doneCount = doneIds.size;
  const passed = queue.length - doneCount;
  const currentText = current ? fillTemplate(text, valuesFor(context, current.name)) : "";
  const draftProblems = templateProblems(draft, context);
  const draftReady = draft.trim().length > 0 && !hasProblems(draftProblems);

  const close = () => onClose({ opened: doneCount, total: queue.length, finished });

  const openChat = (event: MouseEvent, recipient: Recipient, sentText: string) => {
    if (Date.now() - lastOpenedAt.current < DOUBLE_PRESS_MS) {
      event.preventDefault();
      return;
    }
    lastOpenedAt.current = Date.now();
    // التسجيل فوري، فلا يضيع لو انتقل الجوال إلى واتساب قبل أي شيء آخر
    onOpened(recipient, sentText);
    // أما الانتقال للمستلم التالي فبعد انتهاء الضغطة: المتصفح يقرأ رابط الزر بعد معالجتها،
    // ولو تبدّل الرابط قبل ذلك لفُتحت محادثة المستلم التالي بدل الحالي
    const at = index;
    window.setTimeout(() => {
      setDoneIds((prev) => new Set(prev).add(recipient.id));
      setIndex((i) => (i === at ? at + 1 : i));
    }, 0);
  };

  const startEditing = () => {
    setDraft(text);
    setEditing(true);
  };

  const approveDraft = () => {
    if (!draftReady) return;
    setText(draft);
    onTemplateChange(draft);
    setEditing(false);
  };

  const copyMessage = async (person: SkippedRecipient) => {
    try {
      await navigator.clipboard.writeText(fillTemplate(text, valuesFor(context, person.name)));
      setCopied((prev) => new Set(prev).add(person.id));
      toast.success("نُسخت الرسالة");
    } catch {
      toast.error("تعذّر النسخ من هذا المتصفح");
    }
  };

  const retryPassed = () => {
    setQueue((q) => q.filter((r) => !doneIds.has(r.id)));
    setIndex(0);
    setDoneIds(new Set());
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      {/* زر الإغلاق المشترك صغير على الجوال، فنعطيه هنا مساحة لمس كاملة */}
      <DialogContent
        dir="rtl"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none [&>button]:end-3 [&>button]:top-3 [&>button]:grid [&>button]:h-10 [&>button]:w-10 [&>button]:place-items-center"
      >
        <DialogHeader className="px-6 pb-4 pe-14 pt-6 text-start">
          <DialogTitle>الإرسال من واتساب جوالك</DialogTitle>
          <DialogDescription>نفتح محادثة كل مستلم والرسالة مكتوبة، وأنت تضغط إرسال داخل واتساب.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
          {queue.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs leading-[18px] text-muted-foreground">
                <span><b className="text-sm font-bold text-foreground">{formatNumber(doneCount)}</b> من {formatNumber(queue.length)}</span>
                {!finished && <span>بقي {formatNumber(Math.max(queue.length - index, 0))}</span>}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]" role="progressbar" aria-label="تقدم الإرسال" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={Math.min(index, queue.length)}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(Math.min(index, queue.length) / queue.length) * 100}%` }} />
              </div>
            </div>
          )}

          {queue.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-4 text-center text-sm text-muted-foreground">
              {skipped.length ? "لا يوجد في هذه القائمة مستلمون بأرقام جوال صالحة." : "لا يوجد مستلمون في هذه القائمة."}
            </p>
          ) : finished ? (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-[#E8F5EE] px-5 py-7 text-center">
              <CheckCircle2 className="h-10 w-10 text-[#0E7A4F]" />
              <p className="text-base font-bold leading-6 text-[#0E7A4F]">انتهت القائمة</p>
              <p className="text-[13px] leading-5 text-[#0E7A4F]/90">
                المحادثات التي فتحتها: {formatNumber(doneCount)} من {formatNumber(queue.length)}
                {passed > 0 && `، وتخطّيت ${formatNumber(passed)}`}. تجد كل محادثة فتحتها في تبويب السجل.
              </p>
              {passed > 0 && (
                <Button variant="outline" className="mt-1" onClick={retryPassed}>
                  <RotateCcw className="h-4 w-4" /> أرسل لمن تخطّيتهم
                </Button>
              )}
            </div>
          ) : (
            current && (
              <div className="rounded-xl bg-muted/50 p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-secondary text-base font-bold text-primary">
                    {current.name.charAt(0) || <MessageCircle className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    {current.name && <p className="truncate text-base font-bold leading-6">{current.name}</p>}
                    <p className={cn("leading-5", current.name ? "text-[13px] text-muted-foreground" : "text-base font-bold")}><bdi dir="ltr">{current.phone}</bdi></p>
                  </div>
                  {doneIds.has(current.id) && <span className="flex-none text-xs font-semibold leading-[18px] text-[#0E7A4F]">فُتحت محادثته</span>}
                </div>
                {editing ? (
                  <Button disabled className="mt-4 h-12 w-full bg-[#128C4B] text-base text-white">
                    <MessageCircle className="!h-5 !w-5" /> اعتمد النص أولاً
                  </Button>
                ) : (
                  <Button asChild className="mt-4 h-12 w-full bg-[#128C4B] text-base text-white hover:bg-[#0F7A41]">
                    <a ref={sendRef} href={whatsappUrl(current.phone, currentText) ?? "#"} target="_blank" rel="noreferrer" onClick={(event) => openChat(event, current, currentText)}>
                      <MessageCircle className="!h-5 !w-5" /> افتح واتساب وأرسل
                    </a>
                  </Button>
                )}
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <Button variant="ghost" className="text-muted-foreground" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
                    <ChevronRight className="h-4 w-4" /> السابق
                  </Button>
                  <Button variant="ghost" className="text-muted-foreground" onClick={() => setIndex((i) => i + 1)}>
                    تخطَّ <ChevronLeft className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )
          )}

          {!finished && queue.length > 0 && (
            <div className="space-y-2">
              <div className="flex min-h-10 items-center justify-between gap-2">
                <p className="text-[13px] font-semibold leading-5">نص الرسالة</p>
                {!editing && (
                  <button type="button" onClick={startEditing} className={`inline-flex h-10 items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-primary hover:underline ${FOCUS}`}>
                    <PencilLine className="h-3.5 w-3.5" /> تعديل النص
                  </button>
                )}
              </div>
              {editing ? (
                <div className="space-y-2">
                  <Textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} className="leading-7" aria-label="نص الرسالة" />
                  {draftProblems.missing.length > 0 && (
                    <p className="text-xs leading-[18px] text-[#9A5F12]">لا توجد قيمة لهذه المتغيرات: {draftProblems.missing.map((key) => variableLabels[key]).join("، ")}. احذفها من النص.</p>
                  )}
                  {draftProblems.unknown.length > 0 && (
                    <p className="text-xs leading-[18px] text-[#9A5F12]">رموز غير معروفة ستصل كما هي: <bdi>{draftProblems.unknown.join(" ")}</bdi>. احذفها أو صحّحها.</p>
                  )}
                  <p className={HINT}>التعديل يسري على من بقي في القائمة.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="soft" disabled={!draftReady} onClick={approveDraft}><Check className="h-4 w-4" /> اعتماد النص</Button>
                    <Button variant="ghost" onClick={() => setEditing(false)}>إلغاء</Button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3.5 text-sm leading-6">{currentText}</p>
              )}
            </div>
          )}

          {skipped.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-[13px] font-semibold leading-5">بلا رقم جوال صالح ({formatNumber(skipped.length)})</p>
              <p className={HINT}>لن تُفتح لهم محادثات. صحّح أرقامهم، أو انسخ رسالة كل واحد وأرسلها له بطريقة أخرى.</p>
              <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
                {skipped.map((person) => (
                  <li key={person.id} className="flex min-h-11 items-center gap-3 px-3.5 py-1">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <span className="font-medium">{person.name || "بلا اسم"}</span>
                      <span className="ms-2 text-xs text-muted-foreground">{person.phone ? <bdi dir="ltr">{person.phone}</bdi> : "بلا رقم"}</span>
                    </span>
                    {person.name && (
                      <Button variant="ghost" className={cn("px-2", copied.has(person.id) && "text-[#0E7A4F]")} onClick={() => copyMessage(person)}>
                        {copied.has(person.id) ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied.has(person.id) ? "نُسخت" : "نسخ الرسالة"}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="flex-row flex-wrap gap-2 border-t border-border px-6 py-4 sm:justify-start">
          <Button variant={finished || queue.length === 0 ? "default" : "outline"} className="flex-1 sm:flex-none" onClick={close}>
            {finished || queue.length === 0 ? "تم" : "إغلاق والمتابعة لاحقاً"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsAppQueueDialog;
