// استنتاج "الإجراءات المطلوبة" للمنظّم من بيانات فعالياته الفعلية.

export interface ActionSourceEvent {
  id: string;
  title_ar: string;
  status: string;
  start_date: string;
  // عامة أو خاصة، وتحدد الصفحة التي يُجهَّز منها الحضور
  type?: string | null;
  max_attendees?: number | null;
  current_attendees_count?: number | null;
}

export type ActionType = "pendingReview" | "draft" | "startingSoon" | "almostFull" | "soldOut";

export interface ActionItem {
  type: ActionType;
  eventId: string;
  eventTitle: string;
  eventType: "public" | "private";
  detail?: string;
}

const SOON_DAYS = 7;
const ALMOST_FULL_RATIO = 0.8;

// فرق الأيام بالتقويم لا بالساعات: فعالية مساء اليوم "اليوم" لا "غداً"، وفعالية الأمس لا تُحسب
const calendarDaysUntil = (target: Date, now: Date) => {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOfDay(target) - startOfDay(now)) / 86_400_000);
};

const soonLabel = (daysLeft: number) => {
  if (daysLeft === 0) return "اليوم";
  if (daysLeft === 1) return "غداً";
  if (daysLeft === 2) return "خلال يومين";
  return `خلال ${daysLeft} أيام`;
};

export const deriveActionItems = (
  events: ActionSourceEvent[],
  now: Date = new Date(),
): ActionItem[] => {
  const items: ActionItem[] = [];

  for (const e of events) {
    const base = {
      eventId: e.id,
      eventTitle: e.title_ar,
      eventType: e.type === "private" ? ("private" as const) : ("public" as const),
    };

    if (e.status === "pending_review") {
      items.push({ ...base, type: "pendingReview" });
      continue;
    }
    if (e.status === "draft") {
      items.push({ ...base, type: "draft" });
      continue;
    }
    if (e.status !== "published" && e.status !== "approved") continue;

    const daysLeft = calendarDaysUntil(new Date(e.start_date), now);

    const max = e.max_attendees ?? null;
    const count = e.current_attendees_count ?? 0;
    if (max && count >= max) {
      items.push({ ...base, type: "soldOut" });
    } else if (max && count / max >= ALMOST_FULL_RATIO) {
      items.push({ ...base, type: "almostFull", detail: `${Math.round((count / max) * 100)}%` });
    }

    if (daysLeft >= 0 && daysLeft <= SOON_DAYS) {
      items.push({ ...base, type: "startingSoon", detail: soonLabel(daysLeft) });
    }
  }

  // الأهم أولاً
  const priority: Record<ActionType, number> = {
    pendingReview: 0,
    draft: 1,
    soldOut: 2,
    almostFull: 3,
    startingSoon: 4,
  };
  return items.sort((a, b) => priority[a.type] - priority[b.type]).slice(0, 6);
};

/** الصفحة التي يُنجَز فيها الإجراء فعلاً، لا مجرد صفحة الفعالية */
export const actionItemLink = (item: ActionItem): string => {
  const base = `/dashboard/events/${item.eventId}`;
  switch (item.type) {
    case "pendingReview":
      return "/dashboard/events?status=pending_review";
    case "draft":
      return `${base}/edit`;
    case "startingSoon":
      // الفعالية العامة تُتابَع من قائمة الحضور، والخاصة من قائمة المدعوين
      return item.eventType === "private" ? `${base}/guests` : `${base}/attendance`;
    case "almostFull":
    case "soldOut":
      // السعة والتذاكر في قسم التذاكر من صفحة التعديل
      return `${base}/edit#tickets`;
  }
};
