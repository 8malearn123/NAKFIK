// متى تنتهي الفعالية فعلاً. التذكرة تبقى صالحة للعرض عند البوابة طوال الفعالية،
// لا حتى دقيقة بدايتها فقط، لأن أغلب الحضور يصلون بعد الموعد المعلن.

const FALLBACK_DURATION_MS = 12 * 60 * 60 * 1000;

export interface EventWindow {
  start_date: string;
  end_date?: string | null;
}

/** نهاية الفعالية، أو 12 ساعة بعد بدايتها إن لم يُحدَّد وقت النهاية (أو كان قبل البداية) */
export const eventEndsAt = (event: EventWindow): Date => {
  const start = new Date(event.start_date).getTime();
  const end = event.end_date ? new Date(event.end_date).getTime() : NaN;
  return new Date(Number.isFinite(end) && end >= start ? end : start + FALLBACK_DURATION_MS);
};

export const hasEventStarted = (event: EventWindow, now: Date = new Date()): boolean =>
  now.getTime() >= new Date(event.start_date).getTime();

export const hasEventEnded = (event: EventWindow, now: Date = new Date()): boolean =>
  now.getTime() > eventEndsAt(event).getTime();
