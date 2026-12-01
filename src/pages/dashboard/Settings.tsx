import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AccountNote from "@/components/account/AccountNote";
import Field, { INVALID } from "@/components/account/Field";
import NotificationPrefs from "@/components/account/NotificationPrefs";
import { useSettled } from "@/components/account/useSettled";
import EmptyState from "@/components/app/EmptyState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Building2, Camera, Eye, Loader2, Save, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope } from "@/hooks/usePlanScope";
import { useTerms } from "@/hooks/useTerms";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { describeError } from "@/lib/errors";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const EMPTY_ORG = {
  name: "", description: "", logo_url: "", cover_image_url: "",
  address: "", commercial_register: "", tax_number: "",
  website: "", public_email: "", phone: "", brand_color: "#7E5CB5",
  twitter_url: "", instagram_url: "", linkedin_url: "", tiktok_url: "", snapchat_url: "",
  terms_text: "", refund_policy: "", privacy_policy: "",
  bank_name: "", iban: "", bank_account_holder: "",
  billing_address: "", billing_name: "", billing_tax_number: "",
};
type OrgForm = typeof EMPTY_ORG;
type OrgKey = keyof OrgForm;
type OrgErrors = Partial<Record<OrgKey, string>>;
type OrgUpdate = Database["public"]["Tables"]["organizations"]["Update"];

type OrgTab = "company" | "contact" | "bank" | "legal";
type TabKey = OrgTab | "profile" | "notifications";

