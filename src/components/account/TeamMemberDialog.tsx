import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import Field, { INVALID } from "./Field";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_FORM, DIALOG_HEAD } from "./dialog";
import { TEAM_ROLES, findAccountId, rolePreset, teamPermissions, teamRoleLabel, type AccountLink, type TeamMember, type TeamRole } from "./teamRoles";

interface TeamMemberDialogProps {
  open: boolean;
  // null: إضافة عضو جديد
  member: TeamMember | null;
  organizationId: string;
  invitedBy: string | null;
  members: TeamMember[];
  privateOnly: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (member: TeamMember, info: { added: boolean; link: AccountLink }) => void;
}

type FieldKey = "fullName" | "phone" | "email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// أكثر ما يحتاجه صاحب المناسبة الخاصة من يستقبل المدعوين عند الباب
const defaultRoleFor = (privateOnly: boolean): TeamRole => (privateOnly ? "checkin_staff" : "event_manager");

/** إضافة عضو للفريق أو تعديل بياناته ودوره وصلاحياته */
const TeamMemberDialog = ({ open, member, organizationId, invitedBy, members, privateOnly, onOpenChange, onSaved }: TeamMemberDialogProps) => {
  const allPermissions = teamPermissions(privateOnly);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>(defaultRoleFor(privateOnly));
  const [permissions, setPermissions] = useState<string[]>([]);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const visible = new Set(teamPermissions(privateOnly).map((p) => p.key));
    const startRole: TeamRole = member && TEAM_ROLES.includes(member.role as TeamRole) ? (member.role as TeamRole) : defaultRoleFor(privateOnly);
    setFullName(member?.full_name || "");
    setPhone(member?.phone || "");
    setEmail(member?.email || "");
    setRole(startRole);
    setPermissions(member ? (member.permissions || []).filter((k) => visible.has(k)) : rolePreset(startRole, privateOnly));
    setErrors({});
  }, [open, member, privateOnly]);

  const clearError = (key: FieldKey) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const changeRole = (next: TeamRole) => {
    setRole(next);
    setPermissions(rolePreset(next, privateOnly));
  };

  const togglePermission = (key: string) =>
    setPermissions((p) => (p.includes(key) ? p.filter((x) => x !== key) : [...p, key]));

  const save = async () => {
    if (saving) return;
    const name = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const normalizedPhone = normalizePhone(phone);
    const others = members.filter((m) => m.id !== member?.id);

    const found: Partial<Record<FieldKey, string>> = {};
    if (!name) found.fullName = "اكتب اسم العضو";
    if (!phone.trim()) found.phone = "اكتب رقم الجوال";
    else if (!normalizedPhone) found.phone = "الرقم غير صحيح. مثال: 0501234567";
    if (cleanEmail && !EMAIL_RE.test(cleanEmail)) found.email = "البريد الإلكتروني غير صحيح";
    else if (cleanEmail && others.some((m) => (m.email || "").toLowerCase() === cleanEmail)) found.email = "هذا البريد مضاف لعضو آخر في فريقك";
    setErrors(found);
    const firstBad = (["fullName", "phone", "email"] as FieldKey[]).find((k) => found[k]);
    if (firstBad) {
      document.getElementById(`member-${firstBad}`)?.focus();
      return;
    }

    setSaving(true);

    // الربط بحساب نكفيك يلزم لتعيين العضو على بوابات الفعاليات، فلا يُبحث عنه لحساب الدعوات الخاصة
    const emailUnchanged = !!member && (member.email || "").toLowerCase() === cleanEmail;
    let userId: string | null = emailUnchanged ? member.user_id : null;
    let link: AccountLink = "not-needed";
    if (!privateOnly && cleanEmail) {
      const account = await findAccountId(cleanEmail);
      if (account.failed) link = userId ? "linked" : "unchecked";
      else {
        userId = account.id;
        link = account.id ? "linked" : "no-account";
      }
    }
    // تعديل لا يمس البريد ولا يغيّر حالة الربط لا يحتاج إعادة ذكرها في رسالة الحفظ
    if (member && emailUnchanged && (member.user_id ?? null) === userId) link = "not-needed";
    if (userId && others.some((m) => m.user_id === userId)) {
      setSaving(false);
      setErrors({ email: "صاحب هذا البريد مضاف في فريقك من قبل" });
      document.getElementById("member-email")?.focus();
      return;
    }

    // صلاحيات محفوظة لا تظهر في هذه الباقة تبقى كما هي، فلا يُمسح ما لا يراه المستخدم
    const shown = new Set(allPermissions.map((p) => p.key));
    const hiddenKept = (member?.permissions || []).filter((k) => !shown.has(k));
    const values = {
      full_name: name,
      phone: normalizedPhone,
      email: cleanEmail || null,
      role,
      permissions: [...permissions, ...hiddenKept],
      user_id: userId,
      invite_status: userId ? "accepted" : "pending",
    };

    const { data, error } = member
      ? await supabase.from("team_members").update(values).eq("id", member.id).select().single()
      : await supabase.from("team_members").insert({ ...values, organization_id: organizationId, invited_by: invitedBy }).select().single();
    setSaving(false);
    if (error || !data) {
      toast.error(describeError(error, member ? "تعذّر حفظ التعديلات. حاول مرة أخرى" : "تعذّر إضافة العضو. حاول مرة أخرى"));
      return;
    }
    onSaved(data as TeamMember, { added: !member, link });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-xl`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>{member ? "تعديل العضو" : "إضافة عضو"}</DialogTitle>
          <DialogDescription>
            {privateOnly
              ? "تُحفظ بياناته في قائمة فريقك فقط، ولا تُرسل له دعوة."
              : member
                ? "بريده يربطه بحسابه في نكفيك إن وُجد."
                : "لا تُرسل له دعوة عند الإضافة. بريده يربطه بحسابه في نكفيك إن وُجد."}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className={DIALOG_FORM}
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className={DIALOG_BODY}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الاسم الكامل" htmlFor="member-fullName" required error={errors.fullName}>
                <Input
                  id="member-fullName"
                  value={fullName}
                  onChange={(e) => { setFullName(e.target.value); clearError("fullName"); }}
                  placeholder="مثال: أحمد محمد"
                  autoComplete="off"
                  aria-invalid={!!errors.fullName}
                  className={cn(errors.fullName && INVALID)}
                />
              </Field>
              <Field label="رقم الجوال" htmlFor="member-phone" required error={errors.phone}>
                <Input
                  id="member-phone"
                  value={phone}
                  onChange={(e) => { setPhone(e.target.value); clearError("phone"); }}
                  placeholder="05XXXXXXXX"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="off"
                  aria-invalid={!!errors.phone}
                  className={cn("text-end", errors.phone && INVALID)}
                />
              </Field>
              <Field
                label="البريد الإلكتروني (اختياري)"
                htmlFor="member-email"
                error={errors.email}
                hint={privateOnly ? undefined : "إن كان له حساب في نكفيك بهذا البريد رُبط به، وأمكن تعيينه على بوابات الدخول."}
              >
                <Input
                  id="member-email"
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); clearError("email"); }}
                  placeholder="name@example.com"
                  dir="ltr"
                  inputMode="email"
                  autoComplete="off"
                  aria-invalid={!!errors.email}
                  className={cn("text-end", errors.email && INVALID)}
                />
              </Field>
              <Field label="الدور">
                <Select value={role} onValueChange={(v) => changeRole(v as TeamRole)}>
                  <SelectTrigger aria-label="الدور"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TEAM_ROLES.map((r) => <SelectItem key={r} value={r}>{teamRoleLabel(r, privateOnly)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold leading-5">الصلاحيات</p>
                  <Button type="button" variant="ghost" size="sm" className="-me-3 h-10 text-primary" onClick={() => setPermissions(rolePreset(role, privateOnly))}>
                    استعادة صلاحيات الدور
                  </Button>
                </div>
                <p className="text-xs leading-[18px] text-muted-foreground">توضّح مهام العضو في فريقك، ولا تفتح له دخولاً إلى حسابك.</p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {allPermissions.map((p) => {
                  const checked = permissions.includes(p.key);
                  return (
                    <label
                      key={p.key}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-xl p-3 transition-colors",
                        checked ? "bg-secondary" : "bg-muted/50 hover:bg-muted",
                      )}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => togglePermission(p.key)} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-5">{p.label}</span>
                        <span className="block text-xs leading-[18px] text-muted-foreground">{p.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter className={DIALOG_FOOT}>
            <Button type="submit" className="flex-1 sm:flex-none" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {member ? "حفظ التعديلات" : "إضافة العضو"}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>إلغاء</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default TeamMemberDialog;
