import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, Loader2, MessageSquare, Save, Send, Server, TestTube, Wallet, type LucideIcon } from "lucide-react";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { describeError } from "@/lib/errors";
import { formatMoney, formatNumber } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { METHOD_META, isSendMethod, isTechnicalMethod, messagesLabel, type SendMethod } from "./messaging";

// الربط التقني بنوعيه بطاقة واحدة في الواجهة
type Card = "deeplink" | "nakfeek" | "technical";
const cardOf = (method: SendMethod): Card => (isTechnicalMethod(method) ? "technical" : method);

interface TechnicalForm {
  provider_name: string;
  endpoint_url: string;
  auth_method: string;
  auth_value: string;
  body_template: string;
  instance_id: string;
  is_active: boolean;
}

/** ما هو محفوظ فعلاً في قاعدة البيانات، لتمييزه عما اختاره المستخدم ولم يحفظه بعد */
interface Saved {
  id: string;
  type: SendMethod;
  active: boolean;
  verified: boolean;
  form: TechnicalForm;
}

interface Quota {
  monthly: number;
  used: number;
  credit: number;
  overageRate: number;
}

const DEFAULT_BODY = '{"to": "{{phone}}", "message": "{{message}}"}';
const EMPTY_FORM: TechnicalForm = {
  provider_name: "", endpoint_url: "", auth_method: "bearer", auth_value: "", body_template: DEFAULT_BODY, instance_id: "", is_active: true,
};

const toSaved = (row: Tables<"whatsapp_connections">): Saved => {
  const type = isSendMethod(row.connection_type) ? row.connection_type : "deeplink";
  return {
    id: row.id,
    type,
    active: !!row.is_active,
    verified: !!row.is_verified,
    form: {
      provider_name: row.provider_name ?? "",
      endpoint_url: row.endpoint_url ?? "",
      auth_method: row.auth_method ?? "bearer",
      auth_value: row.auth_value ?? "",
      body_template: row.body_template ? JSON.stringify(row.body_template, null, 2) : DEFAULT_BODY,
      instance_id: row.instance_id ?? "",
      // مفتاح التفعيل يخص الربط التقني وحده
      is_active: isTechnicalMethod(type) ? !!row.is_active : true,
    },
  };
};

// بيانات الربط نفسها، بلا مفتاح التفعيل: تغييرها يلغي نتيجة آخر اختبار
const configKey = ({ is_active: _active, ...config }: TechnicalForm) => JSON.stringify(config);

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const HINT = "text-xs leading-[18px] text-muted-foreground";

const Technical = ({ children }: { children: string }) => (
  <span className="font-normal text-muted-foreground"> (<bdi dir="ltr">{children}</bdi>)</span>
);

interface MethodCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  selected: boolean;
  badge: { text: string; tone: StatusTone } | null;
  onSelect: () => void;
}

const MethodCard = ({ icon: Icon, title, description, selected, badge, onSelect }: MethodCardProps) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onSelect}
    className={cn("flex w-full items-start gap-3 rounded-xl p-4 text-start transition-colors", FOCUS, selected ? "bg-secondary ring-1 ring-inset ring-primary" : "bg-muted/50 hover:bg-muted")}
  >
    <span className={cn("grid h-9 w-9 flex-none place-items-center rounded-[10px] text-primary", selected ? "bg-card" : "bg-secondary")}>
      <Icon className="h-[17px] w-[17px]" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold leading-[22px]">{title}</span>
        {badge && <StatusBadge tone={badge.tone} className={cn(selected && badge.tone === "neutral" && "bg-card")}>{badge.text}</StatusBadge>}
      </span>
      <span className="mt-0.5 block text-xs leading-[18px] text-muted-foreground">{description}</span>
    </span>
  </button>
);

