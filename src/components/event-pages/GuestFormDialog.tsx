import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, HINT } from "@/components/invitations/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { newRsvpToken, ticketLabel, type EventGuest, type TicketOption } from "./eventGuests";

interface GuestFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  /** المدعو المراد تعديله، أو null لإضافة مدعو جديد */
  guest: EventGuest | null;
  /** القائمة الحالية، للتنبيه إن كان الرقم مسجلاً لمدعو آخر */
  guests: EventGuest[];
  tickets: TicketOption[];
  onSaved: (guest: EventGuest, created: boolean) => void;
}

const NO_TICKET = "none";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** إضافة مدعو واحد أو تعديل بياناته: الاسم، الجوال، البريد وفئة البطاقة */
const GuestFormDialog = ({ open, onOpenChange, eventId, guest, guests, tickets, onSaved }: GuestFormDialogProps) => {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [ticketId, setTicketId] = useState(NO_TICKET);
  // الأخطاء تظهر بعد أول محاولة حفظ، لا أثناء الكتابة
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // حارس فوري: ضغطتان متتاليتان قبل إعادة الرسم لا تضيفان المدعو مرتين
  const submitting = useRef(false);

  useEffect(() => {
    if (!open) return;
    setName(guest?.guest_name ?? "");
    setPhone(guest?.guest_phone ?? "");
    setEmail(guest?.guest_email ?? "");
    setTicketId(guest ? guest.ticket_id ?? NO_TICKET : tickets[0]?.id ?? NO_TICKET);
    setTried(false);
    setSaving(false);
    // تُعبأ الحقول عند الفتح فقط، وتحديث القائمة في الخلفية لا يمسح ما يكتبه المستخدم
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, guest?.id]);

  const nameOk = name.trim().length > 0;
  const normalized = normalizePhone(phone);
  // رقم قديم محفوظ بصيغة لا نعرفها لا يمنع تعديل بقية البيانات ما دام لم يُغيَّر
  const phoneOk = normalized !== null || (!!guest && phone.trim() !== "" && phone.trim() === guest.guest_phone);
  const emailValue = email.trim();
  const emailOk = !emailValue || EMAIL_RE.test(emailValue);
  // الرقم كاملاً بمفتاح الدولة: رقمان من دولتين قد يتطابقان في خاناتهما الأخيرة
  const sameNumber = normalized ? guests.find((g) => g.id !== guest?.id && normalizePhone(g.guest_phone) === normalized) : undefined;
  // فئة محفوظة للمدعو ثم أُوقفت تبقى ظاهرة باسم عام بدل حقل فارغ
  const retiredTicket = ticketId !== NO_TICKET && !tickets.some((t) => t.id === ticketId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!nameOk || !phoneOk || !emailOk || submitting.current || !user) return;
    submitting.current = true;
    setSaving(true);
    const fields = {
      guest_name: name.trim(),
      guest_phone: normalized ?? phone.trim(),
      guest_email: emailValue || null,
      ticket_id: ticketId === NO_TICKET ? null : ticketId,
    };
    const { data, error } = guest
      ? await supabase.from("event_guests").update(fields).eq("id", guest.id).select("*").single()
      : await supabase
          .from("event_guests")
          .insert({ ...fields, event_id: eventId, imported_by: user.id, rsvp_status: "not_sent", rsvp_token: newRsvpToken() })
          .select("*")
          .single();
    submitting.current = false;
    setSaving(false);
    if (error || !data) {
      toast.error(describeError(error, guest ? "تعذّر حفظ التعديل. حاول مرة أخرى" : "تعذّرت إضافة المدعو. حاول مرة أخرى"));
      return;
    }
    toast.success(guest ? "حُفظت بيانات المدعو" : "تمت إضافة المدعو");
    onSaved(data as unknown as EventGuest, !guest);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-md`}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className={DIALOG_HEAD}>
            <DialogTitle>{guest ? "تعديل المدعو" : "إضافة مدعو"}</DialogTitle>
            <DialogDescription>
              {guest ? "رابط دعوته لا يتغير بتعديل بياناته." : "يحصل المدعو على رابط خاص به لتأكيد حضوره."}
            </DialogDescription>
          </DialogHeader>

          <div className={DIALOG_BODY}>
            <div className="space-y-1.5">
              <Label htmlFor="event-guest-name">الاسم</Label>
              <Input
                id="event-guest-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اسم المدعو"
                autoComplete="off"
                aria-invalid={tried && !nameOk}
              />
              {tried && !nameOk && <p className="text-xs leading-[18px] text-destructive">اكتب اسم المدعو</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-guest-phone">رقم الجوال</Label>
              <Input
                id="event-guest-phone"
                dir="ltr"
                inputMode="tel"
                className="text-end"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="05XXXXXXXX"
                autoComplete="off"
                aria-invalid={tried && !phoneOk}
              />
              {tried && !phoneOk ? (
                <p className="text-xs leading-[18px] text-destructive">الرقم غير صحيح. مثال: 0501234567</p>
              ) : sameNumber ? (
                <p className="text-xs leading-[18px] text-[#9A5F12]">هذا الرقم مسجل للمدعو «{sameNumber.guest_name}».</p>
              ) : (
                <p className={HINT}>للأرقام خارج السعودية ابدأ بمفتاح الدولة، مثل <bdi dir="ltr">+971</bdi></p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-guest-email">البريد الإلكتروني (اختياري)</Label>
              <Input
                id="event-guest-email"
                dir="ltr"
                type="email"
                inputMode="email"
                className="text-end"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="off"
                aria-invalid={tried && !emailOk}
              />
              {tried && !emailOk && <p className="text-xs leading-[18px] text-destructive">البريد الإلكتروني غير صحيح</p>}
            </div>

            {(tickets.length > 0 || retiredTicket) && (
              <div className="space-y-1.5">
                <Label htmlFor="event-guest-ticket">فئة البطاقة</Label>
                <Select value={ticketId} onValueChange={setTicketId}>
                  <SelectTrigger id="event-guest-ticket"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {tickets.map((t) => <SelectItem key={t.id} value={t.id}>{ticketLabel(t)}</SelectItem>)}
                    {retiredTicket && <SelectItem value={ticketId}>فئة متوقفة</SelectItem>}
                    <SelectItem value={NO_TICKET}>بلا فئة</SelectItem>
                  </SelectContent>
                </Select>
                <p className={HINT}>تحدد لون البطاقة وفئتها عند المدعو بعد تأكيد حضوره.</p>
              </div>
            )}
          </div>

          <DialogFooter className={DIALOG_FOOT}>
            <Button type="submit" className="flex-1 sm:flex-none" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} {guest ? "حفظ" : "إضافة"}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default GuestFormDialog;
