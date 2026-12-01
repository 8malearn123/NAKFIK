// رسائل الخطأ التي يراها المستخدم: عربية ومفهومة، والتفاصيل التقنية تبقى في الكونسول للمطور.

interface ErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
}

const KNOWN: { test: RegExp; text: string }[] = [
  { test: /duplicate key|already exists|23505/i, text: "هذا العنصر موجود مسبقاً" },
  { test: /foreign key|still referenced|23503/i, text: "لا يمكن الحذف لأن العنصر مستخدم في مكان آخر" },
  { test: /row-level security|permission denied|not allowed|42501|401|403/i, text: "ليست لديك صلاحية لهذا الإجراء" },
  { test: /failed to fetch|network|load failed|timeout/i, text: "تعذّر الاتصال. تحقق من الإنترنت وحاول مرة أخرى" },
  { test: /already (been )?registered|user already/i, text: "هذا البريد الإلكتروني مسجل مسبقاً" },
];

/**
 * يحوّل خطأ الخادم إلى جملة عربية تصلح للعرض.
 * `fallback` جملة تصف ما تعذّر، مثل: "تعذّر حفظ التعديلات".
 */
export const describeError = (error: unknown, fallback = "حدث خطأ غير متوقع. حاول مرة أخرى"): string => {
  const e = (error ?? {}) as ErrorLike;
  const raw = `${e.code ?? ""} ${e.message ?? ""} ${e.details ?? ""}`;
  if (raw.trim()) console.warn("[nakfeek]", raw.trim());
  return KNOWN.find((k) => k.test.test(raw))?.text ?? fallback;
};
