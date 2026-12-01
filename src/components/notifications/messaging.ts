// أدوات تبويبات الإشعارات المشتركة: طرق الإرسال، متغيرات الرسالة، سجل الرسائل وصياغة أسباب الفشل.
import { MessageSquare, Server, Smartphone, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber } from "@/lib/format";

/* ======================= طرق الإرسال ======================= */

export type SendMethod = "deeplink" | "nakfeek" | "rest_api" | "qr_gateway";

export const isSendMethod = (value: unknown): value is SendMethod =>
  value === "deeplink" || value === "nakfeek" || value === "rest_api" || value === "qr_gateway";

// الربط عبر مزود خارجي بنوعيه: خيار تقني يعيش في الإعدادات المتقدمة
export const isTechnicalMethod = (method: SendMethod) => method === "rest_api" || method === "qr_gateway";

interface MethodMeta {
  label: string;
  // جملة واحدة تشرح ما يحدث عند الإرسال
  description: string;
  icon: LucideIcon;
}

const TECHNICAL_META: MethodMeta = {
  label: "ربط واتساب الخاص بك",
  description: "تُرسل الرسائل تلقائياً عبر مزود واتساب المربوط بحسابك.",
  icon: Server,
};

export const METHOD_META: Record<SendMethod, MethodMeta> = {
  deeplink: {
    label: "واتساب من جوالك (يدوي)",
    description: "نفتح لك محادثة كل مستلم والرسالة مكتوبة، وأنت تضغط إرسال.",
    icon: Smartphone,
  },
  nakfeek: {
    label: "الإرسال من خلال نكفيك",
    description: "تُرسل الرسائل تلقائياً من رقم نكفيك ضمن حصة باقتك.",
    icon: MessageSquare,
  },
  rest_api: TECHNICAL_META,
  qr_gateway: TECHNICAL_META,
};

/** الطريقة المفعّلة للحساب. بلا إعداد محفوظ، أو عند تعذّر القراءة، تبقى اليدوية لأنها لا ترسل شيئاً من تلقاء نفسها */
export const fetchActiveMethod = async (accountId: string): Promise<SendMethod> => {
  const { data } = await supabase
    .from("whatsapp_connections")
    .select("connection_type")
    .eq("account_id", accountId)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return isSendMethod(data?.connection_type) ? data.connection_type : "deeplink";
};

/* ======================= المستلمون والأعداد ======================= */

export interface Recipient {
  // مفتاح ثابت للمستلم داخل القائمة: الرقم مع الاسم
  id: string;
  name: string;
  // بالصيغة الدولية +9665XXXXXXXX
  phone: string;
}

/** من لا يملك رقماً صالحاً لواتساب: لا تُفتح له محادثة ويُعرض للعلم */
export interface SkippedRecipient {
  id: string;
  name: string;
  phone: string | null;
}

interface CountForms {
  one: string;
  two: string;
  // المثنى بعد حرف جر أو مفعولاً به
  twoObject?: string;
  few: string;
  many: string;
  base: string;
}

