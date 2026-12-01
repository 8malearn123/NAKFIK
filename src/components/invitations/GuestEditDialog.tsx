import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { GUEST_TIERS, TIER_KEYS, tierOf, type Guest, type Inv } from "@/lib/invitations";
import { normalizePhone } from "@/lib/phone";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, HINT, choiceCls } from "./ui";

interface GuestEditDialogProps {
  guest: Guest | null;
  inv: Inv;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

const REPLIES = [
  { key: "waiting", label: "لم يرد" },
  { key: "confirmed", label: "سيحضر" },
  { key: "declined", label: "اعتذر" },
] as const;
type Reply = (typeof REPLIES)[number]["key"];

/** تعديل بيانات مدعو، وتسجيل رده يدوياً إن أبلغ صاحب المناسبة به خارج الرابط */
const GuestEditDialog = ({ guest, inv, onOpenChange, onSaved }: GuestEditDialogProps) => {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tier, setTier] = useState("regular");
  const [reply, setReply] = useState<Reply>("waiting");
  const [companions, setCompanions] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!guest) return;
    setName(guest.guest_name);
    setPhone(guest.guest_phone || "");
    setTier(tierOf(guest));
    setReply(guest.rsvp_status === "confirmed" ? "confirmed" : guest.rsvp_status === "declined" ? "declined" : "waiting");
    setCompanions(guest.companions_count || 0);
  }, [guest]);

  if (!guest) return null;
  const original: Reply = guest.rsvp_status === "confirmed" ? "confirmed" : guest.rsvp_status === "declined" ? "declined" : "waiting";
  const phoneTyped = phone.trim();
  const phoneOk = !phoneTyped || normalizePhone(phoneTyped) !== null;
  const maxCompanions = inv.allow_companions ? inv.max_companions || 0 : 0;

  const save = async () => {
    if (!name.trim()) return toast.error("اكتب اسم المدعو");
    if (!phoneOk) return toast.error("رقم الجوال غير صحيح");
    setSaving(true);
    const patch: Record<string, unknown> = {
      guest_name: name.trim(),
      guest_phone: phoneTyped ? normalizePhone(phoneTyped) : null,
      guest_tier: tier,
    };
    if (reply !== original || (reply === "confirmed" && companions !== (guest.companions_count || 0))) {
      Object.assign(patch, {
        rsvp_status: reply === "waiting" ? (guest.invite_sent_at ? "invited" : "pending") : reply,
        confirmed_at: reply === "waiting" ? null : reply === original ? guest.confirmed_at : new Date().toISOString(),
        companions_count: reply === "confirmed" ? Math.max(0, Math.min(companions, maxCompanions)) : 0,
      });
    }
    let { error } = await supabase.from("private_invitation_guests").update(patch as any).eq("id", guest.id);
    if (error?.message?.includes("guest_tier")) {
      const { guest_tier: _omit, ...rest } = patch;
      ({ error } = await supabase.from("private_invitation_guests").update(rest as any).eq("id", guest.id));
    }
    setSaving(false);
    if (error) return toast.error("تعذّر حفظ التعديل. حاول مرة أخرى");
    toast.success("حُفظت بيانات المدعو");
    onSaved();
    onOpenChange(false);
  };

  return (
    <Dialog open={!!guest} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-md`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>تعديل المدعو</DialogTitle>
          <DialogDescription>رابط دعوته لا يتغير بتعديل بياناته.</DialogDescription>
        </DialogHeader>
        <div className={DIALOG_BODY}>
          <div className="space-y-1.5">
            <Label htmlFor="guest-name">الاسم</Label>
            <Input id="guest-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guest-phone">رقم الجوال</Label>
            <Input id="guest-phone" dir="ltr" inputMode="tel" className="text-end" placeholder="05XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!phoneOk} />
            {!phoneOk && <p className="text-xs leading-[18px] text-destructive">الرقم غير صحيح. مثال: 0501234567</p>}
          </div>
          <div className="space-y-2">
            <Label>التصنيف</Label>
            <div className="flex flex-wrap gap-2">
              {TIER_KEYS.map((k) => (
                <button key={k} type="button" aria-pressed={tier === k} onClick={() => setTier(k)} className={`${choiceCls(tier === k)} h-9 rounded-lg px-4 text-[13px] font-semibold`}>
                  <bdi>{GUEST_TIERS[k].label}</bdi>
                </button>
              ))}
            </div>
            <p className={HINT}>تراه أنت فقط ولا يظهر للمدعو.</p>
          </div>
          <div className="space-y-2 border-t border-border pt-4">
            <Label>رده على الدعوة</Label>
            <div className="grid grid-cols-3 gap-2">
              {REPLIES.map((r) => (
                <button key={r.key} type="button" aria-pressed={reply === r.key} onClick={() => setReply(r.key)} className={`${choiceCls(reply === r.key)} h-10 rounded-lg text-[13px] font-semibold`}>
                  {r.label}
                </button>
              ))}
            </div>
            <p className={HINT}>يسجّل المدعو رده بنفسه من رابط دعوته. غيّره هنا إن أبلغك به مباشرة.</p>
          </div>
          {reply === "confirmed" && maxCompanions > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="guest-companions">عدد المرافقين (حتى {maxCompanions})</Label>
              <Input id="guest-companions" type="number" min={0} max={maxCompanions} value={companions} onChange={(e) => setCompanions(Math.max(0, Math.min(Number(e.target.value) || 0, maxCompanions)))} />
            </div>
          )}
        </div>
        <DialogFooter className={DIALOG_FOOT}>
          <Button className="flex-1 sm:flex-none" onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} حفظ
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GuestEditDialog;
