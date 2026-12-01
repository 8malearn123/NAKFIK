import { useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import { Info, Loader2, Mail, MailCheck, Send, UserPlus } from "lucide-react";

type AccountType = "organizer" | "attendee";

const ACCOUNT_TYPES: Record<AccountType, string> = { organizer: "منظّم فعاليات", attendee: "حاضر" };

const EMPTY_FORM = { email: "", full_name: "", phone: "", account_type: "organizer" as AccountType, org_name: "" };

interface InviteResult {
  email: string;
  name: string;
  type: AccountType;
  orgName: string;
  // الوضع التجريبي لا ينشئ حساباً ولا يرسل بريداً، فتقول البطاقة ذلك بدل ادعاء الإرسال
  demo: boolean;
}

// أخطاء يعيدها الخادم برمز معروف، ولها نص يدل المستخدم على ما يصححه
const INVITE_ERRORS: Record<string, string> = {
  invalid_phone: "رقم الجوال غير صحيح. اكتبه بصيغة +9665XXXXXXXX",
  missing_fields: "أكمل الاسم والبريد الإلكتروني ورقم الجوال",
};
// أخطاء خدمة الحسابات تصل نصاً إنجليزياً، فنتعرف على أشيعها
const INVITE_PATTERNS: { test: RegExp; text: string }[] = [
  { test: /already (been )?registered|email_exists|user already/i, text: "هذا البريد الإلكتروني مسجل مسبقاً" },
  { test: /rate limit/i, text: "أُرسلت دعوات كثيرة في وقت قصير. حاول بعد قليل" },
  { test: /validate email|invalid (email|format)/i, text: "البريد الإلكتروني غير صالح. تأكد من كتابته" },
];
const INVITE_FAILED = "تعذّر إرسال الدعوة. حاول مرة أخرى";

/**
 * يقرأ سبب الفشل من رد الدالة: عند رد غير ناجح يحمل error.context الرد نفسه وفيه { error, message }.
 * النص الخام لا يُعرض، بل يُحوَّل إلى جملة عربية.
 */
const inviteErrorText = async (error: unknown, data: unknown): Promise<string> => {
  let code = "";
  let status = "";
  let detail = "";
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof (context as Response).json === "function") {
    const response = context as Response;
    status = String(response.status ?? "");
    try {
      const body = (await (typeof response.clone === "function" ? response.clone() : response).json()) as { error?: unknown; message?: unknown } | null;
      code = typeof body?.error === "string" ? body.error : "";
      detail = typeof body?.message === "string" ? body.message : "";
    } catch {
      // الرد ليس JSON: نكتفي برمز الحالة
    }
  } else if (context instanceof Error) {
    // تعذّر الوصول للخادم أصلاً
    detail = context.message;
  }
  if (!code) {
    const fromData = (data as { error?: unknown } | null)?.error;
    if (typeof fromData === "string") code = fromData;
  }
  if (INVITE_ERRORS[code]) return INVITE_ERRORS[code];
  const known = INVITE_PATTERNS.find((p) => p.test.test(code));
  if (known) {
    // السجل التقني يبقى للمطور كما في describeError
    console.warn("[nakfeek]", status, code);
    return known.text;
  }
  return describeError({ code: status, message: [code, (error as { message?: string } | null)?.message].filter(Boolean).join(" "), details: detail }, INVITE_FAILED);
};

