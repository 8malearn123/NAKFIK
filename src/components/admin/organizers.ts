// أدوات مشتركة لصفحات الأدمن التي تتعامل مع المنظمين:
// «دخول كالمنظم»، اسم الباقة، إيقاف الحساب وتفعيله، وإشعار مالك المؤسسة.
import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { confirmAction } from "@/components/app/ConfirmDialog";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";

export interface OrganizerTarget {
  id: string;
  name?: string | null;
  owner_id?: string | null;
}

interface LoginOptions {
  // صفحة المنظم التي يُفتح عليها، والافتراضي لوحته الرئيسية
  to?: string;
  // صفحة الأدمن التي يعود إليها زر الخروج، والافتراضي الصفحة الحالية
  returnTo?: string;
  // انتقال آلي: لا يُضاف لسجل المتصفح حتى لا يعيد زر الرجوع تنفيذه
  replace?: boolean;
  // مفتاح حالة الانشغال إن اختلف عن معرّف المؤسسة (صف دعوة مثلاً)
  busyKey?: string;
  successText?: string;
}

/** «دخول كالمنظم»: يفتح لوحة المنظم بحساب مالك المؤسسة ويحفظ صفحة الأدمن الحالية للعودة إليها */
export const useOrganizerLogin = () => {
  const { startImpersonation } = useImpersonation();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loginAs = useCallback(
    async (org: OrganizerTarget | null | undefined, options: LoginOptions = {}): Promise<boolean> => {
      if (!org?.owner_id) {
        toast.error("لا يوجد حساب مالك لهذه المؤسسة");
        return false;
      }
      setBusyKey(options.busyKey ?? org.id);
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, account_type")
        .eq("id", org.owner_id)
        .maybeSingle();
      setBusyKey(null);
      if (error) {
        toast.error(describeError(error, "تعذّر فتح حساب المنظم. حاول مرة أخرى"));
        return false;
      }
      if (!profile) {
        toast.error("تعذّر العثور على حساب المنظم");
        return false;
      }
      // لوحة المنظم لا تفتح إلا لحساب منظم، فنوضح السبب بدل تحويل صامت للصفحة الرئيسية
      if (profile.account_type !== "organizer") {
        toast.error("حساب مالك هذه المؤسسة ليس حساب منظم");
        return false;
      }
      startImpersonation(
        { id: profile.id, full_name: profile.full_name, email: profile.email, account_type: profile.account_type },
        options.returnTo ?? `${pathname}${search}`,
      );
      toast.success(options.successText ?? `دخلت كالمنظم «${profile.full_name || profile.email || org.name || "منظم"}»`);
      navigate(options.to ?? "/dashboard", { replace: options.replace });
      return true;
    },
    [navigate, pathname, search, startImpersonation],
  );

  return { loginAs, busyKey };
};

/* ======================= الباقة ======================= */

// القيمة القديمة في organizations.subscription_plan، وتُعرض عند غياب اشتراك نشط
const LEGACY_PLAN_LABELS: Record<string, string> = { free: "المجانية", starter: "الأساسية", pro: "الاحترافية", enterprise: "المؤسسية" };

/** اسم الباقة المعروض: من الاشتراك النشط أولاً، ثم الحقل القديم */
export const planLabel = (legacyPlan: string | null | undefined, activePlanName?: string | null) =>
  activePlanName || (legacyPlan ? LEGACY_PLAN_LABELS[legacyPlan] || legacyPlan : "—");

type PlanRef = { name_ar?: string | null } | { name_ar?: string | null }[] | null | undefined;

/**
 * اسم باقة الاشتراك النشط لكل مالك مؤسسة (account_id هو حساب المالك).
 * فشل القراءة يعيد خريطة فارغة، فتعرض الصفحة الحقل القديم ولا تتعطل.
 */
export const fetchActivePlanNames = async (ownerIds?: string[]): Promise<Map<string, string>> => {
  const names = new Map<string, string>();
  if (ownerIds && ownerIds.length === 0) return names;

  let query = supabase
    .from("account_subscriptions")
    .select("account_id, plan:subscription_plans(name_ar)")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (ownerIds) query = query.in("account_id", ownerIds);
  const { data, error } = await query;
  if (error) {
    describeError(error);
    return names;
  }
  for (const row of (data ?? []) as unknown as { account_id: string; plan: PlanRef }[]) {
    const plan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
    // الأحدث أولاً، فلا يستبدله اشتراك أقدم للحساب نفسه
    if (plan?.name_ar && !names.has(row.account_id)) names.set(row.account_id, plan.name_ar);
  }
  return names;
};

/* ======================= إيقاف الحساب وتفعيله ======================= */

/**
 * يسأل ثم يبدّل organizations.is_active.
 * يعيد الحالة الجديدة، أو null إن ألغى الأدمن أو فشل الحفظ. `onStart` تُستدعى بعد التأكيد لإظهار الانشغال.
 */
export const toggleOrganizationActive = async (
  org: { id: string; name: string; is_active: boolean },
  onStart?: () => void,
): Promise<boolean | null> => {
  const next = !org.is_active;
  const confirmed = await confirmAction(
    next
      ? {
          title: `تفعيل حساب «${org.name}»؟`,
          description: "يستعيد المنظم إمكانية إنشاء الفعاليات.",
          confirmLabel: "تفعيل الحساب",
        }
      : {
          title: `إيقاف حساب «${org.name}»؟`,
          description: "لن يستطيع المنظم إنشاء فعاليات جديدة حتى تعيد تفعيل حسابه. فعالياته ودعواته الحالية تبقى كما هي، ويبقى قادراً على الدخول.",
          confirmLabel: "إيقاف الحساب",
        },
  );
  if (!confirmed) return null;

  onStart?.();
  const { error } = await supabase.from("organizations").update({ is_active: next }).eq("id", org.id);
  if (error) {
    toast.error(describeError(error, next ? "تعذّر تفعيل الحساب. حاول مرة أخرى" : "تعذّر إيقاف الحساب. حاول مرة أخرى"));
    return null;
  }
  toast.success(next ? `فُعّل حساب «${org.name}»` : `أُوقف حساب «${org.name}»`);
  return next;
};

/* ======================= إشعار المالك ======================= */

/**
 * إشعار داخل المنصة لمالك المؤسسة عن قرار اتخذته الإدارة.
 * فشله لا يوقف القرار نفسه، ويعيد هل سُجّل الإشعار فعلاً حتى لا تدّعي الواجهة ما لم يحدث.
 */
export const notifyOwner = async (
  ownerId: string | null | undefined,
  note: { title: string; body: string; link?: string },
): Promise<boolean> => {
  if (!ownerId) return false;
  try {
    const { error } = await supabase
      .from("in_app_notifications")
      .insert({ user_id: ownerId, title: note.title, body: note.body, link: note.link ?? "/dashboard/events", is_read: false });
    return !error;
  } catch {
    return false;
  }
};
