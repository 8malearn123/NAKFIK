import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AccountNote from "@/components/account/AccountNote";
import PricingPage, { type PricingPlan } from "@/components/billing/PricingPage";
import SubscriptionUsageCard from "@/components/dashboard/SubscriptionUsageCard";
import { confirmAction } from "@/components/app/ConfirmDialog";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope, PLAN_SCOPE_META, type PlanScope } from "@/hooks/usePlanScope";
import { useTerms } from "@/hooks/useTerms";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { cn } from "@/lib/utils";
import { scopedPages } from "@/components/dashboard/nav";
import { Mail, Calendar, Sparkles } from "lucide-react";

const SCOPE_ICONS: Record<PlanScope, typeof Mail> = { private: Mail, public: Calendar, both: Sparkles };

// صفحات القائمة الجانبية التي تتبع كل نوع باقة، بأسمائها كما تظهر في القائمة نفسها
const SCOPE_PAGES: Record<"private" | "public", string[]> = { private: scopedPages("private"), public: scopedPages("public") };
const pagesOf = (scope: PlanScope) => [
  ...(scope !== "public" ? SCOPE_PAGES.private : []),
  ...(scope !== "private" ? SCOPE_PAGES.public : []),
];

const monthsLabel = (n: number) => {
  if (n === 1) return "شهر واحد";
  if (n === 2) return "شهرين";
  return n <= 10 ? `${n} أشهر` : `${formatNumber(n)} شهراً`;
};

