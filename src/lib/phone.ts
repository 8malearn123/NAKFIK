// أرقام الجوال: المستخدم يكتبها كما يعرفها (05، +966، أرقام هندية، مسافات)،
// وواتساب لا يفتح المحادثة إلا برقم دولي كامل. هنا التحويل الموحد.

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** يحوّل الأرقام الهندية والفارسية إلى 0-9 */
export const toLatinDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (d) => {
    const i = ARABIC_DIGITS.indexOf(d);
    return String(i >= 0 ? i : PERSIAN_DIGITS.indexOf(d));
  });

/**
 * يعيد الرقم بالصيغة الدولية (+9665XXXXXXXX) أو null إن لم يكن رقماً صالحاً.
 * الرقم المحلي بلا مفتاح دولة يُعامل كرقم سعودي.
 */
export const normalizePhone = (raw: string | null | undefined, defaultCountry = "966"): string | null => {
  if (!raw) return null;
  const cleaned = toLatinDigits(raw).trim();
  const hasPlus = cleaned.startsWith("+");
  let digits = cleaned.replace(/\D/g, "");
  if (!digits) return null;

  if (hasPlus) {
    // دولي صريح
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith(defaultCountry) && digits.length >= defaultCountry.length + 8) {
    // 9665XXXXXXXX بلا علامة +
  } else if (digits.startsWith("0")) {
    digits = defaultCountry + digits.slice(1);
  } else if (digits.length <= 9) {
    digits = defaultCountry + digits;
  }

  // +966 05XXXXXXXX: صفر زائد بعد مفتاح الدولة
  if (digits.startsWith(`${defaultCountry}0`)) digits = defaultCountry + digits.slice(defaultCountry.length + 1);

  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
};

/** صالح للإرسال عبر واتساب؟ */
export const isValidPhone = (raw: string | null | undefined) => normalizePhone(raw) !== null;

/** رابط محادثة واتساب برسالة جاهزة، أو null إن كان الرقم غير صالح */
export const whatsappUrl = (phone: string | null | undefined, text?: string): string | null => {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  const base = `https://wa.me/${normalized.slice(1)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
};

/**
 * مفتاح المقارنة عند كشف التكرار: الرقم الدولي كاملاً، فتتطابق صيغ الرقم الواحد كلها
 * (05، 9665، +966، أرقام هندية) ولا يختلط رقمان من دولتين تتشابه أواخرهما.
 */
export const phoneKey = (raw: string | null | undefined): string | null => normalizePhone(raw);