const InviteUser = () => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);

  const phoneValid = /^\+9665\d{8}$/.test(form.phone.trim());
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const isOrganizer = form.account_type === "organizer";

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!form.full_name.trim()) { toast.error("أدخل الاسم الكامل"); return; }
    if (!emailValid) { toast.error("أدخل بريداً إلكترونياً صحيحاً"); return; }
    if (!phoneValid) { toast.error("أدخل رقم جوال سعودي بصيغة +9665XXXXXXXX"); return; }
    if (isOrganizer && !form.org_name.trim()) { toast.error("أدخل اسم المؤسسة"); return; }

    const payload = {
      email: form.email.trim(),
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      account_type: form.account_type,
      org_name: isOrganizer ? form.org_name.trim() : "",
    };
    setSending(true);
    const { data, error } = await supabase.functions.invoke("admin-invite-user", { body: payload });
    if (error || (data as { error?: unknown } | null)?.error) {
      const text = await inviteErrorText(error, data);
      setSending(false);
      toast.error(text);
      return;
    }
    setSending(false);
    setResult({
      email: payload.email,
      name: payload.full_name,
      type: payload.account_type,
      orgName: payload.org_name,
      demo: (data as { demo?: boolean } | null)?.demo === true,
    });
  };

  const inviteAnother = () => {
    setForm(EMPTY_FORM);
    setResult(null);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="دعوة حساب جديد"
          description="نرسل للمستخدم الجديد بريداً فيه رابط ينشئ منه كلمة المرور ويفعّل حسابه."
        />

        <div className="grid gap-6 xl:grid-cols-3">
          <Panel className="xl:col-span-2">
            {result ? (
              <div className="flex flex-col items-center py-6 text-center" role="status">
                {result.demo ? (
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#FDF3E3] text-[#9A5F12]">
                    <Info className="h-6 w-6" />
                  </span>
                ) : (
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#E8F5EE] text-[#0E7A4F]">
                    <MailCheck className="h-6 w-6" />
                  </span>
                )}
                <p className="mt-4 text-[15px] font-bold leading-6">{result.demo ? "الوضع التجريبي: لم تُرسل دعوة فعلية" : "أُرسلت الدعوة"}</p>
                <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
                  {result.demo ? "في الوضع التجريبي لا يُنشأ الحساب ولا يُرسل بريد إلى" : "أرسلنا رابط التفعيل إلى"}{" "}
                  <bdi dir="ltr" className="font-semibold text-foreground">{result.email}</bdi>
                  {result.demo ? "." : "، ويتفعّل الحساب عندما يفتح صاحبه الرابط وينشئ كلمة المرور."}
                </p>
                <dl className="mt-4 w-full max-w-sm divide-y divide-border/70 rounded-xl bg-muted/50 px-4 text-start text-[13px] leading-5">
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="flex-none text-muted-foreground">الاسم</dt>
                    <dd className="min-w-0 text-end font-semibold">{result.name}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="flex-none text-muted-foreground">نوع الحساب</dt>
                    <dd className="min-w-0 text-end font-semibold">{ACCOUNT_TYPES[result.type]}</dd>
                  </div>
                  {result.orgName && (
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="flex-none text-muted-foreground">المؤسسة</dt>
                      <dd className="min-w-0 text-end font-semibold">{result.orgName}</dd>
                    </div>
                  )}
                </dl>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <Button onClick={inviteAnother}><UserPlus className="h-4 w-4" /> دعوة مستخدم آخر</Button>
                  <Button asChild variant="outline"><Link to="/admin/users">عرض المستخدمين</Link></Button>
                </div>
              </div>
            ) : (
              <form className="space-y-5" onSubmit={handleSend} noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="invite-type">نوع الحساب *</Label>
                    <Select value={form.account_type} onValueChange={(v) => setForm({ ...form, account_type: v as AccountType })} disabled={sending}>
                      <SelectTrigger id="invite-type"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((type) => (
                          <SelectItem key={type} value={type}>{ACCOUNT_TYPES[type]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-name">الاسم الكامل *</Label>
                    <Input id="invite-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="محمد أحمد" autoComplete="off" disabled={sending} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-email">البريد الإلكتروني *</Label>
                    <Input id="invite-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} dir="ltr" type="email" placeholder="user@example.com" autoComplete="off" disabled={sending} />
                  </div>
                  <div className={isOrganizer ? "space-y-2" : "space-y-2 sm:col-span-2"}>
                    <Label htmlFor="invite-phone">رقم الجوال * <span className="text-xs font-normal text-muted-foreground">(لتفعيل إشعارات الواتساب)</span></Label>
                    <Input
                      id="invite-phone"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      dir="ltr"
                      type="tel"
                      placeholder="+966512345678"
                      autoComplete="off"
                      disabled={sending}
                      aria-invalid={!!form.phone && !phoneValid}
                      aria-describedby="invite-phone-hint"
                      className={form.phone && !phoneValid ? "!border-destructive" : ""}
                    />
                    <p id="invite-phone-hint" className="text-xs leading-[18px] text-muted-foreground">
                      الصيغة المطلوبة: <bdi dir="ltr">+9665XXXXXXXX</bdi>، إلزامي لإرسال التذاكر والتنبيهات عبر الواتساب
                    </p>
                  </div>
                  {isOrganizer && (
                    <div className="space-y-2">
                      <Label htmlFor="invite-org">اسم المؤسسة *</Label>
                      <Input id="invite-org" value={form.org_name} onChange={(e) => setForm({ ...form, org_name: e.target.value })} placeholder="شركة الفعاليات المتميزة" autoComplete="off" disabled={sending} aria-describedby="invite-org-hint" />
                      <p id="invite-org-hint" className="text-xs leading-[18px] text-muted-foreground">تُنشأ مؤسسة بهذا الاسم وتُربط بالحساب</p>
                    </div>
                  )}
                </div>

                <Button type="submit" disabled={sending}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {sending ? "جارٍ الإرسال..." : "إرسال رابط الدعوة"}
                </Button>
              </form>
            )}
          </Panel>

          <div className="flex items-start gap-3 self-start rounded-2xl bg-card p-6 shadow-soft">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
              <Mail className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-[22px]">يصل المستخدم بريد فيه رابط لإنشاء كلمة المرور.</p>
              <p className="mt-1 text-[13px] leading-5 text-muted-foreground">بعد التفعيل يدخل بحسابه ويستخدمه مباشرة.</p>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};

export default InviteUser;
