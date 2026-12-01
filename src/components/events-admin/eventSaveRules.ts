// قواعد حالة الفعالية عند حفظ تعديلها: متى تبقى كما هي، ومتى تعود للمراجعة.

export type EventStatus = "draft" | "pending_review" | "approved" | "published" | "rejected" | "completed" | "cancelled";
export type EventKind = "public" | "private";

// فعالية أُغلقت: تُعدَّل بياناتها ولا تتغير حالتها بالحفظ أبداً
const CLOSED: EventStatus[] = ["cancelled", "completed"];
// فعالية اعتمدتها المراجعة
const LIVE: EventStatus[] = ["published", "approved"];

export const isClosed = (status: string) => CLOSED.includes(status as EventStatus);
export const isLive = (status: string) => LIVE.includes(status as EventStatus);

/** الحقول التي راجعها فريق نكفيك، وتغييرها بعد الاعتماد يستدعي مراجعة جديدة */
export interface MaterialFields {
  title_ar: string | null;
  title_en: string | null;
  type: string | null;
  start_date: string | null;
  end_date: string | null;
  is_online: boolean | null;
  venue_name: string | null;
  venue_address: string | null;
}

const text = (v: string | null | undefined) => (v ?? "").trim();
// حقل التاريخ في النموذج بدقة الدقيقة، فلا نعدّ اختلاف الثواني تغييراً
const minute = (v: string | null | undefined) => (v ? Math.floor(new Date(v).getTime() / 60_000) : null);

/** أسماء ما تغيّر من الحقول الجوهرية، بصياغة تُعرض للمنظم */
export const materialChanges = (before: MaterialFields, after: MaterialFields): string[] => {
  const changed: string[] = [];
  if (text(before.title_ar) !== text(after.title_ar) || text(before.title_en) !== text(after.title_en)) changed.push("العنوان");
  if (minute(before.start_date) !== minute(after.start_date) || minute(before.end_date) !== minute(after.end_date)) changed.push("الموعد");
  // إضافة العنوان التفصيلي لأول مرة توضيح للمكان نفسه، أما تغيير عنوان مكتوب فمكان آخر
  const addressMoved = text(before.venue_address) !== "" && text(before.venue_address) !== text(after.venue_address);
  if (!!before.is_online !== !!after.is_online || text(before.venue_name) !== text(after.venue_name) || addressMoved) changed.push("المكان");
  if ((before.type ?? "public") !== (after.type ?? "public")) changed.push("نوع الفعالية");
  return changed;
};

export interface SaveContext {
  currentStatus: EventStatus;
  originalType: EventKind;
  nextType: EventKind;
  // save = حفظ فقط، submit = حفظ وإرسال للمراجعة
  mode: "save" | "submit";
  materialChanged: boolean;
}

// ما يترتب على الحفظ ويجب أن يوافق عليه المنظم قبل تنفيذه
export type SaveConsequence = "back_to_review" | "becomes_public" | "becomes_private" | null;

export interface SaveDecision {
  status: EventStatus;
  consequence: SaveConsequence;
}

export const decideSaveStatus = (c: SaveContext): SaveDecision => {
  if (isClosed(c.currentStatus)) return { status: c.currentStatus, consequence: null };

  if (c.nextType === "private") {
    if (c.originalType === "private") return { status: c.currentStatus, consequence: null };
    // الخاصة لا تمر بالمراجعة، وتغادر قائمة الفعاليات العامة
    return { status: "published", consequence: "becomes_private" };
  }

  // تحويل خاصة إلى عامة: لا تظهر للجمهور قبل أن تُراجع
  if (c.originalType === "private") {
    return { status: c.mode === "submit" ? "pending_review" : "draft", consequence: "becomes_public" };
  }

  if (c.mode === "submit") return { status: "pending_review", consequence: null };
  if (isLive(c.currentStatus) && c.materialChanged) return { status: "pending_review", consequence: "back_to_review" };
  return { status: c.currentStatus, consequence: null };
};

/** هل يُعرض زر «حفظ وإرسال للمراجعة»؟ */
export const canSubmitForReview = (status: EventStatus, originalType: EventKind, nextType: EventKind) =>
  nextType === "public" && !isClosed(status) && (status === "draft" || status === "rejected" || originalType === "private");

/**
 * الحذف لفعالية لا يتأثر بها أحد: لا مسجلون ولا مدعوون، وليست معروضة للجمهور.
 * الخاصة حالتها «منشورة» من إنشائها دون أن تُعرض للجمهور، فالعبرة فيها بوجود مدعوين.
 */
export const canDeleteEvent = (status: string, type: string, hasPeople: boolean) =>
  !hasPeople && !(type !== "private" && status === "published");

/** الإلغاء بديل الحذف لفعالية قائمة لا تُحذف: يبقى سجلها ويُشعَر مسجلوها */
export const canCancelEvent = (status: string, type: string, hasPeople: boolean) =>
  !isClosed(status) && !canDeleteEvent(status, type, hasPeople);

/** إعادة الجدولة مع إشعار المسجلين لفعالية معتمدة أو ملغاة أو فيها مسجلون. غيرها يُعدَّل موعده من النموذج */
export const canRescheduleEvent = (status: string, hasPeople: boolean) =>
  status !== "completed" && (isLive(status) || status === "cancelled" || hasPeople);
