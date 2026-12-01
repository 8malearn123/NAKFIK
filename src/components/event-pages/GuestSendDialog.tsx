import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, PencilLine, RotateCcw } from "lucide-react";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, FOCUS, HINT } from "@/components/invitations/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { EventRow } from "@/hooks/useEventPage";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CHANNELS, TEMPLATE_VARS, channelLinks, eventChannels, fillTemplate, inviteSubject, inviteeCount, linkTarget, rsvpUrl, templateFor,
  type ChannelKey, type EventGuest, type InviteEvent, type SendKind,
} from "./eventGuests";
import { copyText } from "./utils";

interface GuestSendDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: SendKind;
  /** المدعوون المقصودون بهذه الدفعة */
  guests: EventGuest[];
  event: InviteEvent & Pick<EventRow, "invite_channels">;
  /** يُستدعى عند فتح رسالة المدعو، أو عند نسخها (القناة null) */
  onSent: (guest: EventGuest, channel: ChannelKey | null) => void;
}

const TITLES: Record<SendKind, { many: string; one: string; done: string }> = {
  invite: { many: "إرسال الدعوات", one: "إرسال الدعوة", done: "انتهيت من هذه الدفعة" },
  remind: { many: "تذكير من لم يؤكد", one: "تذكير المدعو", done: "انتهيت من التذكير" },
};

/**
 * الإرسال مدعواً مدعواً: رسالة كل مدعو جاهزة، وفتحها يأتي بضغطة من المنظم نفسه،
 * فلا يحجب المتصفح النوافذ كما يحدث عند فتح عشرات المحادثات دفعة واحدة،
 * ولا يُعلَّم مدعو بأنه أُرسل له إلا بعد فتح رسالته فعلاً.
 */
