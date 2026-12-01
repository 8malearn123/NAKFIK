import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type EventRow = Tables<"events">;

export interface EventPageState {
  /** صف الفعالية، أو null قبل اكتمال التحميل وعند عدم وجودها */
  event: EventRow | null;
  loading: boolean;
  /** الرابط خاطئ، أو الفعالية محذوفة، أو تتبع حساباً آخر */
  notFound: boolean;
  /** تعذّر التحميل، كانقطاع الاتصال */
  error: boolean;
  reload: () => Promise<void>;
}

type Status = "loading" | "ready" | "notFound" | "error";

/**
 * صف الفعالية لكل صفحاتها الفرعية (المدعوون، الحضور، البوابات…) مع حالاته الثلاث:
 * موجودة، غير موجودة، أو تعذّر تحميلها. الفعالية التي لا تتبع حساب المنظم تُعامل
 * كغير موجودة حتى لو كانت منشورة ويراها الجميع، فلا تُفتح صفحات إدارتها لغير صاحبها.
 */
export function useEventPage(eventId: string | undefined): EventPageState {
  const { organization, isSuperAdmin } = useAuth();
  const organizationId = organization?.id ?? null;
  const [state, setState] = useState<{ event: EventRow | null; status: Status }>({ event: null, status: "loading" });
  // آخر طلب فقط يكتب النتيجة، فلا تظهر فعالية سابقة بعد الانتقال لأخرى
  const latest = useRef(0);

  const load = useCallback(async () => {
    const run = ++latest.current;
    if (!eventId) {
      setState({ event: null, status: "notFound" });
      return;
    }
    const { data, error } = await supabase.from("events").select("*").eq("id", eventId).maybeSingle();
    if (run !== latest.current) return;
    if (error) {
      // 22P02: المعرّف في الرابط ليس بصيغة صحيحة، فالفعالية غير موجودة
      if (error.code === "22P02") {
        setState({ event: null, status: "notFound" });
        return;
      }
      console.warn("[nakfeek] event", error.code ?? "", error.message);
      // تحديث صامت فشل والفعالية معروضة: نبقيها بدل قلب الصفحة إلى خطأ
      setState((s) => (s.event ? s : { event: null, status: "error" }));
      return;
    }
    const allowed = !!data && (isSuperAdmin || (!!organizationId && data.organization_id === organizationId));
    setState(allowed ? { event: data, status: "ready" } : { event: null, status: "notFound" });
  }, [eventId, organizationId, isSuperAdmin]);

  useEffect(() => {
    setState({ event: null, status: "loading" });
    load();
  }, [load]);

  const reload = useCallback(async () => {
    setState((s) => (s.status === "ready" ? s : { event: null, status: "loading" }));
    await load();
  }, [load]);

  return {
    event: state.event,
    loading: state.status === "loading",
    notFound: state.status === "notFound",
    error: state.status === "error",
    reload,
  };
}
