import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Copy, ExternalLink, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { fillMessage, inviteUrl, loadMessage, messageForGuest, type Guest, type Inv } from "@/lib/invitations";
import { whatsappUrl } from "@/lib/phone";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, HINT } from "./ui";

interface GuestInviteDialogProps {
  guest: Guest | null;
  inv: Inv;
  onOpenChange: (open: boolean) => void;
  onSent: (guest: Guest, message?: string) => void;
}

/** دعوة مدعو واحد: رمزه ورابطه ورسالة جاهزة تُرسل بواتساب أو تُنسخ */
const GuestInviteDialog = ({ guest, inv, onOpenChange, onSent }: GuestInviteDialogProps) => {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!guest) return;
    // النص الذي عدّله صاحب المناسبة للدعوات يُستخدم لمن لم يرد بعد، ولغيره رسالة تناسب حالته
    const waiting = guest.rsvp_status !== "confirmed" && guest.rsvp_status !== "declined" && !guest.checked_in_at;
    const custom = waiting && inv.status !== "cancelled" ? loadMessage(inv.id, guest.invite_sent_at ? "remind" : "invite") : null;
    setMessage(fillMessage(custom ?? messageForGuest(inv, guest), guest));
  }, [guest, inv]);

  if (!guest) return null;
  const url = inviteUrl(guest.token);
  const wa = whatsappUrl(guest.guest_phone, message);

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
      return true;
    } catch {
      toast.error("تعذّر النسخ من هذا المتصفح");
      return false;
    }
  };

  return (
    <Dialog open={!!guest} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>دعوة {guest.guest_name}</DialogTitle>
          <DialogDescription>رابط ورمز خاصان بهذا المدعو. يفتح منهما دعوته ويؤكد حضوره.</DialogDescription>
        </DialogHeader>
        <div className={DIALOG_BODY}>
          <div className="flex items-center gap-4 rounded-xl bg-muted/50 p-4">
            <div className="flex-none rounded-lg bg-white p-2">
              <QRCodeSVG value={url} size={96} />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <p className="break-all text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{url}</bdi></p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => copy(url, "نُسخ الرابط")}><Copy className="h-4 w-4" /> نسخ الرابط</Button>
                <Button size="sm" variant="ghost" asChild>
                  <a href={url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> معاينة</a>
                </Button>
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="guest-invite-message" className="text-[13px] font-semibold leading-5">الرسالة</label>
            <Textarea id="guest-invite-message" rows={7} value={message} onChange={(e) => setMessage(e.target.value)} className="leading-7" />
            {!wa && <p className={HINT}>{guest.guest_phone ? "رقم الجوال غير صالح لواتساب. صحّحه من «تعديل» أو انسخ الرسالة وأرسلها بنفسك." : "لا يوجد رقم جوال لهذا المدعو. انسخ الرسالة وأرسلها له بالطريقة التي تناسبك."}</p>}
          </div>
        </div>
        <DialogFooter className={DIALOG_FOOT}>
          {wa && (
            <Button asChild className="flex-1 bg-[#128C4B] text-white hover:bg-[#0F7A41] sm:flex-none">
              {/* الإغلاق بعد أن يفتح المتصفح الرابط، لا أثناء الضغطة */}
              <a href={wa} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(() => { onSent(guest, message); onOpenChange(false); }, 0)}>
                <MessageCircle className="h-4 w-4" /> إرسال بواتساب
              </a>
            </Button>
          )}
          <Button
            variant={wa ? "outline" : "default"}
            className="flex-1 sm:flex-none"
            onClick={async () => { if (await copy(message, "نُسخت الرسالة مع الرابط")) { onSent(guest); onOpenChange(false); } }}
          >
            <Copy className="h-4 w-4" /> نسخ الرسالة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GuestInviteDialog;
