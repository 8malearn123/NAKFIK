// أعداد «بانتظار الإجراء» التي تظهر بجانب روابط القائمة الجانبية للأدمن.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface AdminCounts {
  pendingEvents: number;
  pendingProviders: number;
  pendingPayouts: number;
}

const EMPTY: AdminCounts = { pendingEvents: 0, pendingProviders: 0, pendingPayouts: 0 };
const REFRESH_EVENT = "nakfeek:admin-counts";

// آخر قيم معروفة: القائمة تُركَّب من جديد مع كل صفحة، فتبدأ منها بدل وميض الأصفار
let cached: AdminCounts = EMPTY;

/** تستدعيها الصفحة بعد إجراء يغيّر أحد الأعداد (موافقة، رفض، تحويل) لتتحدث القائمة فوراً */
export const refreshAdminCounts = () => window.dispatchEvent(new Event(REFRESH_EVENT));

/** عند تسجيل الخروج */
export const resetAdminCounts = () => {
  cached = EMPTY;
};

const fetchCounts = async (): Promise<AdminCounts> => {
  const [events, providers, payouts] = await Promise.all([
    supabase.from("events").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
    supabase.from("service_providers").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("payouts").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  // فشل أحد الأعداد يبقي قيمته السابقة بدل إظهار صفر مضلل
  return {
    pendingEvents: events.error ? cached.pendingEvents : events.count ?? 0,
    pendingProviders: providers.error ? cached.pendingProviders : providers.count ?? 0,
    pendingPayouts: payouts.error ? cached.pendingPayouts : payouts.count ?? 0,
  };
};

/** يعيد القراءة عند تغيّر `refreshKey` (مسار الصفحة) أو عند استدعاء refreshAdminCounts */
export const useAdminCounts = (refreshKey: string): AdminCounts => {
  const [counts, setCounts] = useState<AdminCounts>(cached);

  useEffect(() => {
    let alive = true;
    const run = () => {
      fetchCounts().then((next) => {
        cached = next;
        if (alive) setCounts(next);
      });
    };
    run();
    window.addEventListener(REFRESH_EVENT, run);
    return () => {
      alive = false;
      window.removeEventListener(REFRESH_EVENT, run);
    };
  }, [refreshKey]);

  return counts;
};