const WhatsAppSettings = () => {
  const { effectiveUserId } = useEffectiveUser();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [selected, setSelected] = useState<SendMethod>("deeplink");
  const [form, setForm] = useState<TechnicalForm>(EMPTY_FORM);
  const [quota, setQuota] = useState<Quota | null>(null);
  // رسائل واتساب التي تمنحها باقة الاشتراك الحالية
  const [planQuota, setPlanQuota] = useState(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testPhone, setTestPhone] = useState("");

  const load = useCallback(async () => {
    // قبل معرفة الحساب يبقى الهيكل ظاهراً بدل عرض إعداد افتراضي قد لا يكون إعداده
    if (!effectiveUserId) return;
    setState("loading");
    const { data: row, error } = await supabase
      .from("whatsapp_connections")
      .select("*")
      .eq("account_id", effectiveUserId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // فشل القراءة لا يُعامل كأنه «لا يوجد إعداد»، وإلا كتب الحفظ فوق إعداد موجود
    if (error) {
      setState("error");
      return;
    }
    const next = row ? toSaved(row) : null;
    setSaved(next);
    setSelected(next?.active ? next.type : "deeplink");
    setForm(next?.form ?? EMPTY_FORM);
    setAdvancedOpen(!!next && isTechnicalMethod(next.type));

    const [quotaResult, subscription] = await Promise.all([
      supabase.from("whatsapp_quota").select("plan_monthly_quota, messages_used_this_month, credit_balance_sar, overage_rate_sar").eq("account_id", effectiveUserId).maybeSingle(),
      supabase.from("account_subscriptions").select("plan_id").eq("account_id", effectiveUserId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const q = quotaResult.data;
    setQuota(q ? { monthly: q.plan_monthly_quota || 0, used: q.messages_used_this_month || 0, credit: q.credit_balance_sar || 0, overageRate: q.overage_rate_sar || 0 } : null);
    let granted = 0;
    if (subscription.data?.plan_id) {
      const { data: plan } = await supabase.from("subscription_plans").select("whatsapp_quota").eq("id", subscription.data.plan_id).maybeSingle();
      granted = plan?.whatsapp_quota ?? 0;
    }
    setPlanQuota(granted);
    setState("ready");
  }, [effectiveUserId]);

  useEffect(() => { load(); }, [load]);

  // بلا إعداد محفوظ ومفعّل تبقى الطريقة يدوية: هكذا يتصرف الإرسال فعلاً
  const effective: SendMethod = saved?.active ? saved.type : "deeplink";
  const savedTechnical = saved && isTechnicalMethod(saved.type) ? saved : null;
  const technicalSelected = isTechnicalMethod(selected);
  const configChanged = !savedTechnical || savedTechnical.type !== selected || configKey(savedTechnical.form) !== configKey(form);
  const formDirty = technicalSelected && (configChanged || savedTechnical?.form.is_active !== form.is_active);
  const pendingSimple = !technicalSelected && selected !== effective;
  const nakfeekReady = !!quota && (quota.monthly > 0 || quota.credit > 0);

  const badgeOf = (card: Card): MethodCardProps["badge"] => {
    if (card === cardOf(effective)) return { text: "الطريقة الحالية", tone: "success" };
    if (card === "technical" && savedTechnical && !formDirty) return { text: "محفوظ وغير مفعّل", tone: "neutral" };
    if (card === cardOf(selected)) return { text: "غير محفوظ", tone: "warning" };
    return null;
  };

  const chooseTechnical = () => {
    if (technicalSelected) return;
    setSelected(savedTechnical ? savedTechnical.type : "rest_api");
  };

  const save = async () => {
    if (!effectiveUserId || saving) return;
    let bodyTemplate: Json | undefined;
    if (technicalSelected) {
      try {
        bodyTemplate = JSON.parse(form.body_template);
      } catch {
        toast.error("قالب الطلب ليس بصيغة JSON صحيحة");
        return;
      }
      if (form.is_active && !form.endpoint_url.trim()) {
        toast.error("أدخل رابط الإرسال الذي أعطاك إياه المزود");
        return;
      }
    }

    setSaving(true);
    const updated_at = new Date().toISOString();
    // التحويل إلى الطريقة اليدوية أو نكفيك لا يمس بيانات الربط التقني المحفوظة
    const patch = technicalSelected
      ? {
          connection_type: selected,
          provider_name: form.provider_name.trim() || null,
          endpoint_url: form.endpoint_url.trim() || null,
          auth_method: form.auth_method,
          auth_value: form.auth_value || null,
          body_template: bodyTemplate,
          instance_id: form.instance_id.trim() || null,
          is_active: form.is_active,
          ...(configChanged ? { is_verified: false } : {}),
          updated_at,
        }
      : { connection_type: selected, is_active: true, updated_at };
    const { data, error } = saved
      ? await supabase.from("whatsapp_connections").update(patch).eq("id", saved.id).select().single()
      : await supabase.from("whatsapp_connections").insert({ account_id: effectiveUserId, account_type: "organizer", ...patch }).select().single();
    setSaving(false);
    if (error || !data) {
      toast.error(describeError(error, "تعذّر حفظ الإعدادات. حاول مرة أخرى"));
      return;
    }

    const next = toSaved(data);
    const active: SendMethod = next.active ? next.type : "deeplink";
    setSaved(next);
    setSelected(active);
    setForm(next.form);
    if (isTechnicalMethod(next.type) && !next.active) toast.success(`حُفظت بيانات الربط دون تفعيله. طريقتك الحالية: ${METHOD_META[active].label}`);
    else toast.success(`طريقة الإرسال الآن: ${METHOD_META[active].label}`);
  };

  const testConnection = async () => {
    if (!savedTechnical || formDirty) {
      toast.error("احفظ إعدادات الربط أولاً ثم اختبرها");
      return;
    }
    const phone = normalizePhone(testPhone);
    if (!phone) {
      toast.error("اكتب رقم جوال صحيحاً لتصله رسالة الاختبار");
      return;
    }
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("test-whatsapp-connection", {
        body: { connection_id: savedTechnical.id, test_phone: phone },
      });
      if (error) throw error;
      if (data?.success) {
        toast.success("أُرسلت رسالة الاختبار، والربط يعمل");
        setSaved((prev) => (prev ? { ...prev, verified: true } : prev));
      } else {
        toast.error("لم تنجح رسالة الاختبار. راجع بيانات الربط ثم حاول مرة أخرى");
      }
    } catch (err) {
      toast.error(describeError(err, "تعذّر اختبار الربط. حاول مرة أخرى"));
    } finally {
      setTesting(false);
    }
  };

  if (state === "loading") {
    return (
      <div className="space-y-6">
        <div className="h-44 animate-pulse rounded-2xl bg-card shadow-soft" />
        <div className="h-24 animate-pulse rounded-2xl bg-card shadow-soft" />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title="تعذّر تحميل إعدادات واتساب" onRetry={load} />
      </div>
    );
  }

  const nakfeekCurrent = effective === "nakfeek";
  const technicalBadge = badgeOf("technical");
  const remainingQuota = quota ? Math.max(0, quota.monthly - quota.used) : 0;

  return (
    <div className="space-y-6">
      <Panel title="طريقة إرسال واتساب" description="الطريقة الافتراضية هي الإرسال من واتساب جوالك، وتعمل مباشرة بلا أي إعداد.">
        <div className="grid gap-3 lg:grid-cols-2" role="group" aria-label="طريقة إرسال واتساب">
          <MethodCard
            icon={METHOD_META.deeplink.icon}
            title={METHOD_META.deeplink.label}
            description="نفتح لك محادثة كل مستلم والرسالة مكتوبة، وأنت تضغط إرسال. مجانية ولا تحتاج إعداداً."
            selected={selected === "deeplink"}
            badge={badgeOf("deeplink")}
            onSelect={() => setSelected("deeplink")}
          />

          {nakfeekReady ? (
            <MethodCard
              icon={METHOD_META.nakfeek.icon}
              title={METHOD_META.nakfeek.label}
              description={METHOD_META.nakfeek.description}
              selected={selected === "nakfeek"}
              badge={badgeOf("nakfeek")}
              onSelect={() => setSelected("nakfeek")}
            />
          ) : (
            // لا حصة ولا رصيد: نقولها صريحة بدل أصفار وزر تفعيل لا يوصل إلى شيء
            <div className="flex items-start gap-3 rounded-xl bg-muted/50 p-4">
              <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary opacity-60">
                <MessageSquare className="h-[17px] w-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-sm font-semibold leading-[22px]">{METHOD_META.nakfeek.label}</p>
                  <StatusBadge>غير متاح بعد</StatusBadge>
                </div>
                <p className="mt-0.5 text-xs leading-[18px] text-muted-foreground">
                  {planQuota > 0
                    ? `باقتك تتضمن ${messagesLabel(planQuota)} واتساب، لكن الإرسال التلقائي من رقم نكفيك لم يُفعَّل بعد. إلى أن يتوفر، أرسل من واتساب جوالك.`
                    : "الإرسال التلقائي من رقم نكفيك لم يُتح بعد. إلى أن يتوفر، أرسل من واتساب جوالك."}
                </p>
                {nakfeekCurrent && (
                  <p className="mt-2 rounded-lg bg-[#FDF3E3] px-3 py-2 text-xs leading-[18px] text-[#9A5F12]">
                    هذه طريقتك المحفوظة حالياً، ولن تصل رسائلك عبرها. اختر «{METHOD_META.deeplink.label}» ثم احفظ.
                  </p>
                )}
                {planQuota > 0 && (
                  <Link to="/dashboard/subscription" className={cn("mt-1 inline-flex h-10 items-center rounded-md text-[13px] font-semibold text-primary hover:underline", FOCUS)}>
                    تفاصيل باقتك
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>

        {pendingSimple && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-[#FDF3E3] px-4 py-3">
            <p className="min-w-0 flex-1 basis-56 text-[13px] leading-5 text-[#9A5F12]">
              اخترت «{METHOD_META[selected].label}» ولم تحفظ بعد. تبقى طريقتك الحالية كما هي حتى تحفظ.
            </p>
            <div className="flex flex-none gap-2">
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? "جارٍ الحفظ" : "حفظ الطريقة"}
              </Button>
              <Button variant="ghost" onClick={() => setSelected(effective)} disabled={saving}>تراجع</Button>
            </div>
          </div>
        )}
      </Panel>

      {nakfeekReady && quota && (selected === "nakfeek" || nakfeekCurrent) && (
        <div className={cn("grid grid-cols-2 gap-3 sm:gap-6", quota.credit > 0 ? "xl:grid-cols-4" : "sm:grid-cols-3")}>
          <StatCard label="الحصة الشهرية" value={formatNumber(quota.monthly)} unit="رسالة" icon={MessageSquare} />
          <StatCard label="أُرسل هذا الشهر" value={formatNumber(quota.used)} unit="رسالة" icon={Send} />
          <StatCard
            label="المتبقي"
            value={formatNumber(remainingQuota)}
            unit="رسالة"
            icon={MessageSquare}
            note={remainingQuota === 0 && quota.credit <= 0 ? "انتهت الحصة، ويتوقف الإرسال من خلال نكفيك" : undefined}
          />
          {quota.credit > 0 && (
            <StatCard label="رصيد إضافي" value={formatNumber(quota.credit)} unit="ر.س" icon={Wallet} note={`${formatMoney(quota.overageRate)} لكل رسالة بعد الحصة`} />
          )}
        </div>
      )}

      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen} asChild>
        <section className="overflow-hidden rounded-2xl bg-card shadow-soft">
          <CollapsibleTrigger className={cn("flex w-full items-start gap-3 px-6 py-5 text-start", FOCUS)}>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[15px] font-bold leading-6">إعدادات متقدمة للربط التقني</span>
                {!advancedOpen && technicalBadge && <StatusBadge tone={technicalBadge.tone}>{technicalBadge.text}</StatusBadge>}
              </span>
              <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">
                لمن يشترك عند مزود واتساب ويريد إرسالاً تلقائياً من رقمه. معظم المستخدمين لا يحتاجون هذا القسم.
              </span>
            </span>
            <ChevronDown className={cn("mt-0.5 h-5 w-5 flex-none text-muted-foreground transition-transform", advancedOpen && "rotate-180")} aria-hidden />
          </CollapsibleTrigger>

          <CollapsibleContent>
            <div className="space-y-5 border-t border-border px-6 pb-6 pt-5">
              <MethodCard
                icon={Server}
                title={METHOD_META.rest_api.label}
                description="إرسال تلقائي عبر مزود واتساب تشترك فيه بنفسك، مثل Twilio أو 360dialog أو UltraMsg."
                selected={technicalSelected}
                badge={technicalBadge}
                onSelect={chooseTechnical}
              />

              {technicalSelected && (
                <>
                  <div className="space-y-2">
                    <Tabs value={selected} onValueChange={(value) => { if (isSendMethod(value)) setSelected(value); }}>
                      <TabsList className="h-12 sm:h-11">
                        <TabsTrigger value="rest_api" className="h-10 sm:h-auto">ربط مباشر</TabsTrigger>
                        <TabsTrigger value="qr_gateway" className="h-10 sm:h-auto">بوابة رمز QR</TabsTrigger>
                      </TabsList>
                    </Tabs>
                    <p className={HINT}>
                      {selected === "rest_api"
                        ? <>الربط المباشر: مزود يعطيك رابط إرسال ومفتاحاً<Technical>REST API</Technical>.</>
                        : <>بوابة رمز QR: مزود تربط به رقمك بمسح رمز، ويعطيك معرّف جلسة<Technical>QR Gateway</Technical>.</>}
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="wa-provider">اسم المزود</Label>
                      <Input id="wa-provider" placeholder="مثال: Twilio أو UltraMsg" value={form.provider_name} onChange={(e) => setForm({ ...form, provider_name: e.target.value })} />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="wa-endpoint">رابط الإرسال<Technical>Endpoint URL</Technical></Label>
                      <Input id="wa-endpoint" placeholder="https://api.provider.com/send" value={form.endpoint_url} onChange={(e) => setForm({ ...form, endpoint_url: e.target.value })} dir="ltr" />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="wa-auth-method">طريقة المصادقة</Label>
                      <Select value={form.auth_method} onValueChange={(value) => setForm({ ...form, auth_method: value })}>
                        <SelectTrigger id="wa-auth-method"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bearer">رمز وصول<Technical>Bearer Token</Technical></SelectItem>
                          <SelectItem value="api_key">مفتاح خدمة<Technical>API Key</Technical></SelectItem>
                          <SelectItem value="basic">اسم مستخدم وكلمة مرور<Technical>Basic Auth</Technical></SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="wa-auth-value">مفتاح المصادقة</Label>
                      <Input
                        id="wa-auth-value"
                        type="password"
                        autoComplete="off"
                        placeholder="المفتاح الذي أعطاك إياه المزود"
                        value={form.auth_value}
                        onChange={(e) => setForm({ ...form, auth_value: e.target.value })}
                        dir="ltr"
                        className="placeholder:text-end"
                      />
                    </div>

                    {selected === "qr_gateway" && (
                      <div className="space-y-2 md:col-span-2">
                        <Label htmlFor="wa-instance">معرّف الجلسة<Technical>Instance ID</Technical></Label>
                        <Input
                          id="wa-instance"
                          placeholder="معرّف الجلسة من المزود"
                          value={form.instance_id}
                          onChange={(e) => setForm({ ...form, instance_id: e.target.value })}
                          dir="ltr"
                          className="placeholder:text-end"
                        />
                      </div>
                    )}

                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="wa-body">قالب الطلب<Technical>Body Template, JSON</Technical></Label>
                      <Textarea
                        id="wa-body"
                        placeholder={DEFAULT_BODY}
                        value={form.body_template}
                        onChange={(e) => setForm({ ...form, body_template: e.target.value })}
                        rows={4}
                        dir="ltr"
                        className="font-mono text-xs"
                      />
                      <p className={HINT}>
                        اكتب <bdi dir="ltr">{"{{phone}}"}</bdi> مكان رقم المستلم و <bdi dir="ltr">{"{{message}}"}</bdi> مكان نص الرسالة
                        {selected === "qr_gateway" && <>، و <bdi dir="ltr">{"{{instance_id}}"}</bdi> مكان معرّف الجلسة</>}.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h4 className="text-sm font-semibold">اختبار الربط</h4>
                      {savedTechnical?.verified && !formDirty && <StatusBadge tone="success">نجح آخر اختبار</StatusBadge>}
                    </div>
                    <div className="flex max-w-md flex-wrap gap-2.5">
                      <Input
                        aria-label="رقم جوال تصله رسالة الاختبار"
                        placeholder="05XXXXXXXX"
                        inputMode="tel"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        dir="ltr"
                        className="min-w-0 flex-1 basis-40 bg-card"
                      />
                      <Button variant="outline" className="bg-card" onClick={testConnection} disabled={testing}>
                        {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <TestTube className="h-4 w-4" />}
                        {testing ? "جارٍ الاختبار" : "إرسال رسالة اختبار"}
                      </Button>
                    </div>
                    <p className={HINT}>{!savedTechnical || formDirty ? "احفظ الإعدادات أولاً، فالاختبار يجري على ما هو محفوظ." : "تصل رسالة قصيرة إلى الرقم الذي تكتبه."}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <Button onClick={save} disabled={saving || !formDirty}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {saving ? "جارٍ الحفظ" : "حفظ الإعدادات"}
                    </Button>
                    <label className="flex min-h-10 cursor-pointer items-center gap-2">
                      <Switch checked={form.is_active} onCheckedChange={(checked) => setForm({ ...form, is_active: checked })} />
                      <span className="text-sm text-muted-foreground">استخدم هذا الربط للإرسال</span>
                    </label>
                    {formDirty ? (
                      <StatusBadge tone="warning">تغييرات غير محفوظة</StatusBadge>
                    ) : (
                      <span className={HINT}>كل شيء محفوظ</span>
                    )}
                    {selected !== effective && cardOf(effective) !== "technical" && (
                      <button type="button" onClick={() => { setSelected(effective); setForm(saved?.form ?? EMPTY_FORM); }} className={cn("inline-flex h-10 items-center rounded-md px-1 text-[13px] font-semibold text-primary hover:underline", FOCUS)}>
                        تراجع عن الاختيار
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </CollapsibleContent>
        </section>
      </Collapsible>
    </div>
  );
};

export default WhatsAppSettings;