// كل تبويب يتحقق من حقوله هو ويحفظها، فلا يتعطل حفظ الشعار بسبب حقل في تبويب آخر
const FULL_TAB_FIELDS: Record<OrgTab, OrgKey[]> = {
  company: ["name", "commercial_register", "tax_number", "address", "description", "cover_image_url", "logo_url", "brand_color"],
  contact: ["website", "public_email", "phone", "twitter_url", "instagram_url", "linkedin_url", "tiktok_url", "snapchat_url"],
  bank: ["bank_name", "bank_account_holder", "iban", "billing_name", "billing_tax_number", "billing_address"],
  legal: ["terms_text", "refund_policy", "privacy_policy"],
};
// حساب الدعوات الخاصة شخص لا شركة: اسم وشعار اختياري وبيانات تواصل فقط
const PRIVATE_TAB_FIELDS: Partial<Record<OrgTab, OrgKey[]>> = {
  company: ["name", "logo_url", "phone", "public_email"],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IBAN_RE = /^SA\d{22}$/;
const cleanIban = (value: string) => value.replace(/\s/g, "").toUpperCase();

const toOrgForm = (row: Record<string, unknown>): OrgForm => {
  const next = { ...EMPTY_ORG };
  (Object.keys(EMPTY_ORG) as OrgKey[]).forEach((k) => {
    const v = row[k];
    if (typeof v === "string" && v) next[k] = v;
  });
  return next;
};

const EMPTY_PROFILE = { fullName: "", email: "", phone: "", bio: "" };
type ProfileErrors = Partial<Record<"fullName" | "phone", string>>;

const Settings = () => {
  const { t, dir } = useLanguage();
  const { profile, refreshProfile } = useAuth();
  // عند «الدخول كالمنظم» تُعرض بيانات المنظم نفسه لا بيانات الأدمن
  const { effectiveUserId, effectiveProfile, effectiveOrganization, isImpersonating, loading: orgLoading } = useEffectiveUser();
  const { canPublic } = usePlanScope();
  const { privateOnly } = useTerms();
  const settled = useSettled();
  const [params, setParams] = useSearchParams();

  const [org, setOrg] = useState<OrgForm>(EMPTY_ORG);
  // آخر ما حُفظ، لمعرفة التبويبات التي فيها تعديلات لم تُحفظ
  const [savedOrg, setSavedOrg] = useState<OrgForm>(EMPTY_ORG);
  const [errors, setErrors] = useState<OrgErrors>({});
  const [savingOrg, setSavingOrg] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null);
  // معاينة فورية للصورة المرفوعة، وإخفاء ما تعذّر تحميله بدل أيقونة صورة مكسورة
  const [preview, setPreview] = useState<{ logo?: string; cover?: string }>({});
  const [broken, setBroken] = useState<{ logo?: boolean; cover?: boolean }>({});
  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState(EMPTY_PROFILE);
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const tabFields = privateOnly ? PRIVATE_TAB_FIELDS : FULL_TAB_FIELDS;
  const orgTabs = Object.keys(tabFields) as OrgTab[];
  const tabLabels: Record<TabKey, string> = {
    company: t(privateOnly ? "pgSettings.tabCompanyPrivate" : "pgSettings.tabCompany"),
    contact: t("pgSettings.tabContact"),
    bank: t("pgSettings.tabBank"),
    legal: t("pgSettings.tabLegal"),
    profile: t("pgSettings.tabProfile"),
    notifications: t("pgSettings.tabNotifications"),
  };
  const tabs: TabKey[] = [...orgTabs, "profile", "notifications"];

  // التبويب في الرابط (?tab=bank) حتى تفتحه الصفحات الأخرى مباشرة ويبقى عند التحديث
  const requested = params.get("tab") as TabKey | null;
  const tab: TabKey = requested && tabs.includes(requested) ? requested : tabs[0];
  const selectTab = (next: string) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set("tab", next);
      return p;
    }, { replace: true });

  // تُملأ النماذج مرة لكل حساب: العودة إلى تبويب المتصفح تعيد تحميل الحساب، ولا نريدها أن تمسح ما كُتب ولم يُحفظ
  const syncedOrgId = useRef<string | null>(null);
  useEffect(() => {
    if (!effectiveOrganization || syncedOrgId.current === effectiveOrganization.id) return;
    syncedOrgId.current = effectiveOrganization.id;
    const next = toOrgForm(effectiveOrganization as unknown as Record<string, unknown>);
    setOrg(next);
    setSavedOrg(next);
    setErrors({});
  }, [effectiveOrganization]);

  const syncedProfileId = useRef<string | null>(null);
  useEffect(() => {
    if (isImpersonating || !profile || syncedProfileId.current === profile.id) return;
    syncedProfileId.current = profile.id;
    setForm({ fullName: profile.full_name || "", email: profile.email || "", phone: profile.phone || "", bio: profile.bio || "" });
  }, [profile, isImpersonating]);

  // عند الدخول كمنظم: ملفه الشخصي للعرض فقط، ويُقرأ من حسابه
  useEffect(() => {
    if (!isImpersonating || !effectiveUserId) return;
    let cancelled = false;
    setForm({ ...EMPTY_PROFILE, fullName: effectiveProfile?.full_name || "", email: effectiveProfile?.email || "" });
    supabase.from("profiles").select("full_name, email, phone, bio").eq("id", effectiveUserId).maybeSingle().then(({ data }) => {
      if (cancelled || !data) return;
      setForm({ fullName: data.full_name || "", email: data.email || "", phone: data.phone || "", bio: data.bio || "" });
    });
    return () => {
      cancelled = true;
    };
  }, [isImpersonating, effectiveUserId, effectiveProfile]);

  // بعد الانتقال إلى التبويب الذي فيه الخطأ نضع المؤشر في أول حقل يحتاج تصحيحاً.
  // محتوى التبويب يُركَّب بعد عرض إضافي، فنعيد المحاولة حتى يظهر الحقل.
  useEffect(() => {
    if (!focusId) return;
    let tries = 0;
    let timer = 0;
    const attempt = () => {
      const el = document.getElementById(focusId);
      if (el) {
        el.focus();
        el.scrollIntoView?.({ block: "center" });
        setFocusId(null);
      } else if (++tries < 20) {
        timer = window.setTimeout(attempt, 25);
      } else {
        setFocusId(null);
      }
    };
    attempt();
    return () => window.clearTimeout(timer);
  }, [focusId]);

  // روابط المعاينة المؤقتة تُحرَّر عند مغادرة الصفحة
  const previewUrls = useRef<string[]>([]);
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const setOrgValue = (key: OrgKey, value: string) => {
    setOrg((o) => ({ ...o, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const validateTab = (key: OrgTab): OrgErrors => {
    const fields = tabFields[key] ?? [];
    const found: OrgErrors = {};
    if (fields.includes("name") && !org.name.trim()) {
      found.name = t(privateOnly ? "pgSettings.errNameRequiredPrivate" : "pgSettings.errNameRequired");
    }
    if (fields.includes("public_email") && org.public_email.trim() && !EMAIL_RE.test(org.public_email.trim())) {
      found.public_email = t("pgSettings.errEmailInvalid");
    }
    // جوال صاحب المناسبة رقم جوال فعلاً؛ هاتف الشركة قد يكون رقماً موحداً أو تحويلة فلا نقيّده
    if (privateOnly && fields.includes("phone") && org.phone.trim() && !isValidPhone(org.phone)) {
      found.phone = t("pgSettings.errPhoneInvalid");
    }
    if (fields.includes("iban")) {
      // البيانات البنكية تلزم من يبيع تذاكر فقط، وتُحوَّل إليها أرباحه
      if (canPublic && !org.bank_name.trim()) found.bank_name = t("pgSettings.errBankNameRequired");
      if (canPublic && !org.bank_account_holder.trim()) found.bank_account_holder = t("pgSettings.errHolderRequired");
      if (!org.iban.trim()) {
        if (canPublic) found.iban = t("pgSettings.errIbanRequired");
      } else if (!IBAN_RE.test(cleanIban(org.iban))) {
        found.iban = t("pgSettings.errIbanInvalid");
      }
    }
    return found;
  };

  const saveOrg = async (current: OrgTab) => {
    if (savingOrg) return;
    if (!effectiveOrganization) {
      toast.error(t("pgSettings.toastNoOrganization"));
      return;
    }
    // يُحفظ التبويب الحالي ومعه أي تبويب آخر فيه تعديلات، حتى لا يضيع ما كُتب في تبويب سابق
    const touched = orgTabs.filter((k) => k === current || (tabFields[k] ?? []).some((f) => org[f] !== savedOrg[f]));
    const ordered = [current, ...touched.filter((k) => k !== current)];
    const found: OrgErrors = {};
    let badTab: OrgTab | null = null;
    ordered.forEach((k) => {
      const tabErrors = validateTab(k);
      if (!badTab && Object.keys(tabErrors).length > 0) badTab = k;
      Object.assign(found, tabErrors);
    });
    setErrors(found);
    if (badTab) {
      const firstField = (tabFields[badTab as OrgTab] ?? []).find((f) => found[f]);
      if (badTab !== tab) {
        selectTab(badTab);
        toast.error(t("pgSettings.toastFixTab").replace("{tab}", tabLabels[badTab as OrgTab]));
      }
      if (firstField) setFocusId(`org-${firstField}`);
      return;
    }

    const values: OrgForm = { ...org };
    (Object.keys(values) as OrgKey[]).forEach((k) => {
      values[k] = values[k].trim();
    });
    if (values.iban) values.iban = cleanIban(values.iban);
    if (privateOnly && values.phone) values.phone = normalizePhone(values.phone) ?? values.phone;

    const changes: Partial<Record<OrgKey, string | null>> = {};
    touched.forEach((k) => (tabFields[k] ?? []).forEach((f) => {
      changes[f] = values[f] || null;
    }));
    // الاسم إلزامي في القاعدة، فلا يُكتب فارغاً أبداً (التحقق أعلاه يضمن وجوده حين يُحفظ تبويبه)
    if ("name" in changes) changes.name = values.name;

    setSavingOrg(true);
    const { error } = await supabase.from("organizations").update(changes as OrgUpdate).eq("id", effectiveOrganization.id);
    setSavingOrg(false);
    if (error) {
      toast.error(describeError(error, t("pgSettings.toastOrgSaveError")));
      return;
    }
    // ما لم يُحفظ من تبويبات لم تُلمس يبقى كما هو في النموذج
    const nextSaved = { ...savedOrg };
    touched.forEach((k) => (tabFields[k] ?? []).forEach((f) => {
      nextSaved[f] = values[f];
    }));
    setOrg((o) => ({ ...o, ...Object.fromEntries(touched.flatMap((k) => (tabFields[k] ?? []).map((f) => [f, values[f]]))) }));
    setSavedOrg(nextSaved);
    toast.success(t(privateOnly ? "pgSettings.toastOrgSavedPrivate" : "pgSettings.toastOrgSaved"));
    if (!isImpersonating) await refreshProfile();
  };

  const uploadImage = async (file: File, kind: "logo" | "cover") => {
    if (!effectiveOrganization) {
      toast.error(t("pgSettings.toastNoOrganization"));
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error(t("pgSettings.toastImageNotImage"));
      return;
    }
    setUploading(kind);
    const bucket = kind === "logo" ? "logos" : "event-covers";
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `org-${effectiveOrganization.id}/${kind}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: true });
    setUploading(null);
    if (error) {
      toast.error(describeError(error, t("pgSettings.toastImageUploadFailed")));
      return;
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    setOrgValue(kind === "logo" ? "logo_url" : "cover_image_url", data.publicUrl);
    const localUrl = URL.createObjectURL(file);
    previewUrls.current.push(localUrl);
    setPreview((p) => ({ ...p, [kind]: localUrl }));
    setBroken((b) => ({ ...b, [kind]: false }));
    toast.success(t("pgSettings.toastImageUploaded"));
  };

  const pickFile = (kind: "logo" | "cover") => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // تفريغ الحقل يسمح باختيار الملف نفسه مرة أخرى
    e.target.value = "";
    if (file) uploadImage(file, kind);
  };

  const removeLogo = () => {
    setOrgValue("logo_url", "");
    setPreview((p) => ({ ...p, logo: undefined }));
  };

  const handleProfileSave = async () => {
    // الحفظ يكتب في ملف صاحب الجلسة، فلا يُسمح به والأدمن يتصفح حساب غيره
    if (isImpersonating || !profile || savingProfile) return;
    const found: ProfileErrors = {};
    if (!form.fullName.trim()) found.fullName = t("pgSettings.errFullNameRequired");
    if (form.phone.trim() && !isValidPhone(form.phone)) found.phone = t("pgSettings.errPhoneInvalid");
    setProfileErrors(found);
    if (found.fullName || found.phone) {
      setFocusId(found.fullName ? "profile-fullName" : "profile-phone");
      return;
    }
    const phone = form.phone.trim() ? normalizePhone(form.phone) : null;
    setSavingProfile(true);
    const { error } = await supabase.from("profiles").update({
      full_name: form.fullName.trim(), phone, bio: form.bio.trim() || null,
    }).eq("id", profile.id);
    setSavingProfile(false);
    if (error) {
      toast.error(describeError(error, t("pgSettings.toastProfileSaveError")));
      return;
    }
    setForm((f) => ({ ...f, fullName: f.fullName.trim(), phone: phone || "", bio: f.bio.trim() }));
    toast.success(t("pgSettings.toastChangesSaved"));
    await refreshProfile();
  };

  // حقول الأرقام والبريد والروابط تُكتب من اليسار، وتُحاذى في الواجهة العربية مع بقية النموذج
  const ltrAlign = dir === "rtl" ? "text-end" : "";

  const orgInput = (key: OrgKey, label: string, options: { required?: boolean; hint?: string; ltr?: boolean; placeholder?: string; inputMode?: "tel" | "email" | "url" } = {}) => (
    <Field label={label} htmlFor={`org-${key}`} required={options.required} hint={options.hint} error={errors[key]}>
      <Input
        id={`org-${key}`}
        value={org[key]}
        onChange={(e) => setOrgValue(key, e.target.value)}
        dir={options.ltr ? "ltr" : undefined}
        inputMode={options.inputMode}
        placeholder={options.placeholder}
        aria-invalid={!!errors[key]}
        className={cn(options.ltr && ltrAlign, errors[key] && INVALID)}
      />
    </Field>
  );

  // grow: الحقل يتمدد ليملأ ارتفاع بطاقته بجانب بطاقة أطول
  const orgTextarea = (key: OrgKey, label: string, rows: number, placeholder?: string, grow = false) => (
    <Field label={label} htmlFor={`org-${key}`} className={cn(grow && "flex flex-1 flex-col")}>
      <Textarea id={`org-${key}`} value={org[key]} onChange={(e) => setOrgValue(key, e.target.value)} rows={rows} placeholder={placeholder} className={cn(grow && "flex-1")} />
    </Field>
  );

  const saveButton = (current: OrgTab, label: string) => (
    <Button onClick={() => saveOrg(current)} disabled={savingOrg || !!uploading}>
      {savingOrg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
      {savingOrg ? t("pgSettings.saving") : label}
    </Button>
  );

  const logoSrc = broken.logo ? "" : preview.logo || org.logo_url;
  const coverSrc = broken.cover ? "" : preview.cover || org.cover_image_url;

  const logoPicker = (label: string, hint?: string) => (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-16 w-16 flex-none place-items-center overflow-hidden rounded-xl bg-muted/50">
          {logoSrc ? (
            <img src={logoSrc} alt="" className="h-full w-full object-cover" onError={() => setBroken((b) => ({ ...b, logo: true }))} />
          ) : privateOnly ? (
            <Users className="h-6 w-6 text-muted-foreground" />
          ) : (
            <Building2 className="h-6 w-6 text-muted-foreground" />
          )}
        </div>
        <Button type="button" variant="outline" onClick={() => logoInputRef.current?.click()} disabled={uploading === "logo"}>
          {uploading === "logo" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {uploading === "logo" ? t("pgSettings.uploading") : t(org.logo_url ? "pgSettings.changeLogo" : "pgSettings.uploadLogo")}
        </Button>
        {org.logo_url && (
          <Button type="button" variant="ghost" className="text-muted-foreground" onClick={removeLogo} disabled={uploading === "logo"}>
            {t("pgSettings.removeLogo")}
          </Button>
        )}
        <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={pickFile("logo")} />
      </div>
      {hint && <p className="text-xs leading-[18px] text-muted-foreground">{hint}</p>}
    </div>
  );

  // تبويبات بيانات الجهة تحتاج حساباً منظِّماً؛ بدونه نقولها صراحة بدل نموذج فارغ يفشل حفظه
  const orgContent = (children: React.ReactNode) => {
    if (effectiveOrganization) return children;
    if (orgLoading || !settled) return <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />;
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState icon={Building2} title={t("pgSettings.noOrganizationTitle")} description={t("pgSettings.noOrganizationHint")} />
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title={t(privateOnly ? "pgSettings.pageTitlePrivate" : "pgSettings.pageTitle")}
          description={t(privateOnly ? "pgSettings.pageSubtitlePrivate" : "pgSettings.pageSubtitle")}
        />

        <Tabs value={tab} onValueChange={selectTab} dir={dir}>
          {/* الشريط يمرر داخل مكانه على الجوال حتى لا تتمدد الصفحة أفقياً */}
          <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((key) => <TabsTrigger key={key} value={key}>{tabLabels[key]}</TabsTrigger>)}
          </TabsList>

          {/* حساب الدعوات الخاصة: صفحة حساب بسيطة بلا سجل تجاري ولا بنك ولا سياسات */}
          {privateOnly && (
            <TabsContent value="company" className="mt-6 space-y-6">
              {orgContent(
                <>
                  <Panel title={t("pgSettings.hostPanel")} bodyClassName="space-y-5">
                    <div className="max-w-xl">
                      {orgInput("name", t("pgSettings.hostName"), { required: true, placeholder: t("pgSettings.hostNamePlaceholder"), hint: t("pgSettings.hostNameHint") })}
                    </div>
                    {logoPicker(t("pgSettings.hostLogo"), t("pgSettings.hostLogoHint"))}
                  </Panel>
                  <Panel title={t("pgSettings.hostContact")}>
                    <div className="grid max-w-3xl gap-4 md:grid-cols-2">
                      {orgInput("phone", t("pgSettings.hostPhone"), { ltr: true, inputMode: "tel", placeholder: "05XXXXXXXX" })}
                      {orgInput("public_email", t("pgSettings.hostEmail"), { ltr: true, inputMode: "email", placeholder: "name@example.com" })}
                    </div>
                  </Panel>
                  {saveButton("company", t("pgSettings.saveChanges"))}
                </>,
              )}
            </TabsContent>
          )}

          {/* COMPANY IDENTITY */}
          {!privateOnly && (
            <TabsContent value="company" className="mt-6 space-y-6">
              {orgContent(
                <>
                  <div className="grid gap-6 xl:grid-cols-3">
                    <Panel className="xl:col-span-2" title={t("pgSettings.companyInfo")} bodyClassName="flex flex-col gap-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        {orgInput("name", t("pgSettings.companyName"), { required: true })}
                        {orgInput("commercial_register", t("pgSettings.commercialRegister"), { ltr: true })}
                        {orgInput("tax_number", t("pgSettings.taxNumber"), { ltr: true })}
                        {orgInput("address", t("pgSettings.hqAddress"), { placeholder: t("pgSettings.hqAddressPlaceholder") })}
                      </div>
                      {orgTextarea("description", t("pgSettings.companyBio"), 4, t("pgSettings.companyBioPlaceholder"), true)}
                    </Panel>

                    <Panel title={t("pgSettings.visualIdentity")} bodyClassName="space-y-5">
                      {/* Cover */}
                      <div className="space-y-2">
                        <Label>{t("pgSettings.coverImage")}</Label>
                        <div className="relative grid h-36 w-full place-items-center overflow-hidden rounded-xl bg-muted/50">
                          {coverSrc ? (
                            <img src={coverSrc} alt="" className="h-full w-full object-cover" onError={() => setBroken((b) => ({ ...b, cover: true }))} />
                          ) : (
                            <p className="text-sm text-muted-foreground">{t("pgSettings.noCover")}</p>
                          )}
                          <Button type="button" variant="outline" className="absolute bottom-3 end-3" onClick={() => coverInputRef.current?.click()} disabled={uploading === "cover"}>
                            {uploading === "cover" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                            {uploading === "cover" ? t("pgSettings.uploading") : t("pgSettings.changeCover")}
                          </Button>
                          <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={pickFile("cover")} />
                        </div>
                      </div>

                      {logoPicker(t("pgSettings.companyLogo"))}

                      {/* Brand color */}
                      <div className="space-y-2">
                        <Label htmlFor="org-brand_color">{t("pgSettings.brandColor")}</Label>
                        <div className="flex items-center gap-3">
                          <input type="color" aria-label={t("pgSettings.brandColor")} value={org.brand_color || "#7E5CB5"} onChange={(e) => setOrgValue("brand_color", e.target.value)}
                            className="h-10 w-12 flex-none cursor-pointer rounded-lg border border-input bg-card p-1 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0" />
                          <Input id="org-brand_color" value={org.brand_color} onChange={(e) => setOrgValue("brand_color", e.target.value)} className={cn("min-w-0 flex-1", ltrAlign)} dir="ltr" placeholder="#7E5CB5" />
                        </div>
                        <p className="text-xs text-muted-foreground">{t("pgSettings.brandColorHint")}</p>
                      </div>
                    </Panel>
                  </div>
                  {saveButton("company", t("pgSettings.saveCompany"))}
                </>,
              )}
            </TabsContent>
          )}

          {/* CONTACT & SOCIAL */}
          {!privateOnly && (
            <TabsContent value="contact" className="mt-6 space-y-6">
              {orgContent(
                <>
                  <Panel title={t("pgSettings.contactInfo")}>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {orgInput("website", t("pgSettings.website"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                      {orgInput("public_email", t("pgSettings.publicEmail"), { ltr: true, inputMode: "email", placeholder: "info@company.com" })}
                      {orgInput("phone", t("pgSettings.companyPhone"), { ltr: true, inputMode: "tel", placeholder: "+966..." })}
                    </div>
                  </Panel>

                  <Panel title={t("pgSettings.socialLinks")}>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {orgInput("twitter_url", t("pgSettings.twitter"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                      {orgInput("instagram_url", t("pgSettings.instagram"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                      {orgInput("linkedin_url", t("pgSettings.linkedin"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                      {orgInput("tiktok_url", t("pgSettings.tiktok"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                      {orgInput("snapchat_url", t("pgSettings.snapchat"), { ltr: true, inputMode: "url", placeholder: "https://..." })}
                    </div>
                  </Panel>
                  {saveButton("contact", t("pgSettings.saveChanges"))}
                </>,
              )}
            </TabsContent>
          )}

          {/* BANK & BILLING */}
          {!privateOnly && (
            <TabsContent value="bank" className="mt-6 space-y-6">
              {orgContent(
                <>
                  <div className="grid gap-6 xl:grid-cols-2">
                    <Panel title={t("pgSettings.bankAccount")} description={t("pgSettings.bankAccountHint")} bodyClassName="space-y-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        {orgInput("bank_name", t("pgSettings.bankName"), { required: canPublic })}
                        {orgInput("bank_account_holder", t("pgSettings.accountHolder"), { required: canPublic })}
                      </div>
                      {orgInput("iban", t("pgSettings.iban"), { required: canPublic, ltr: true, placeholder: "SA00 0000 0000 0000 0000 0000" })}
                    </Panel>

                    <Panel title={t("pgSettings.billingInfo")} description={t("pgSettings.billingInfoHint")} bodyClassName="space-y-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        {orgInput("billing_name", t("pgSettings.billingName"))}
                        {orgInput("billing_tax_number", t("pgSettings.billingTaxNumber"), { ltr: true })}
                      </div>
                      {orgTextarea("billing_address", t("pgSettings.billingAddress"), 2)}
                    </Panel>
                  </div>
                  {saveButton("bank", t("pgSettings.saveBilling"))}
                </>,
              )}
            </TabsContent>
          )}

          {/* LEGAL POLICIES */}
          {!privateOnly && (
            <TabsContent value="legal" className="mt-6 space-y-6">
              {orgContent(
                <>
                  <Panel title={t("pgSettings.legalPolicies")} description={t("pgSettings.legalPoliciesHint")} bodyClassName="space-y-4">
                    {orgTextarea("terms_text", t("pgSettings.termsOfUse"), 5, t("pgSettings.termsPlaceholder"))}
                    {orgTextarea("refund_policy", t("pgSettings.refundPolicy"), 5, t("pgSettings.refundPlaceholder"))}
                    {orgTextarea("privacy_policy", t("pgSettings.privacyPolicy"), 5, t("pgSettings.privacyPlaceholder"))}
                  </Panel>
                  {saveButton("legal", t("pgSettings.savePolicies"))}
                </>,
              )}
            </TabsContent>
          )}

          {/* PROFILE */}
          <TabsContent value="profile" className="mt-6 space-y-6">
            {isImpersonating && (
              <AccountNote icon={Eye} className="rounded-2xl bg-card p-4 shadow-soft">{t("pgSettings.profileViewOnly")}</AccountNote>
            )}
            <Panel title={t("pgSettings.personalInfo")} bodyClassName="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Field label={t("pgSettings.fullName")} htmlFor="profile-fullName" required={!isImpersonating} error={profileErrors.fullName}>
                  <Input
                    id="profile-fullName"
                    value={form.fullName}
                    disabled={isImpersonating}
                    onChange={(e) => { setForm({ ...form, fullName: e.target.value }); setProfileErrors((p) => ({ ...p, fullName: undefined })); }}
                    aria-invalid={!!profileErrors.fullName}
                    className={cn(profileErrors.fullName && INVALID)}
                  />
                </Field>
                <Field label={t("pgSettings.mobileNumber")} htmlFor="profile-phone" error={profileErrors.phone}>
                  <Input
                    id="profile-phone"
                    value={form.phone}
                    disabled={isImpersonating}
                    onChange={(e) => { setForm({ ...form, phone: e.target.value }); setProfileErrors((p) => ({ ...p, phone: undefined })); }}
                    dir="ltr"
                    inputMode="tel"
                    placeholder="05XXXXXXXX"
                    aria-invalid={!!profileErrors.phone}
                    className={cn(ltrAlign, profileErrors.phone && INVALID)}
                  />
                </Field>
                <Field label={t("pgSettings.email")} htmlFor="profile-email" hint={t("pgSettings.emailHint")}>
                  <Input id="profile-email" value={form.email} readOnly className={cn("border-border bg-muted/50 text-muted-foreground", ltrAlign)} dir="ltr" />
                </Field>
              </div>
              <Field label={t("pgSettings.shortBio")} htmlFor="profile-bio">
                <Textarea id="profile-bio" value={form.bio} disabled={isImpersonating} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} />
              </Field>
            </Panel>

            <Button onClick={handleProfileSave} disabled={savingProfile || isImpersonating}>
              {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {savingProfile ? t("pgSettings.saving") : t("pgSettings.saveChanges")}
            </Button>
          </TabsContent>

          {/* NOTIFICATIONS */}
          <TabsContent value="notifications" className="mt-6">
            <NotificationPrefs userId={effectiveUserId} privateOnly={privateOnly} viewOnly={isImpersonating} />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default Settings;