// واحد، مثنى، جمع من 3 إلى 10، ثم تمييز مفرد
const countLabel = (n: number, forms: CountForms, object = false) => {
  if (n === 1) return forms.one;
  if (n === 2) return (object && forms.twoObject) || forms.two;
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? forms.few : tail >= 11 ? forms.many : forms.base}`;
};

/** مستلم واحد، مستلمان، 5 مستلمين، 12 مستلماً. `object` بعد حرف جر: «إلى مستلمَين» */
export const recipientsLabel = (n: number, object = false) =>
  n === 0
    ? "لا مستلمين"
    : countLabel(n, { one: "مستلم واحد", two: "مستلمان", twoObject: "مستلمَين", few: "مستلمين", many: "مستلماً", base: "مستلم" }, object);

export const messagesLabel = (n: number) =>
  countLabel(n, { one: "رسالة واحدة", two: "رسالتان", few: "رسائل", many: "رسالة", base: "رسالة" });

export { fetchAllRows } from "@/lib/fetchAll";

/* ======================= متغيرات الرسالة ======================= */

/** قيم المناسبة أو الفعالية المختارة. الفارغ منها يعني أن متغيره لا يمكن تعبئته */
export interface MessageContext {
  title: string;
  date: string;
  time: string;
  venue: string;
}

export const NO_CONTEXT: MessageContext = { title: "", date: "", time: "", venue: "" };

// يُكتب مكان الاسم حين لا نعرفه (الأرقام المخصصة مثلاً)
export const NAME_FALLBACK = "ضيفنا الكريم";

export type VariableKey = "name" | "title" | "date" | "time" | "venue";
export type VariableValues = Record<VariableKey, string>;

// المفاتيح بلا مسافات ولا شرطات سفلية، فيُقبل الرمز ولو كُتب بمسافة مكان الشرطة
const TOKEN_KEYS: Record<string, VariableKey> = {
  "{{اسمالضيف}}": "name",
  "{{اسمالمدعو}}": "name",
  // الصيغة المستعملة في رسائل صفحة المناسبة
  "{الاسم}": "name",
  "{{اسمالفعالية}}": "title",
  "{{اسمالمناسبة}}": "title",
  "{{التاريخ}}": "date",
  "{{الوقت}}": "time",
  "{{المكان}}": "venue",
};

const tokenPattern = () => /\{\{[^{}]*\}\}|\{الاسم\}/g;
const keyOfToken = (token: string): VariableKey | undefined => TOKEN_KEYS[token.replace(/[\s_]/g, "")];

/** يضع القيم مكان المتغيرات. المعاينة والإرسال يمران من هنا، فما يُعرض هو ما يُرسل */
export const fillTemplate = (template: string, values: VariableValues): string =>
  template.replace(tokenPattern(), (token) => {
    const key = keyOfToken(token);
    return key ? values[key] : token;
  });

export const valuesFor = (context: MessageContext, name: string | null | undefined): VariableValues => ({
  ...context,
  name: name?.trim() || NAME_FALLBACK,
});

export const usesVariable = (template: string, key: VariableKey) =>
  (template.match(tokenPattern()) ?? []).some((token) => keyOfToken(token) === key);

export interface TemplateProblems {
  // متغيرات مستعملة في النص ولا قيمة لها
  missing: VariableKey[];
  // رموز بين أقواس لا نعرفها، وكانت ستصل للمستلم كما هي
  unknown: string[];
}

/** ما يمنع إرسال النص كما هو، حتى لا تصل رسالة فيها فراغ مكان الموعد أو رمز لم يُستبدل */
export const templateProblems = (template: string, context: MessageContext): TemplateProblems => {
  const missing = new Set<VariableKey>();
  const unknown = new Set<string>();
  for (const token of template.match(tokenPattern()) ?? []) {
    const key = keyOfToken(token);
    if (!key) unknown.add(token);
    else if (key !== "name" && !context[key]) missing.add(key);
  }
  return { missing: [...missing], unknown: [...unknown] };
};

export const hasProblems = (problems: TemplateProblems) => problems.missing.length > 0 || problems.unknown.length > 0;

/* ======================= الإرسال والسجل ======================= */

export interface SendResult {
  ok: boolean;
  // السبب كما وصل من الخادم، ويُعرض للمستخدم عبر explainFailure
  reason: string | null;
}

// رد الخادم عند الفشل يحمل السبب في جسمه، ورسالة الخطأ العامة لا تفيد صاحب الحساب
const reasonOf = async (error: unknown): Promise<string> => {
  const e = (error ?? {}) as { message?: string; context?: unknown };
  if (typeof Response !== "undefined" && e.context instanceof Response) {
    try {
      const body = await e.context.clone().json();
      if (body?.error) return String(body.error);
    } catch {
      // الرد ليس JSON
    }
  }
  return e.message || "unknown";
};

/** إرسال آلي عبر الطريقة المربوطة بالحساب (نكفيك أو مزود خارجي) */
export const sendViaProvider = async (phone: string, message: string, name?: string | null): Promise<SendResult> => {
  try {
    const { data, error } = await supabase.functions.invoke("send-whatsapp", {
      body: { phone, message, recipient_name: name || null, type: "custom_message" },
    });
    if (error) return { ok: false, reason: await reasonOf(error) };
    if (!data?.success) return { ok: false, reason: String(data?.error || "send failed") };
    // الخادم يرد بنجاح على الطريقة اليدوية دون أن يرسل شيئاً
    if (data.method === "deeplink") return { ok: false, reason: "manual method active" };
    return { ok: true, reason: null };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "network" };
  }
};

export interface LogEntry {
  userId: string;
  phone: string;
  name?: string | null;
  message: string;
  status: "sent" | "failed";
  // فُتحت المحادثة بضغطة المستخدم، والإرسال الفعلي يتم داخل واتساب
  manual?: boolean;
  error?: string | null;
}

/**
 * يكتب صفاً في سجل الرسائل (جدول notifications الذي يقرؤه تبويب «السجل»).
 * الإرسال اليدوي لا يصلنا عنه تأكيد، فيُحفظ بلا وقت إرسال ويعرضه السجل «فُتحت المحادثة».
 * السجل ثانوي: فشل الكتابة لا يوقف الإرسال ولا يظهر للمستخدم.
 */
export const logMessage = async (entry: LogEntry): Promise<void> => {
  try {
    await supabase.from("notifications").insert({
      user_id: entry.userId,
      recipient_phone: entry.phone,
      recipient_name: entry.name?.trim() || null,
      type: "custom_message",
      channel: "whatsapp",
      status: entry.status,
      message: entry.message,
      error_message: entry.status === "failed" ? entry.error ?? null : null,
      sent_at: entry.status === "sent" && !entry.manual ? new Date().toISOString() : null,
    });
  } catch {
    // لا شيء: الرسالة نفسها لم تتأثر
  }
};

const FAILURES: { test: RegExp; text: string }[] = [
  { test: /manual method/i, text: "طريقة الإرسال المحفوظة يدوية، فلم تُرسل الرسالة تلقائياً. أرسلها من واتساب جوالك." },
  { test: /platform whatsapp/i, text: "الإرسال من خلال نكفيك غير متاح حالياً." },
  { test: /endpoint url|not configured|connection not found|unknown connection/i, text: "إعدادات الربط التقني غير مكتملة. راجعها في تبويب إعدادات واتساب." },
  { test: /unauthorized|missing authorization|jwt|401/i, text: "انتهت جلستك. سجّل الدخول ثم أعد الإرسال." },
  { test: /failed to send a request|failed to fetch|network|load failed|timeout/i, text: "انقطع الاتصال بالإنترنت أثناء الإرسال." },
  { test: /external api failed|failed to send/i, text: "رفض مزود واتساب الرسالة. تحقق من رقم المستلم ومن بيانات الربط." },
  { test: /phone/i, text: "رقم الجوال ناقص أو غير صالح." },
];

/** سبب الفشل المحفوظ بصياغة يفهمها صاحب الحساب، والتفاصيل التقنية تبقى في قاعدة البيانات */
export const explainFailure = (raw: string | null | undefined): string => {
  const text = raw?.trim();
  if (!text) return "لم يصلنا سبب الفشل.";
  // الخادم يرسل بعض الأسباب بالعربية جاهزة، مثل انتهاء الرصيد
  if (/[؀-ۿ]/.test(text)) return text;
  return FAILURES.find((f) => f.test.test(text))?.text ?? "تعذّر الإرسال لسبب تقني. حاول مرة أخرى.";
};
