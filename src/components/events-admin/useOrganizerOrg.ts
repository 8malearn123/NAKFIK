import { useEffect, useState } from "react";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";

type EffectiveOrganization = NonNullable<ReturnType<typeof useEffectiveUser>["effectiveOrganization"]>;

// صف المؤسسة يُحمَّل كاملاً، وهذه أعمدة منه نحتاجها ولم تُذكر في نوع الخطاف
export type OrganizerOrg = EffectiveOrganization & { brand_color?: string | null };

/**
 * مؤسسة المنظم صاحب اللوحة: حسابه هو، أو المنظم الذي دخل الأدمن بحسابه.
 * `resolving` تبقى صحيحة ما دمنا لا نعرف بعد إن كان للحساب مؤسسة، حتى لا تظهر
 * حالة «لا توجد مؤسسة» للحظة قبل أن يبدأ تحميل مؤسسة المنظم.
 */
export const useOrganizerOrg = () => {
  const { effectiveOrganization, effectiveUserId, isImpersonating, loading } = useEffectiveUser();
  // أول رسم يسبق بدء التحميل، فلا نعتمد على loading وحدها
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!loading) setSettled(true);
  }, [loading]);

  const organization = effectiveOrganization as OrganizerOrg | null;
  return {
    organization,
    userId: effectiveUserId,
    isImpersonating,
    resolving: !organization && (loading || !settled),
  };
};