const GuestSendDialog = ({ open, onOpenChange, kind, guests, event, onSent }: GuestSendDialogProps) => {
  // القائمة تُثبَّت عند الفتح حتى لا يتغير ترتيبها مع تحديث حالات المدعوين أثناء الإرسال
  const [queue, setQueue] = useState<EventGuest[]>([]);
  const [unreachable, setUnreachable] = useState<EventGuest[]>([]);
  const [index, setIndex] = useState(0);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<Set<string>>(new Set());
  const [template, setTemplate] = useState("");
  const [editing, setEditing] = useState(false);
  const sendRef = useRef<HTMLAnchorElement>(null);

  const channels = eventChannels(event);
  const subject = inviteSubject(event);
  const original = templateFor(kind, event);

  useEffect(() => {
    if (!open) return;
    const reachable = (g: EventGuest) => channelLinks(channels, g, "", "").length > 0;
    setQueue(guests.filter(reachable));
    setUnreachable(guests.filter((g) => !reachable(g)));
    setIndex(0);
    setDoneIds(new Set());
    setCopied(new Set());
    setEditing(false);
    setTemplate(original);
    // الدفعة تُقرأ مرة واحدة عند الفتح
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // بعد كل انتقال يعود التركيز إلى زر الإرسال، فيكفي Enter للمدعو التالي
  useEffect(() => {
    if (!open || editing) return;
    const frame = requestAnimationFrame(() => sendRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open, editing, index, queue.length]);

  const titles = TITLES[kind];
  const current = queue[index];
  const finished = queue.length > 0 && index >= queue.length;
  const doneCount = doneIds.size;
  const skipped = queue.length - doneCount;
  const isCustom = template.trim() !== original.trim();
  const message = current ? fillTemplate(template, event, current) : "";
  const links = current ? channelLinks(channels, current, message, subject) : [];
  const first = links[0];
  const FirstIcon = first ? CHANNELS[first.channel].icon : null;
  const whatsappOnly = channels.length === 1 && channels[0] === "whatsapp";

  // التحديث يؤجَّل لما بعد الضغطة: لو تغيّر الرابط أثناءها لفتح المتصفح رسالة المدعو التالي
  const openedFor = (guest: EventGuest, channel: ChannelKey) => {
    window.setTimeout(() => {
      setDoneIds((prev) => new Set(prev).add(guest.id));
      onSent(guest, channel);
      setIndex((i) => i + 1);
    }, 0);
  };

  const copyMessage = async (guest: EventGuest) => {
    if (await copyText(fillTemplate(template, event, guest))) {
      setCopied((prev) => new Set(prev).add(guest.id));
      onSent(guest, null);
      toast.success("نُسخت الرسالة مع الرابط");
    } else {
      toast.error(`تعذّر النسخ. رابط الدعوة: ${rsvpUrl(guest.rsvp_token)}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>{guests.length === 1 ? titles.one : titles.many}</DialogTitle>
          <DialogDescription>
            {whatsappOnly
              ? "ترسل من واتسابك أنت: نفتح محادثة كل مدعو والرسالة مكتوبة، وأنت تضغط إرسال."
              : "ترسل من جوالك أو بريدك أنت: نفتح رسالة كل مدعو مكتوبة، وأنت تضغط إرسال."}
          </DialogDescription>
        </DialogHeader>

        <div className={DIALOG_BODY}>
          {queue.length > 1 && (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs leading-[18px] text-muted-foreground">
                <span><b className="text-sm font-bold text-foreground">{formatNumber(doneCount)}</b> من {formatNumber(queue.length)}</span>
                {!finished && <span>بقي {formatNumber(Math.max(queue.length - index, 0))}</span>}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]" role="progressbar" aria-label="تقدم الإرسال" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={doneCount}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(Math.min(index, queue.length) / queue.length) * 100}%` }} />
              </div>
            </div>
          )}

          {queue.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-4 text-center text-sm leading-6 text-muted-foreground">
              {unreachable.length
                ? "لا يمكن مراسلة أحد في هذه الدفعة بالقنوات المحددة. انسخ رسالة كل مدعو من القائمة أدناه."
                : "لا يوجد مدعوون في هذه الدفعة."}
            </p>
          ) : finished ? (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-[#E8F5EE] px-5 py-7 text-center">
              <CheckCircle2 className="h-10 w-10 text-[#0E7A4F]" />
              <p className="text-base font-bold leading-6 text-[#0E7A4F]">{titles.done}</p>
              <p className="text-[13px] leading-5 text-[#0E7A4F]/90">
                {doneCount > 0 ? `فتحت رسائل ${inviteeCount(doneCount)}` : "لم تفتح رسالة أي مدعو"}
                {skipped > 0 && `، وتخطّيت ${formatNumber(skipped)}`}.
              </p>
              {skipped > 0 && (
                <Button
                  variant="outline"
                  className="mt-1"
                  onClick={() => {
                    setQueue((q) => q.filter((g) => !doneIds.has(g.id)));
                    setIndex(0);
                    setDoneIds(new Set());
                  }}
                >
                  <RotateCcw className="h-4 w-4" /> أرسل لمن تخطّيتهم
                </Button>
              )}
            </div>
          ) : (
            current && first && FirstIcon && (
              <div className="rounded-xl bg-muted/50 p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-secondary text-base font-bold text-primary">{current.guest_name.trim().charAt(0)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold leading-6">{current.guest_name}</p>
                    <p className="truncate text-[13px] leading-5 text-muted-foreground">
                      <bdi dir="ltr">{first.channel === "email" ? current.guest_email : current.guest_phone}</bdi>
                    </p>
                  </div>
                  {doneIds.has(current.id) && (
                    <span className="inline-flex flex-none items-center gap-1 text-xs font-semibold text-[#0E7A4F]"><Check className="h-3.5 w-3.5" /> فُتحت رسالته</span>
                  )}
                </div>
                <Button asChild className={cn("mt-4 h-12 w-full text-base", first.channel === "whatsapp" && "bg-[#128C4B] text-white hover:bg-[#0F7A41]")}>
                  <a ref={sendRef} href={first.href} {...linkTarget(first.href)} onClick={() => openedFor(current, first.channel)}>
                    <FirstIcon className="!h-5 !w-5" /> {CHANNELS[first.channel].open}
                  </a>
                </Button>
                {links.length > 1 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className={HINT}>أو عبر</span>
                    {links.slice(1).map((l) => {
                      const Icon = CHANNELS[l.channel].icon;
                      return (
                        <Button key={l.channel} asChild variant="outline" className="flex-1">
                          <a href={l.href} {...linkTarget(l.href)} onClick={() => openedFor(current, l.channel)}>
                            <Icon className="h-4 w-4" /> {CHANNELS[l.channel].label}
                          </a>
                        </Button>
                      );
                    })}
                  </div>
                )}
                {queue.length > 1 && (
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <Button variant="ghost" className="text-muted-foreground" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
                      <ChevronRight className="h-4 w-4" /> السابق
                    </Button>
                    <Button variant="ghost" className="text-muted-foreground" onClick={() => setIndex((i) => i + 1)}>
                      تخطَّ <ChevronLeft className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            )
          )}

          {!finished && queue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold leading-5">نص الرسالة</p>
                {!editing && (
                  <button type="button" onClick={() => setEditing(true)} className={`inline-flex min-h-10 items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-primary hover:underline ${FOCUS}`}>
                    <PencilLine className="h-3.5 w-3.5" /> تعديل النص
                  </button>
                )}
              </div>
              {editing ? (
                <div className="space-y-2">
                  <Textarea rows={7} value={template} onChange={(e) => setTemplate(e.target.value)} className="leading-7" aria-label="نص الرسالة" />
                  <p className={`${HINT} flex flex-wrap items-center gap-1.5`}>
                    تُستبدل ببيانات كل مدعو:
                    {TEMPLATE_VARS.map((v) => <code key={v} className="rounded bg-muted px-1.5 py-0.5"><bdi dir="ltr">{`{${v}}`}</bdi></code>)}
                  </p>
                  <p className={HINT}>التعديل هنا لهذه الدفعة فقط. النص الدائم يُحفظ من «إعدادات الدعوات».</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="soft" onClick={() => setEditing(false)} disabled={!template.trim()}><Check className="h-4 w-4" /> اعتماد النص</Button>
                    {isCustom && <Button variant="ghost" onClick={() => setTemplate(original)}><RotateCcw className="h-4 w-4" /> النص الأصلي</Button>}
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3.5 text-sm leading-6">{message || template}</p>
              )}
            </div>
          )}

          {unreachable.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-[13px] font-semibold leading-5">لا تصلهم القنوات المحددة ({formatNumber(unreachable.length)})</p>
              <p className={HINT}>رقم الجوال غير صالح أو البريد غير مسجل. انسخ رسالة كل مدعو وأرسلها بطريقتك، أو صحّح بياناته من القائمة.</p>
              <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
                {unreachable.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 py-1 pe-1.5 ps-3.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{g.guest_name}</span>
                    <Button variant="ghost" className={cn("px-2.5", copied.has(g.id) && "text-[#0E7A4F]")} onClick={() => copyMessage(g)}>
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
            {finished || queue.length === 0 ? "تم" : queue.length > 1 ? "إغلاق والمتابعة لاحقاً" : "إغلاق"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GuestSendDialog;