const OrganizerSubscription = () => {
  const { refreshProfile } = useAuth();
  // عند «الدخول كالمنظم» تُعرض باقة المنظم نفسه وتُعدَّل هي، لا باقة الأدمن
  const { effectiveUserId, effectiveOrganization, isImpersonating } = useEffectiveUser();
  const { scope } = usePlanScope();
  const { theEvents } = useTerms();
  const { hash } = useLocation();
  const plansRef = useRef<HTMLDivElement>(null);

  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [activating, setActivating] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [switching, setSwitching] = useState(false);
  // بيانات المنظم لا تُعاد قراءتها تلقائياً أثناء الدخول كمنظم، فنُبقي ما حُفظ للتو ظاهراً في الصفحة
  const [savedScope, setSavedScope] = useState<PlanScope | null>(null);
  const activeScope = savedScope ?? scope;

  // باقة الحساب الفعّالة الآن، لتُعلَّم في قائمة الباقات
  const loadCurrent = useCallback(async () => {
    if (!effectiveUserId) return;
    const { data } = await supabase
      .from("account_subscriptions")
      .select("plan_id, expires_at")
      .eq("account_id", effectiveUserId)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const live = data && (!data.expires_at || new Date(data.expires_at) > new Date());
    setCurrentPlanId(live ? data.plan_id : null);
  }, [effectiveUserId]);

  useEffect(() => {
    loadCurrent();
  }, [loadCurrent]);

  const showPlans = useCallback((smooth = true) => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    plansRef.current?.scrollIntoView?.({ behavior: smooth && !reduce ? "smooth" : "auto", block: "start" });
  }, []);

  // روابط «عرض الباقات» و«ترقية» من الصفحات الأخرى تصل إلى قسم الباقات مباشرة
  useEffect(() => {
    if (hash === "#plans") showPlans(false);
  }, [hash, showPlans]);

  // تغيير نوع الباقة يخفي صفحات من القائمة فوراً، فيُسأل المستخدم ويُذكر له ما يختفي
  const switchScope = async (next: PlanScope) => {
    if (!effectiveOrganization || next === activeScope || switching) return;
    const leaving = pagesOf(activeScope).filter((p) => !pagesOf(next).includes(p));
    const arriving = pagesOf(next).filter((p) => !pagesOf(activeScope).includes(p));
    const ok = await confirmAction({
      title: `التحويل إلى ${PLAN_SCOPE_META[next].label}؟`,
      description: (
        <>
          {leaving.length > 0 && <span className="block">تختفي من القائمة: {leaving.join("، ")}.</span>}
          {arriving.length > 0 && <span className="block">تظهر في القائمة: {arriving.join("، ")}.</span>}
          {leaving.length > 0 && <span className="block">بياناتك في الصفحات المخفية تبقى محفوظة، وتعود معها إذا رجعت إلى باقة تشملها.</span>}
        </>
      ),
      confirmLabel: "تحويل الباقة",
    });
    if (!ok) return;

    setSwitching(true);
    // العمود plan_scope غير مضاف لأنواع قاعدة البيانات المولّدة
    const { error } = await supabase
      .from("organizations")
      .update({ plan_scope: next } as never)
      .eq("id", effectiveOrganization.id);
    setSwitching(false);
    if (error) {
      toast.error(describeError(error, "تعذّر تغيير نوع الباقة. حاول مرة أخرى"));
      return;
    }
    if (isImpersonating) {
      setSavedScope(next);
      toast.success(`تم تحويل حساب المنظّم إلى ${PLAN_SCOPE_META[next].label}. تتغير قائمته عند فتح حسابه من جديد`);
      return;
    }
    toast.success(`تم التحويل إلى ${PLAN_SCOPE_META[next].label}`);
    await refreshProfile();
  };

  const handleSelect = async (plan: PricingPlan, currentPlan: PricingPlan | null) => {
    if (!effectiveUserId) {
      toast.error("يرجى تسجيل الدخول");
      return;
    }
    if (activating) return;

    const validity = monthsLabel(plan.validity_months);
    const paid = plan.price > 0;
    const replaces = currentPlanId
      ? `تحل محل باقتك الحالية${currentPlan ? ` «${currentPlan.name_ar}»` : ""} فوراً، ورصيدها المتبقي لا ينتقل إلى الباقة الجديدة.`
      : null;
    const ok = await confirmAction({
      title: `تفعيل «${plan.name_ar}»؟`,
      description: (
        <>
          <span className="block">
            {paid ? `سعرها ${formatNumber(plan.price)} ر.س، وصلاحيتها ${validity}.` : `باقة مجانية، وصلاحيتها ${validity}.`}
          </span>
          {replaces && <span className="block">{replaces}</span>}
          {paid && <span className="block">التفعيل تجريبي حالياً: لا يُخصم أي مبلغ.</span>}
        </>
      ),
      confirmLabel: "تفعيل الباقة",
    });
    if (!ok) return;

    setActivating(plan.id);
    try {
      const { data: previous, error: readError } = await supabase
        .from("account_subscriptions")
        .select("id")
        .eq("account_id", effectiveUserId)
        .eq("status", "active");
      if (readError) throw readError;

      // الباقة الجديدة تُفعَّل أولاً، وبعد نجاحها فقط تُلغى السابقة.
      // إن فشل التفعيل لم يُمس شيء، فلا يبقى الحساب بلا باقة.
      // Trigger will auto-fill events_quota + expires_at from the plan
      const { error: insertError } = await supabase.from("account_subscriptions").insert({
        account_id: effectiveUserId,
        account_type: "organizer",
        plan_id: plan.id,
        status: "active",
        billing_cycle: "per_event",
        current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
      if (insertError) throw insertError;

      const previousIds = (previous ?? []).map((row) => row.id);
      if (previousIds.length > 0) {
        const cancelPrevious = () =>
          supabase
            .from("account_subscriptions")
            .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
            .in("id", previousIds);
        let { error: cancelError } = await cancelPrevious();
        if (cancelError) ({ error: cancelError } = await cancelPrevious());
        // إن تعذّر الإلغاء تبقى الباقة الجديدة هي المعتمدة لأنها الأحدث، ويُلغى القديم مع أول تغيير قادم
        if (cancelError) describeError(cancelError);
      }

      toast.success(`تم تفعيل «${plan.name_ar}»`);
      setRefreshKey((k) => k + 1);
      await loadCurrent();
    } catch (error) {
      // لم يُلغَ شيء قبل نجاح التفعيل، فنطمئن المستخدم على باقته
      toast.error(`${describeError(error, "تعذّر تفعيل الباقة")}. ${currentPlanId ? "باقتك الحالية لم تتغير" : "لم يتغير شيء في حسابك"}.`);
    } finally {
      setActivating(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="باقات الاشتراك"
          description={`اختر الباقة المناسبة. لكل باقة عدد محدد من ${theEvents} ومدة صلاحية`}
        />

        {/* المرحلة الأولى: باقة الدعوات الخاصة فقط — لا تُعرض خيارات الفعاليات العامة */}
        {!PUBLIC_EVENTS_ENABLED && (
          <Panel title="نوع الباقة">
            <div className="flex items-start gap-3 rounded-xl bg-muted/50 p-4">
              <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                <Mail className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold leading-6">{PLAN_SCOPE_META.private.label}</p>
                  <StatusBadge tone="primary">باقتك الحالية</StatusBadge>
                </div>
                <p className="mt-0.5 text-xs leading-[18px] text-muted-foreground">{PLAN_SCOPE_META.private.desc}</p>
              </div>
            </div>
          </Panel>
        )}

        {/* نوع الباقة — يحدد الميزات الظاهرة في الحساب (دعوات خاصة / فعاليات عامة / شاملة) */}
        {PUBLIC_EVENTS_ENABLED && (
          <Panel title="نوع الباقة" description="يحدد الصفحات الظاهرة في حسابك. الصفحات خارج باقتك تُخفى من القائمة">
            <div className="grid gap-3 lg:grid-cols-3">
              {(Object.keys(PLAN_SCOPE_META) as PlanScope[]).map((k) => {
                const Icon = SCOPE_ICONS[k];
                const active = activeScope === k;
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={switching || !effectiveOrganization}
                    aria-pressed={active}
                    onClick={() => switchScope(k)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                      active ? "bg-secondary ring-2 ring-primary" : "bg-muted/50 hover:bg-muted",
                    )}
                  >
                    <span className={cn("grid h-9 w-9 flex-none place-items-center rounded-[10px] text-primary", active ? "bg-card" : "bg-secondary")}>
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold leading-6">{PLAN_SCOPE_META[k].label}</span>
                        {active && <StatusBadge tone="primary" className="bg-card">باقتك الحالية</StatusBadge>}
                      </span>
                      <span className="mt-0.5 block text-xs leading-[18px] text-muted-foreground">{PLAN_SCOPE_META[k].desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>
        )}

        <div key={refreshKey}>
          <SubscriptionUsageCard onShowPlans={() => showPlans()} />
        </div>

        {/* scroll-mt يبقي العنوان ظاهراً تحت الشريط العلوي الثابت عند النزول إلى القسم */}
        <div ref={plansRef} id="plans" className="scroll-mt-28 space-y-4">
          <h2 className="text-[15px] font-bold leading-6">الباقات المتاحة</h2>
          <AccountNote className="rounded-2xl bg-card p-4 shadow-soft">
            الدفع الإلكتروني للباقات غير مفعّل بعد. تفعيل الباقة من هنا تجريبي ولا يُخصم منه أي مبلغ.
          </AccountNote>
          <PricingPage targetType="organizer" currentPlanId={currentPlanId} busyPlanId={activating} onSelectPlan={handleSelect} />
        </div>
      </div>
    </DashboardLayout>
  );
};

export default OrganizerSubscription;
