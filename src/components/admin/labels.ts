// نصوص مشتركة بين صفحات لوحة الأدمن: صيغ الأعداد، مدة الانتظار، وحالات الفعاليات والدعوات.
import type { StatusTone } from "@/components/app/StatusBadge";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { isCancelled, isEnded } from "@/lib/invitations";

export interface CountForms {
  // فعالية واحدة
  one: string;
  // فعاليتان
  two: string;
  // من 3 إلى 10: فعاليات
  few: string;
  // من 11 إلى 99: فعالية، أو منصوبة حيث يلزم مثل «منظماً»
  many: string;
  // بعد المئات إن اختلفت عن السابقة: منظم
  hundred?: string;
}

/** العدد مع معدوده بصيغته الصحيحة: فعالية واحدة، فعاليتان، 3 فعاليات، 11 فعالية */
export const countLabel = (n: number, forms: CountForms) => {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const tail = n % 100;
  if (tail >= 3 && tail <= 10) return `${formatNumber(n)} ${forms.few}`;
  if (tail >= 11) return `${formatNumber(n)} ${forms.many}`;
  return `${formatNumber(n)} ${forms.hundred ?? forms.many}`;
};

export const EVENT_FORMS: CountForms = { one: "فعالية واحدة", two: "فعاليتان", few: "فعاليات", many: "فعالية" };
export const INVITATION_FORMS: CountForms = { one: "دعوة واحدة", two: "دعوتان", few: "دعوات", many: "دعوة" };
export const ORGANIZER_FORMS: CountForms = { one: "منظم واحد", two: "منظمان", few: "منظمين", many: "منظماً", hundred: "منظم" };
export const GUEST_FORMS: CountForms = { one: "مدعو واحد", two: "مدعوان", few: "مدعوين", many: "مدعواً", hundred: "مدعو" };

/** عدد المدعوين في سطر وصفي: لا مدعوين، مدعو واحد، 5 مدعوين، 240 مدعواً */
export const guestsLabel = (n: number) => (n === 0 ? "لا مدعوين" : countLabel(n, GUEST_FORMS));

const DAY = 86_400_000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** مدة الانتظار بالأيام: اليوم، منذ يوم، منذ يومين، منذ 5 أيام، منذ 12 يوماً */
export const sinceLabel = (iso: string | null | undefined) => {
  if (!iso) return "";
  const days = Math.round((dayStart(new Date()) - dayStart(new Date(iso))) / DAY);
  if (days <= 0) return "اليوم";
  if (days === 1) return "منذ يوم";
  if (days === 2) return "منذ يومين";
  const tail = days % 100;
  return `منذ ${formatNumber(days)} ${tail >= 3 && tail <= 10 ? "أيام" : tail >= 11 ? "يوماً" : "يوم"}`;
};

export const EVENT_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "مسودة", tone: "neutral" },
  pending_review: { label: "قيد المراجعة", tone: "warning" },
  approved: { label: "معتمدة", tone: "success" },
  published: { label: "منشورة", tone: "success" },
  rejected: { label: "مرفوضة", tone: "danger" },
  completed: { label: "منتهية", tone: "neutral" },
  cancelled: { label: "ملغاة", tone: "neutral" },
};

export const eventStatus = (status: string): { label: string; tone: StatusTone } =>
  EVENT_STATUS[status] ?? { label: status, tone: "neutral" };

// حالة الدعوة الخاصة كما يراها الأدمن. «منتهية» و«ملغاة» بتعريف لوحة المنظم نفسه حتى لا تختلف الشاشتان
export type InvitationBucket = "active" | "draft" | "ended" | "cancelled";

export const INVITATION_STATUS: Record<InvitationBucket, { label: string; tone: StatusTone }> = {
  active: { label: "نشطة", tone: "success" },
  // المناسبة غير المفعّلة تُسمى «موقوفة» كما في لوحة صاحبها
  draft: { label: "موقوفة", tone: "neutral" },
  ended: { label: "منتهية", tone: "neutral" },
  cancelled: { label: "ملغاة", tone: "danger" },
};

export const invitationBucket = (inv: { status: string; event_date: string }): InvitationBucket => {
  if (isCancelled(inv)) return "cancelled";
  if (isEnded(inv)) return "ended";
  return inv.status === "active" ? "active" : "draft";
};

/** نص حالة فشل التحميل. التفاصيل التقنية تُسجَّل في الكونسول ولا تُعرض */
export const loadErrorText = (error: unknown) => describeError(error, "حدث خلل أثناء تحميل البيانات. حاول مرة أخرى");
