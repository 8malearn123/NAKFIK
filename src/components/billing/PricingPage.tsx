import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import StatusBadge from "@/components/app/StatusBadge";
import { useTerms } from "@/hooks/useTerms";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Check, Calendar, CreditCard, Loader2, Users } from "lucide-react";

export interface PricingPlan {
  id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  price: number;
  max_events: number | null;
  validity_months: number;
  max_attendees_per_event: number | null;
  max_total_attendees: number | null;
  whatsapp_quota: number | null;
  features: string[];
  badge_color: string | null;
  display_order: number;
}

interface PricingPageProps {
  targetType: "organizer";
  // باقة الحساب الفعّالة الآن: تُعلَّم ولا يُعرض لها زر اشتراك
  currentPlanId?: string | null;
  // الباقة الجاري تفعيلها: زرها يدور وبقية الأزرار تتوقف حتى ينتهي الطلب
  busyPlanId?: string | null;
  onSelectPlan?: (plan: PricingPlan, currentPlan: PricingPlan | null) => void;
}

// الأعداد بصياغة عربية صحيحة، مثل: 3 فعاليات، 50 فعالية، 12 شهراً.
// حساب الدعوات الخاصة يقرأ «مناسبة» و«مدعو» بدل «فعالية» و«مسجّل».
const eventsLabel = (n: number, privateOnly: boolean) => {
  if (n === 1) return privateOnly ? "مناسبة واحدة" : "فعالية واحدة";
  if (n === 2) return privateOnly ? "مناسبتين" : "فعاليتين";
  if (n <= 10) return `${n} ${privateOnly ? "مناسبات" : "فعاليات"}`;
  return `${formatNumber(n)} ${privateOnly ? "مناسبة" : "فعالية"}`;
};
const monthsLabel = (n: number) => {
  if (n === 1) return "شهر واحد";
  if (n === 2) return "شهرين";
  return n <= 10 ? `${n} أشهر` : `${formatNumber(n)} شهراً`;
};
// المعدود بعد العدد: 5 مدعوين، 40 مدعواً، 100 مدعو
const attendeesLabel = (n: number, privateOnly: boolean) => {
  const tail = n % 100;
  const few = privateOnly ? "مدعوين" : "مسجّلين";
  const many = privateOnly ? "مدعواً" : "مسجّلاً";
  const base = privateOnly ? "مدعو" : "مسجّل";
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? few : tail >= 11 ? many : base}`;
};

const PricingPage = ({ targetType, currentPlanId, busyPlanId, onSelectPlan }: PricingPageProps) => {
  const { privateOnly } = useTerms();
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setState("loading");
    const { data, error } = await supabase
      .from("subscription_plans").select("*")
      .eq("target_type", targetType).eq("is_active", true).order("display_order");
    if (error) {
      describeError(error);
      setState("error");
      return;
    }
    setPlans((data || []).map((p) => ({
      ...p,
      price: Number(p.price ?? p.price_per_event ?? 0),
      validity_months: p.validity_months || 1,
      features: Array.isArray(p.features) ? (p.features as string[]) : [],
      display_order: p.display_order ?? 0,
    })));
    setState("ready");
  }, [targetType]);

  useEffect(() => {
    load();
  }, [load]);

  if (state === "loading") {
    return (
      <div className="grid gap-6 sm:grid-cols-2">
        {[1, 2].map((i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-card shadow-soft" />)}
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title="تعذّر تحميل الباقات" onRetry={load} />
      </div>
    );
  }

  if (plans.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState icon={CreditCard} title="لا توجد باقات متاحة حالياً" />
      </div>
    );
  }

  // popular = middle plan based on display order
  const popularIdx = Math.floor(plans.length / 2);
  const currentPlan = plans.find((p) => p.id === currentPlanId) ?? null;
  const eventsUnit = privateOnly ? "مناسبة" : "فعالية";

  return (
    <div className={cn("grid gap-6 sm:grid-cols-2", plans.length === 3 && "xl:grid-cols-3", plans.length >= 4 && "xl:grid-cols-4")}>
      {plans.map((plan, i) => {
        const isCurrent = plan.id === currentPlanId;
        const isPopular = i === popularIdx && plans.length > 1;
        const isBusy = busyPlanId === plan.id;

        const limits: { icon: typeof Calendar; label: string }[] = [];
        limits.push({ icon: Calendar, label: plan.max_events != null ? eventsLabel(plan.max_events, privateOnly) : privateOnly ? "مناسبات غير محدودة" : "فعاليات غير محدودة" });
        limits.push({ icon: Calendar, label: `صالحة لمدة ${monthsLabel(plan.validity_months)}` });
        if (plan.max_attendees_per_event != null) limits.push({ icon: Users, label: `حتى ${attendeesLabel(plan.max_attendees_per_event, privateOnly)} لكل ${eventsUnit}` });
        if (plan.max_total_attendees != null) limits.push({ icon: Users, label: `حتى ${attendeesLabel(plan.max_total_attendees, privateOnly)} إجمالاً` });
        if (plan.whatsapp_quota) limits.push({ icon: Check, label: `${formatNumber(plan.whatsapp_quota)} رسالة واتساب` });

        return (
          <div key={plan.id} className={cn("flex min-w-0 flex-col rounded-2xl bg-card p-6 shadow-soft", isCurrent && "ring-2 ring-primary")}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 text-[15px] font-bold leading-6">{plan.name_ar}</h3>
              {isCurrent ? <StatusBadge tone="primary">باقتك الحالية</StatusBadge> : isPopular && <StatusBadge tone="primary">الأكثر شيوعاً</StatusBadge>}
            </div>
            {plan.description_ar && <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{plan.description_ar}</p>}

            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-[32px] font-bold leading-10">{plan.price === 0 ? "مجاناً" : formatNumber(plan.price)}</span>
              {plan.price > 0 && <span className="text-sm font-semibold text-muted-foreground">ر.س</span>}
            </div>
            <p className="mt-0.5 text-xs leading-[18px] text-muted-foreground">
              {plan.max_events != null
                ? `لـ ${eventsLabel(plan.max_events, privateOnly)}، ${monthsLabel(plan.validity_months)}`
                : monthsLabel(plan.validity_months)}
            </p>

            <ul className="mb-6 mt-5 flex-1 space-y-2.5 border-t border-border pt-5">
              {limits.map((l, li) => (
                <li key={`l${li}`} className="flex items-start gap-2.5 text-sm">
                  <l.icon className="mt-0.5 h-4 w-4 flex-none text-primary" />
                  <span>{l.label}</span>
                </li>
              ))}
              {plan.features.map((f, fi) => (
                <li key={`f${fi}`} className="flex items-start gap-2.5 text-sm">
                  <Check className="mt-0.5 h-4 w-4 flex-none text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            {isCurrent ? (
              <Button disabled className="w-full" variant="outline">باقتك الحالية</Button>
            ) : (
              <Button
                className="w-full"
                variant={isPopular ? "default" : "soft"}
                disabled={!!busyPlanId}
                onClick={() => onSelectPlan?.(plan, currentPlan)}
              >
                {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {isBusy ? "جارٍ التفعيل..." : plan.price === 0 ? "ابدأ مجاناً" : "اشترك الآن"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default PricingPage;
