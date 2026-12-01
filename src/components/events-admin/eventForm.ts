// ثوابت وقواعد تحقق مشتركة بين معالج إنشاء الفعالية وصفحة تعديلها.
import { MIN_DESCRIPTION_LENGTH, MIN_TITLE_LENGTH } from "@/lib/eventHealth";

export const CATEGORIES = [
  { value: "conference", label: "مؤتمر" },
  { value: "workshop", label: "ورشة عمل" },
  { value: "seminar", label: "ندوة" },
  { value: "meetup", label: "لقاء" },
  { value: "other", label: "أخرى" },
];

export const categoryLabel = (value: string) => CATEGORIES.find((c) => c.value === value)?.label ?? value;

// معرّف مؤقت لبطاقة تذكرة أو جلسة لم تُحفظ بعد
let localSeq = 0;
export const localId = () => `new-${Date.now()}-${localSeq++}`;

/* ===== صورة الغلاف ===== */

export const MAX_COVER_MB = 5;
export const MAX_COVER_BYTES = MAX_COVER_MB * 1024 * 1024;

/** سبب رفض الملف كصورة غلاف، أو null إن كان صالحاً */
export const coverFileError = (file: { type: string; size: number }): string | null => {
  if (!file.type.startsWith("image/")) return "اختر ملف صورة بصيغة PNG أو JPG";
  if (file.size > MAX_COVER_BYTES) return `حجم الصورة أكبر من ${MAX_COVER_MB}MB. اختر صورة أصغر`;
  return null;
};

export const fileSizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;

/* ===== التواريخ ===== */

const pad = (n: number) => String(n).padStart(2, "0");

/** طابع زمني → قيمة حقل datetime-local بالتوقيت المحلي */
export const toLocalInput = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** قيمة حقل datetime-local → طابع زمني، أو null إن كانت فارغة أو غير صالحة */
export const localToIso = (local: string): string | null => {
  if (!local) return null;
  const d = new Date(local);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

const timeOf = (local: string) => (local ? new Date(local).getTime() : NaN);

/* ===== الروابط ===== */

/** يقبل الرابط بلا بروتوكول ويعيده كاملاً، أو null إن لم يكن رابطاً صالحاً */
export const normalizeUrl = (raw: string): string | null => {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withProtocol);
    return url.hostname.includes(".") ? withProtocol : null;
  } catch {
    return null;
  }
};

/* ===== التحقق من بيانات الفعالية ===== */

export interface EventDetailsInput {
  titleAr: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  isOnline: boolean;
  venueName: string;
  venueMapUrl: string;
  onlineLink: string;
  descriptionAr: string;
  maxAttendees: string;
}

export type EventDetailsErrors = Partial<Record<keyof EventDetailsInput, string>>;

interface ValidateOptions {
  // قواعد المراجعة (المكان وطول الوصف) تُفرض عند إنشاء فعالية عامة، وتبقى اختيارية لحفظ مسودة
  reviewRules: boolean;
  // الوصف إلزامي في معالج الإنشاء لكل الأنواع
  requireDescription: boolean;
}

/** أخطاء تمنع الحفظ. الحقل الخالي من الخطأ لا يظهر في النتيجة */
export const validateEventDetails = (i: EventDetailsInput, opts: ValidateOptions): EventDetailsErrors => {
  const errors: EventDetailsErrors = {};

  if (i.titleAr.trim().length < MIN_TITLE_LENGTH) errors.titleAr = `اكتب عنوان الفعالية (${MIN_TITLE_LENGTH} أحرف على الأقل)`;

  const start = timeOf(i.startDate);
  const end = timeOf(i.endDate);
  if (!i.startDate || isNaN(start)) errors.startDate = "حدد تاريخ البداية ووقتها";
  if (i.endDate && !isNaN(start) && !(end > start)) errors.endDate = "موعد النهاية يجب أن يكون بعد البداية";

  if (i.registrationDeadline && !isNaN(start)) {
    const deadline = timeOf(i.registrationDeadline);
    const hasEnd = !!i.endDate && end > start;
    if (deadline > (hasEnd ? end : start)) {
      errors.registrationDeadline = hasEnd
        ? "آخر موعد للتسجيل يجب ألا يتجاوز نهاية الفعالية"
        : "آخر موعد للتسجيل يجب ألا يتجاوز بداية الفعالية";
    }
  }

  if (i.isOnline) {
    if (i.onlineLink.trim() && !normalizeUrl(i.onlineLink)) errors.onlineLink = "الرابط غير صحيح. مثال: https://meet.example.com/room";
  } else {
    if (opts.reviewRules && !i.venueName.trim()) errors.venueName = "اكتب اسم المكان، أو فعّل «فعالية أونلاين»";
    if (i.venueMapUrl.trim() && !normalizeUrl(i.venueMapUrl)) errors.venueMapUrl = "الرابط غير صحيح. الصق رابط الموقع من تطبيق الخرائط";
  }

  const description = i.descriptionAr.trim();
  if (opts.requireDescription && !description) errors.descriptionAr = "اكتب وصف الفعالية";
  else if (opts.reviewRules && description.length < MIN_DESCRIPTION_LENGTH) {
    errors.descriptionAr = `اكتب ${MIN_DESCRIPTION_LENGTH} حرفاً على الأقل. كتبت ${description.length}`;
  }

  if (i.maxAttendees.trim()) {
    const max = Number(i.maxAttendees);
    if (!Number.isInteger(max) || max < 1) errors.maxAttendees = "اكتب عدداً صحيحاً أكبر من صفر، أو اترك الحقل فارغاً";
  }

  return errors;
};

/** موعد بداية مضى: تنبيه لا يمنع الحفظ، فقد تُسجَّل فعالية جارية */
export const isPastStart = (startDate: string, now: Date = new Date()) => {
  const start = timeOf(startDate);
  return !isNaN(start) && start < now.getTime();
};
