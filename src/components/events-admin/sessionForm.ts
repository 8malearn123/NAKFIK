// نموذج الجلسة المشترك بين معالج الإنشاء وقسم الجلسات في صفحة التعديل.
import { localId, toLocalInput } from "./eventForm";

export interface SessionDraft {
  // معرّف محلي للجلسة الجديدة، أو معرّف صفها في قاعدة البيانات
  id: string;
  titleAr: string;
  speakerName: string;
  // وقت اليوم بصيغة HH:MM، ويُنسب إلى يوم بداية الفعالية
  startTime: string;
  endTime: string;
  location: string;
}

export const emptySession = (): SessionDraft => ({ id: localId(), titleAr: "", speakerName: "", startTime: "", endTime: "", location: "" });

/** بطاقة جلسة لم يُكتب فيها شيء: تُتجاهل في المعالج لأن الجلسات اختيارية */
export const isSessionBlank = (s: SessionDraft) =>
  !s.titleAr.trim() && !s.speakerName.trim() && !s.startTime && !s.endTime && !s.location.trim();

export type SessionErrors = Partial<Record<"titleAr" | "endTime", string>>;

export const validateSession = (s: SessionDraft): SessionErrors => {
  const errors: SessionErrors = {};
  if (!s.titleAr.trim()) errors.titleAr = "اكتب عنوان الجلسة";
  if (s.startTime && s.endTime && s.endTime <= s.startTime) errors.endTime = "وقت النهاية يجب أن يكون بعد البداية";
  return errors;
};

/** يوم الفعالية (YYYY-MM-DD بالتوقيت المحلي) مع وقت الجلسة → طابع زمني */
export const sessionTimeIso = (day: string, time: string): string | null => {
  if (!day || !time) return null;
  const d = new Date(`${day}T${time}`);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

/** يوم الفعالية المحلي من موعد بدايتها، سواء جاء من حقل النموذج أو من قاعدة البيانات */
export const eventDay = (start: string | null | undefined) => toLocalInput(start).slice(0, 10);

/** أعمدة جدول sessions من نموذج جلسة سليم */
export const sessionPayload = (s: SessionDraft, day: string) => ({
  title_ar: s.titleAr.trim(),
  speaker_name: s.speakerName.trim() || null,
  start_time: sessionTimeIso(day, s.startTime),
  end_time: sessionTimeIso(day, s.endTime),
  location: s.location.trim() || null,
});

export interface SessionRow {
  id: string;
  title_ar: string;
  speaker_name: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  session_order: number | null;
}

export const sessionFromRow = (r: SessionRow): SessionDraft => ({
  id: r.id,
  titleAr: r.title_ar ?? "",
  speakerName: r.speaker_name ?? "",
  startTime: toLocalInput(r.start_time).slice(11, 16),
  endTime: toLocalInput(r.end_time).slice(11, 16),
  location: r.location ?? "",
});

// دقائق اليوم من وقت البداية، أو null لجلسة بلا وقت
const minutesOfDay = (iso: string | null) => {
  const local = toLocalInput(iso);
  return local ? Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16)) : null;
};

/**
 * ترتيب جدول الجلسات كما يراه الزائر: بحسب وقت البداية، وما بلا وقت في الآخر بترتيبه السابق.
 * المقارنة بوقت اليوم لأن تاريخ الجلسة قد يبقى قديماً بعد إعادة جدولة الفعالية أو نسخها.
 */
export const sortSessions = <T extends { start_time: string | null }>(sessions: T[]): T[] =>
  sessions
    .map((session, index) => ({ session, index, minutes: minutesOfDay(session.start_time) }))
    .sort((a, b) => {
      if (a.minutes === null || b.minutes === null) {
        if (a.minutes === b.minutes) return a.index - b.index;
        return a.minutes === null ? 1 : -1;
      }
      return a.minutes - b.minutes || a.index - b.index;
    })
    .map((x) => x.session);
