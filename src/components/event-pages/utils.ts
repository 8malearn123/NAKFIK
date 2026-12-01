// أدوات صغيرة مشتركة بين صفحات الفعالية الواحدة
import { supabase } from "@/integrations/supabase/client";

interface ServerError {
  code?: string;
  message?: string;
}

/** جداول أُضيفت بعد توليد أنواع قاعدة البيانات، فنصل إليها بلا أنواع مولّدة ونحدد شكل صفوفها عند القراءة */
export const untyped = (table: "event_days" | "event_day_staff" | "checkpoint_days" | "event_staff" | "event_featured_cards") =>
  supabase.from(table as never);

/** معرّف حساب نكفيك المسجل بهذا البريد، أو null إن لم يوجد حساب به */
export const findUserIdByEmail = async (email: string): Promise<{ id: string | null; error: ServerError | null }> => {
  const { data, error } = await supabase.rpc("find_user_id_by_email" as never, { p_email: email.trim() } as never);
  return { id: (data as unknown as string | null) || null, error };
};

/** الجدول أو العمود أو الدالة غير موجودة في قاعدة البيانات: الميزة لم تُفعَّل لهذا الحساب بعد */
export const isMissingFeature = (error: ServerError | null | undefined) =>
  !!error &&
  (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(error.code ?? "") ||
    /schema cache|does not exist/i.test(error.message ?? ""));

export const FEATURE_UNAVAILABLE = "هذه الميزة غير مفعّلة في حسابك حالياً. تواصل مع الدعم لتفعيلها.";

/** تاريخ اليوم بتوقيت الجهاز بصيغة YYYY-MM-DD، للمقارنة مع أعمدة التاريخ دون انزياح المنطقة الزمنية */
export const localDateKey = (value: string | number | Date = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** يقرأ YYYY-MM-DD كتاريخ محلي، فـ new Date("2026-12-10") تعيده منتصف ليل UTC وقد ينزاح يوماً */
export const dateFromKey = (key: string) => {
  const [y, m, d] = key.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** نسخ إلى الحافظة مع نتيجة صريحة، فبعض المتصفحات ترفض النسخ خارج HTTPS */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
