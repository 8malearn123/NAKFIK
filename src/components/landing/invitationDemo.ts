import { useMemo, useState } from "react";
import { landingDict, type LandingCopy } from "@/i18n/pages/landing";

// حالة الدعوة التجريبية في الصفحة الرئيسية: الاسم الذي يكتبه الزائر والمناسبة وردّ الضيف
// تنتقل بين الأقسام (البطاقة ← رسالة واتساب ← قائمة الردود ← البوابة ← الخاتمة).

export type Rsvp = "pending" | "confirmed" | "declined";

export type OccasionStyle = {
  theme: string;
  // نهاية التدرج: نفس معادلة shade(theme, -15) في DesignPreview
  deep: string;
  accent: string;
  headingFont: string;
  ornament: string;
};

// ألوان وخطوط القوالب الافتراضية لكل نوع مناسبة في لوحة الدعوات
export const OCCASION_STYLES: Record<string, OccasionStyle> = {
  wedding: { theme: "#7B2C50", deep: "#55062A", accent: "#D4A574", headingFont: "Amiri", ornament: "floral" },
  milka: { theme: "#9B5C8F", deep: "#753669", accent: "#E8C5D0", headingFont: "Amiri", ornament: "arabesque" },
  graduation: { theme: "#1E3A5F", deep: "#001439", accent: "#C9A84C", headingFont: "Cairo", ornament: "art-deco" },
  opening: { theme: "#A03C4A", deep: "#7A1624", accent: "#CC8E3D", headingFont: "Cairo", ornament: "geometric" },
  forum: { theme: "#0F1B3D", deep: "#000017", accent: "#C9A84C", headingFont: "Cairo", ornament: "art-deco" },
};

// أرقام الردود التجريبية قبل رد الضيف الذي كتب الزائر اسمه (وهو من ضمن "بانتظار")
export const DEMO_TALLY = { confirmed: 148, waiting: 37, declined: 12 };

// يخفّف لون القالب بخلطه بالأبيض (amount بين 0 و1 هو نصيب اللون). يُحسب هنا بدل color-mix في CSS
// حتى تعمل خلفية صفحة الدعوة في المتصفحات الأقدم.
export const tint = (hex: string, amount: number) => {
  const value = parseInt(hex.slice(1), 16);
  const mix = (channel: number) => Math.round(255 + (channel - 255) * amount);
  return `rgb(${mix(value >> 16)} ${mix((value >> 8) & 255)} ${mix(value & 255)})`;
};

// يستبدل {key} في نصوص القاموس بقيمها
export const fillTemplate = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

type Lang = "ar" | "en";

// موعد كل مناسبة تجريبية: أول يوم بهذا الترتيب في الأسبوع (0 = الأحد) بعد مهلة بالأيام من اليوم.
// التواريخ تُحسب عند فتح الصفحة، فلا تظهر للزائر دعوة بتاريخ مضى مهما طال عمر الصفحة.
const OCCASION_DAYS: Record<string, { weekday: number; lead: number }> = {
  wedding: { weekday: 4, lead: 14 },
  milka: { weekday: 5, lead: 9 },
  graduation: { weekday: 3, lead: 20 },
  opening: { weekday: 0, lead: 7 },
  forum: { weekday: 2, lead: 24 },
};

const upcoming = ({ weekday, lead }: { weekday: number; lead: number }) => {
  const day = new Date();
  // منتصف النهار حتى لا يغيّر اليومَ فرقُ التوقيت الصيفي
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() + lead);
  while (day.getDay() !== weekday) day.setDate(day.getDate() + 1);
  return day;
};

// التقويم الميلادي بأرقام لاتينية كما في بقية المنصة
const DATE_LOCALE: Record<Lang, string> = { ar: "ar-SA-u-ca-gregory-nu-latn", en: "en-GB" };

// أجزاء التاريخ بلغة الصفحة. تُركَّب بقوالب القاموس لا بتنسيق المتصفح، فيبقى شكلها واحداً في كل المتصفحات.
const dateParts = (day: Date, lang: Lang) => {
  const parts = new Intl.DateTimeFormat(DATE_LOCALE[lang], { weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(day);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: part("weekday"), day: part("day"), month: part("month"), year: part("year") };
};

// مناسبات القاموس بعد إضافة تواريخها المحسوبة
const withDates = (copy: LandingCopy, lang: Lang) =>
  copy.occasions.map((o) => {
    const day = upcoming(OCCASION_DAYS[o.key]);
    const parts = dateParts(day, lang);
    return {
      ...o,
      title: fillTemplate(o.title, parts),
      shareTitle: fillTemplate(o.shareTitle, parts),
      date: fillTemplate(copy.dates.full, parts),
      day,
    };
  });

export type Occasion = ReturnType<typeof withDates>[number];

export function useInvitationDemo(lang: Lang) {
  const copy = landingDict[lang];
  const [occasionKey, setOccasionKey] = useState("wedding");
  // null = الاسم الافتراضي حسب اللغة، وأي نص (حتى الفارغ) = ما كتبه الزائر
  const [typedName, setTypedName] = useState<string | null>(null);
  const [rsvp, setRsvp] = useState<Rsvp>("pending");

  const occasions = useMemo(() => withDates(copy, lang), [copy, lang]);
  const occasion = occasions.find((o) => o.key === occasionKey) ?? occasions[0];
  const nameValue = typedName ?? copy.defaultGuest;
  const hasName = nameValue.trim().length > 0;

  // مشهد «تغيير الموعد»: موعد الزفاف، ثم تأجيله إلى اليوم التالي
  const reschedule = useMemo(() => {
    const wedding = occasions.find((o) => o.key === "wedding") ?? occasions[0];
    const nextDay = new Date(wedding.day);
    nextDay.setDate(nextDay.getDate() + 1);
    const at = (day: Date, time: string) =>
      fillTemplate(copy.dates.withTime, { date: fillTemplate(copy.dates.short, dateParts(day, lang)), time });
    return { from: at(wedding.day, wedding.time), to: at(nextDay, copy.covered.ui.newTime) };
  }, [occasions, copy, lang]);

  return {
    lang,
    copy,
    // المناسبات بتواريخها: تُقرأ من هنا لا من copy.occasions
    occasions,
    occasion,
    reschedule,
    style: OCCASION_STYLES[occasion.key],
    nameValue,
    hasName,
    guestName: hasName ? nameValue.trim() : copy.guestFallback,
    setName: setTypedName,
    rsvp,
    setRsvp,
    setOccasion: (key: string) => {
      setOccasionKey(key);
      setRsvp("pending");
    },
  };
}

export type InvitationDemo = ReturnType<typeof useInvitationDemo>;

// نص رسالة واتساب الجاهزة لهذا الضيف، كما تجهّزها لوحة الدعوات
export const inviteMessage = ({ copy, occasion, hasName, guestName }: InvitationDemo) => {
  const j = copy.journey;
  const body = fillTemplate(j.message, {
    name: guestName,
    title: occasion.shareTitle,
    by: occasion.business ? j.byBusiness : j.byPersonal,
    host: occasion.host,
    date: occasion.date,
    time: occasion.time,
  });
  // مثل الرسالة الجاهزة الفعلية: سطر الترحيب يظهر فقط إذا كان للضيف اسم
  return hasName ? body : body.split("\n").slice(1).join("\n");
};

// رابط الدعوة التجريبي كما يظهر في الرسالة وفي متصفح الضيف
export const inviteLink = () => `${window.location.host}/invite/7f3c…`;
