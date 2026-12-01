import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BrandLogo from "@/components/brand/BrandLogo";
import { User, Building2, Mail, Lock, Phone, ArrowLeft, ArrowRight, Calendar, Heart, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import type { PlanScope } from "@/hooks/usePlanScope";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { normalizePhone } from "@/lib/phone";
import { getReturnPath } from "@/lib/returnPath";

// صاحب مناسبة خاصة (زواج، تخرج…) حسابه منظِّم بباقة الدعوات الخاصة، لكن بلا بيانات مؤسسة ولا بنك
type Kind = "host" | "organizer" | "attendee";
const KINDS: Kind[] = ["host", "organizer", "attendee"];

const Register = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  // روابط الصفحة الرئيسية تفتح النموذج المناسب مباشرة: /register?as=host
  const [kind, setKind] = useState<Kind | null>(() => {
    const as = new URLSearchParams(window.location.search).get("as") as Kind | null;
    if (!as || !KINDS.includes(as)) return null;
    return as === "organizer" && !PUBLIC_EVENTS_ENABLED ? "host" : as;
  });
  const accountType = kind === "attendee" ? "attendee" : kind ? "organizer" : null;
  // منظم الفعاليات يختار بين العامة والشاملة؛ صاحب المناسبة باقته الدعوات الخاصة
  const [eventsScope, setEventsScope] = useState<PlanScope | null>(null);
  const planScope: PlanScope | null = kind === "host" ? "private" : eventsScope;
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    bankName: "",
    iban: "",
    accountHolder: "",
    phone: "",
    password: "",
    confirmPassword: "",
    orgName: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.password !== formData.confirmPassword) {
      toast.error(t("pgAuth.common.passwordMismatch"));
      return;
    }

    if (formData.password.length < 6) {
      toast.error(t("pgAuth.common.passwordMinLength"));
      return;
    }

    // البريد الإلكتروني إلزامي وصحيح لجميع أنواع الحسابات
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      toast.error(t("pgAuth.register.emailInvalid"));
      return;
    }

    // رقم الجوال إلزامي لجميع الحسابات، ويُحفظ بالصيغة الدولية مهما كانت طريقة كتابته
    const phone = normalizePhone(formData.phone);
    if (!phone) {
      toast.error(t("pgAuth.register.phoneRequired"));
      return;
    }

    // منظم الفعاليات العامة: البيانات المالية إلزامية منذ التسجيل لأنها تُستخدم للتسويات.
    // صاحب المناسبة الخاصة لا تسويات له، فلا يُطلب منه شيء منها
    if (kind === "organizer") {
      if (!planScope) {
        toast.error(t("pgAuth.register.planRequired"));
        return;
      }
      if (!formData.bankName.trim() || !formData.iban.trim() || !formData.accountHolder.trim()) {
        toast.error(t("pgAuth.register.bankRequired"));
        return;
      }
      const iban = formData.iban.replace(/\s/g, "").toUpperCase();
      if (!/^SA\d{22}$/.test(iban)) {
        toast.error(t("pgAuth.register.ibanInvalid"));
        return;
      }
    }

    const returnPath = getReturnPath(window.location.search);
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: {
          emailRedirectTo: window.location.origin + (returnPath || ""),
          data: {
            full_name: formData.fullName,
            account_type: accountType || "attendee",
          },
        },
      });

      if (error) {
        if (error.message.includes("already registered")) {
          toast.error(t("pgAuth.register.toastEmailRegistered"));
        } else {
          toast.error(error.message);
        }
        return;
      }

      if (data.user) {
        // Update profile with extra fields
        // صاحب المناسبة: اسمه هو اسم حسابه، ويغيّره لاحقاً من الإعدادات إن أراد
        const orgName = kind === "host" ? formData.fullName.trim() : formData.orgName.trim();
        await supabase.from("profiles").update({
          phone,
          org_name: accountType === "organizer" ? orgName : null,
        }).eq("id", data.user.id);

        // Auto-create organization for organizers
        if (accountType === "organizer" && orgName) {
          const orgPayload = kind === "host"
            ? { name: orgName, owner_id: data.user.id, phone }
            : {
                name: orgName,
                owner_id: data.user.id,
                bank_name: formData.bankName.trim(),
                iban: formData.iban.replace(/\s/g, "").toUpperCase(),
                bank_account_holder: formData.accountHolder.trim(),
              };
          // مع الباقة المختارة — ولو عمود plan_scope غير موجود بعد نحفظ بدونه حتى لا يفشل التسجيل
          const { error: orgErr } = await supabase.from("organizations").insert({
            ...orgPayload,
            plan_scope: planScope,
          } as any);
          if (orgErr) {
            await supabase.from("organizations").insert(orgPayload as any);
          }
        }

        if (data.session) {
          toast.success(t("pgAuth.register.toastSuccess"));
          if (returnPath) {
            navigate(returnPath);
          } else if (accountType === "organizer") {
            navigate("/dashboard");
          } else {
            navigate("/my/profile");
          }
        } else {
          toast.success(t("pgAuth.register.toastSuccessConfirm"));
          navigate(returnPath ? `/login?return=${encodeURIComponent(returnPath)}` : "/login");
        }
      }
    } catch (err: any) {
      toast.error(t("pgAuth.common.errorUnexpected"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex font-cairo">
      {/* Right side - Purple branding */}
      <div className="hidden lg:flex lg:w-1/2 gradient-hero items-center justify-center p-12 relative overflow-hidden">
        <div className="absolute top-20 end-10 w-20 h-20 rounded-full bg-accent/20 animate-float" />
        <div className="absolute bottom-32 start-20 w-14 h-14 rounded-full bg-teal/20 animate-float" style={{ animationDelay: "1s" }} />
        <div className="absolute -top-20 -start-20 w-96 h-96 rounded-full bg-purple-glow/10 blur-3xl" />
        <div className="absolute inset-0 bg-brand-pattern opacity-40" />
        <div className="brand-slash absolute top-[22%] -end-[15%] w-[75%] h-6 opacity-90" />
        <div className="brand-slash absolute bottom-[18%] -start-[20%] w-[60%] h-3 opacity-40" />

        <div className="text-center relative z-10">
          <BrandLogo tone="white" alt={t("pgAuth.common.brandAlt")} className="h-28 mx-auto mb-10 drop-shadow-[0_10px_30px_rgba(0,0,0,0.25)]" />
          <h2 className="text-primary-foreground font-bold text-3xl mb-4">{t("pgAuth.register.brandTitle")}</h2>
          <p className="text-primary-foreground/70 text-lg max-w-md">
            {t("pgAuth.register.brandSubtitle")}
          </p>
        </div>
      </div>

      {/* Left side - Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-background">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex justify-center mb-8">
            <Link to="/">
              <BrandLogo alt={t("pgAuth.common.brandAlt")} className="h-16" />
            </Link>
          </div>

          <div className="mb-8">
            <h1 className="font-bold text-2xl text-foreground mb-2">{t("pgAuth.register.title")}</h1>
            <p className="text-muted-foreground text-sm">
              {t("pgAuth.register.haveAccount")}{" "}
              <Link to={`/login${window.location.search}`} className="text-primary font-semibold hover:underline">
                {t("pgAuth.register.loginLink")}
              </Link>
            </p>
          </div>

          {/* Account type selection */}
          {!kind ? (
            <div className="space-y-3">
              <p className="mb-4 font-semibold text-foreground">{t("pgAuth.register.chooseType")}</p>
              {([
                { key: "host" as Kind, Icon: Heart, title: t("pgAuth.register.hostTitle"), desc: t("pgAuth.register.hostDesc"), show: true },
                { key: "organizer" as Kind, Icon: Building2, title: t("pgAuth.register.organizerTitle"), desc: t("pgAuth.register.organizerDesc"), show: PUBLIC_EVENTS_ENABLED },
                { key: "attendee" as Kind, Icon: User, title: t("pgAuth.register.attendeeTitle"), desc: t("pgAuth.register.attendeeDesc"), show: true },
              ]).filter((o) => o.show).map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setKind(o.key)}
                  className="flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                    <o.Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold text-foreground">{o.title}</span>
                    <span className="block text-sm text-muted-foreground">{o.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <button
                type="button"
                onClick={() => setKind(null)}
                className="mb-2 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                {t("pgAuth.register.changeType")}
              </button>

              {kind === "host" && (
                <p className="rounded-xl bg-secondary/60 px-4 py-3 text-sm leading-6 text-primary">{t("pgAuth.register.hostHint")}</p>
              )}

              <div className="space-y-2">
                <Label htmlFor="fullName">{t("pgAuth.register.fullName")}</Label>
                <div className="relative">
                  <User className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="fullName" name="fullName" placeholder={t("pgAuth.register.fullNamePlaceholder")} value={formData.fullName} onChange={handleChange} className="pe-10" required />
                </div>
              </div>

              {kind === "organizer" && (
                <div className="space-y-2">
                  <Label htmlFor="orgName">{t("pgAuth.register.orgName")}</Label>
                  <div className="relative">
                    <Building2 className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input id="orgName" name="orgName" placeholder={t("pgAuth.register.orgNamePlaceholder")} value={formData.orgName} onChange={handleChange} className="pe-10" required />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">{t("pgAuth.common.email")}</Label>
                <div className="relative">
                  <Mail className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="email" name="email" type="email" placeholder="example@email.com" value={formData.email} onChange={handleChange} className="pe-10 rtl:ps-10" dir="ltr" required />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">{t("pgAuth.register.phone")}</Label>
                <div className="relative">
                  <Phone className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="phone" name="phone" type="tel" inputMode="tel" placeholder="05XXXXXXXX" value={formData.phone} onChange={handleChange} className="pe-10 rtl:ps-10" dir="ltr" required />
                </div>
              </div>

              {/* اختيار الباقة لمنظم الفعاليات: عامة فقط، أو عامة مع الدعوات الخاصة */}
              {kind === "organizer" && (
                <div className="space-y-2">
                  <div>
                    <p className="font-bold text-sm">{t("pgAuth.register.planSectionTitle")} *</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("pgAuth.register.planSectionDesc")}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {([
                      { key: "public" as PlanScope, Icon: Calendar, title: t("pgAuth.register.planPublicTitle"), desc: t("pgAuth.register.planPublicDesc") },
                      { key: "both" as PlanScope, Icon: Sparkles, title: t("pgAuth.register.planBothTitle"), desc: t("pgAuth.register.planBothDesc") },
                    ]).map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setEventsScope(p.key)}
                        className={`rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          planScope === p.key
                            ? "border-primary bg-secondary"
                            : "border-border hover:border-primary/40"
                        }`}
                      >
                        <p.Icon className={`w-5 h-5 mb-1.5 ${planScope === p.key ? "text-primary" : "text-muted-foreground"}`} />
                        <p className="font-bold text-xs">{p.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{p.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* البيانات المالية — إلزامية لمنظم الفعاليات العامة منذ التسجيل */}
              {kind === "organizer" && (
                <div className="space-y-4 rounded-xl bg-muted/60 p-4">
                  <div>
                    <p className="text-sm font-bold">{t("pgAuth.register.bankSectionTitle")} *</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("pgAuth.register.bankSectionDesc")}</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bankName">{t("pgAuth.register.bankName")}</Label>
                    <Input id="bankName" name="bankName" placeholder={t("pgAuth.register.bankNamePlaceholder")} value={formData.bankName} onChange={handleChange} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="iban">{t("pgAuth.register.iban")}</Label>
                    <Input id="iban" name="iban" placeholder="SA0000000000000000000000" value={formData.iban} onChange={handleChange} dir="ltr" className="font-mono" required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="accountHolder">{t("pgAuth.register.accountHolder")}</Label>
                    <Input id="accountHolder" name="accountHolder" value={formData.accountHolder} onChange={handleChange} required />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="password">{t("pgAuth.common.password")}</Label>
                <div className="relative">
                  <Lock className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="password" name="password" type="password" placeholder="••••••••" value={formData.password} onChange={handleChange} className="pe-10" required />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">{t("pgAuth.common.confirmPassword")}</Label>
                <div className="relative">
                  <Lock className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="confirmPassword" name="confirmPassword" type="password" placeholder="••••••••" value={formData.confirmPassword} onChange={handleChange} className="pe-10" required />
                </div>
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {loading ? t("pgAuth.register.submitting") :
                 kind === "organizer" ? t("pgAuth.register.submitOrganizer") : t("pgAuth.register.submit")}
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                {t("pgAuth.register.termsPrefix")}{" "}
                <a href="#" className="text-primary hover:underline">{t("pgAuth.register.termsLink")}</a>
                {" "}{t("pgAuth.register.termsAnd")}{" "}
                <a href="#" className="text-primary hover:underline">{t("pgAuth.register.privacyLink")}</a>
              </p>
            </form>
          )}

          <div className="mt-6 text-center">
            <Link to="/" className="text-sm text-primary font-semibold hover:underline inline-flex items-center gap-1">
              <ArrowRight className="h-4 w-4 ltr:rotate-180" />
              {t("pgAuth.common.backHome")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
