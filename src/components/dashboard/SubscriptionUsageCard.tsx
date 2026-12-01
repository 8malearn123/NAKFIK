import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, AlertTriangle, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope } from "@/hooks/usePlanScope";
import { describeError } from "@/lib/errors";
import { daysLeftLabel, formatDate, formatNumber } from "@/lib/format";

interface SubRow {
  id: string;
  status: string;
  events_quota: number;
  events_used: number;
  expires_at: string | null;
  current_period_end: string;
  plan_id: string;
}

interface PlanRow {
  name_ar: string;
  max_events: number | null;
  validity_months: number;
}

interface SubscriptionUsageCardProps {
  // في صفحة الاشتراك نفسها الأزرار تنزل إلى قسم الباقات بدل رابط يعيد فتح الصفحة ذاتها
  onShowPlans?: () => void;
}

const PLANS_PATH = "/dashboard/subscription#plans";

// عدد الفعاليات المتبقية بصياغة عربية صحيحة
const remainingLabel = (n: number, canPublic: boolean) => {
  if (n === 1) return canPublic ? "فعالية واحدة متبقية" : "مناسبة واحدة متبقية";
  if (n === 2) return canPublic ? "فعاليتان متبقيتان" : "مناسبتان متبقيتان";
  if (n >= 3 && n <= 10) return `${n} ${canPublic ? "فعاليات" : "مناسبات"} متبقية`;
  return `${formatNumber(n)} ${canPublic ? "فعالية" : "مناسبة"} متبقية`;
};

const SubscriptionUsageCard = ({ onShowPlans }: SubscriptionUsageCardProps) => {
  const { canPublic } = usePlanScope();
  const { effectiveUserId } = useEffectiveUser();
  const [sub, setSub] = useState<SubRow | null>(null);
  const [plan, setPlan] = useState<PlanRow | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    if (!effectiveUserId) return;
    setState("loading");
    // الاشتراك الملغى ليس باقة الحساب، فلا يُعرض كأنه فعّال
    const { data: subData, error } = await supabase
      .from("account_subscriptions")
      .select("id, status, events_quota, events_used, expires_at, current_period_end, plan_id")
      .eq("account_id", effectiveUserId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      describeError(error);
      setState("error");
      return;
    }

    setSub((subData as SubRow | null) ?? null);
    setPlan(null);
    if (subData) {
      const { data: planData } = await supabase
        .from("subscription_plans")
        .select("name_ar, max_events, validity_months")
        .eq("id", subData.plan_id)
        .maybeSingle();
      setPlan(planData as PlanRow | null);
    }
    setState("ready");
  }, [effectiveUserId]);

  useEffect(() => {
    load();
  }, [load]);

  // زر الانتقال إلى الباقات: تمرير داخل صفحة الاشتراك، ورابط إليها من أي صفحة أخرى
  const plansButton = (label: string, variant: "default" | "outline", className: string) =>
    onShowPlans ? (
      <Button size="sm" variant={variant} className={className} onClick={onShowPlans}>{label}</Button>
    ) : (
      <Button asChild size="sm" variant={variant} className={className}>
        <Link to={PLANS_PATH}>{label}</Link>
      </Button>
    );

  if (state === "loading") {
    return <div className="h-40 animate-pulse rounded-2xl bg-card shadow-soft" />;
  }

  // تعذّر التحميل لا يُعرض على أنه «لا يوجد اشتراك»
  if (state === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-6 shadow-soft" role="alert">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-[#FBECEA] text-[#B42F24]">
          <AlertTriangle className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold leading-6">تعذّر تحميل بيانات باقتك</h3>
          <p className="text-[13px] leading-5 text-muted-foreground">تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.</p>
        </div>
        <Button size="sm" variant="outline" className="h-10 w-full sm:h-9 sm:w-auto" onClick={load}>
          <RefreshCw className="h-4 w-4" /> إعادة المحاولة
        </Button>
      </div>
    );
  }

  if (!sub) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-6 shadow-soft">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
          <Sparkles className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold leading-6">لا يوجد اشتراك نشط</h3>
          <p className="text-[13px] leading-5 text-muted-foreground">اشترك في باقة لتتمكن من إنشاء {canPublic ? "فعاليات" : "مناسبات"}</p>
        </div>
        {plansButton("عرض الباقات", "default", "h-10 w-full sm:h-9 sm:w-auto")}
      </div>
    );
  }

  const quota = sub.events_quota || plan?.max_events || 0;
  const used = sub.events_used || 0;
  const remaining = Math.max(0, quota - used);
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;

  const expiresAt = sub.expires_at ? new Date(sub.expires_at) : null;
  const now = new Date();
  const isExpired = sub.status === "expired" || (expiresAt && expiresAt <= now);
  const daysLeft = expiresAt ? Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null;
  const isExhausted = quota > 0 && remaining === 0;
  const warning = isExpired || isExhausted || (daysLeft !== null && daysLeft <= 7);

  const barTone = pct >= 90 ? "bg-[#C0392B]" : pct >= 70 ? "bg-[#CC8E3D]" : "bg-primary";
  const expirySoon = daysLeft !== null && daysLeft <= 7;

  return (
    <div className="rounded-2xl bg-card p-6 shadow-soft">
      <div className="flex items-center gap-3">
        <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] ${warning ? "bg-[#FBECEA] text-[#B42F24]" : "bg-secondary text-primary"}`}>
          {warning ? <AlertTriangle className="h-[18px] w-[18px]" /> : <Sparkles className="h-[18px] w-[18px]" />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-bold leading-6">{plan?.name_ar || "باقتك"}</h3>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {isExpired ? "انتهت الصلاحية" : quota > 0 ? `${remainingLabel(remaining, canPublic)} من ${formatNumber(quota)}` : canPublic ? "فعاليات غير محدودة" : "مناسبات غير محدودة"}
          </p>
        </div>
        {plansButton(warning ? "ترقية" : onShowPlans ? "تغيير الباقة" : "إدارة", warning ? "default" : "outline", "h-10 flex-none sm:h-9")}
      </div>

      <div className="mt-5 space-y-3">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-xs leading-[18px]">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Calendar className="h-3.5 w-3.5" />
              {canPublic ? "الفعاليات المستخدمة" : "المناسبات المستخدمة"}
            </span>
            <span className="font-semibold">{formatNumber(used)} من {quota ? formatNumber(quota) : "∞"}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#EFEDF2]">
            <div className={`h-full rounded-full ${barTone}`} style={{ width: `${pct}%` }} />
          </div>
        </div>

        {expiresAt && (
          <div className="flex items-center justify-between gap-3 text-xs leading-[18px]">
            <span className="flex flex-none items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              تنتهي في
            </span>
            <span className={`text-end font-semibold ${isExpired ? "text-[#B42F24]" : expirySoon ? "text-[#9A5F12]" : ""}`}>
              {formatDate(expiresAt)}
              {!isExpired && daysLeft !== null && `، ${daysLeftLabel(sub.expires_at as string)}`}
            </span>
          </div>
        )}

        {isExhausted && !isExpired && (
          <p className="text-xs font-semibold leading-[18px] text-[#B42F24]">
            {canPublic ? "لقد استنفدت رصيدك من الفعاليات. يرجى الترقية لإنشاء فعاليات جديدة." : "لقد استنفدت رصيدك من المناسبات. يرجى الترقية لإنشاء مناسبات جديدة."}
          </p>
        )}
      </div>
    </div>
  );
};

export default SubscriptionUsageCard;
