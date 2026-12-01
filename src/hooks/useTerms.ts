import { usePlanScope } from "@/hooks/usePlanScope";

/**
 * مفردات الصفحات المشتركة بحسب باقة الحساب:
 * صاحب مناسبة خاصة (زواج، ملكة، تخرج) يقرأ «مناسبة» و«مدعو»، ومنظم الفعاليات العامة يقرأ «فعالية» و«مسجّل».
 */
export function useTerms() {
  const { canPublic } = usePlanScope();
  const privateOnly = !canPublic;
  return {
    // الحساب للدعوات الخاصة فقط
    privateOnly,
    event: privateOnly ? "مناسبة" : "فعالية",
    theEvent: privateOnly ? "المناسبة" : "الفعالية",
    events: privateOnly ? "مناسبات" : "فعاليات",
    theEvents: privateOnly ? "المناسبات" : "الفعاليات",
    yourEvents: privateOnly ? "مناسباتك" : "فعالياتك",
    attendee: privateOnly ? "مدعو" : "مسجّل",
    attendees: privateOnly ? "مدعوين" : "مسجّلين",
    theAttendees: privateOnly ? "المدعوون" : "المسجّلون",
    // أين تُنشأ وتُدار
    listPath: privateOnly ? "/dashboard/invitations" : "/dashboard/events",
    createPath: privateOnly ? "/dashboard/invitations/new" : "/dashboard/events/create",
    organizer: privateOnly ? "صاحب المناسبة" : "المنظّم",
  };
}
