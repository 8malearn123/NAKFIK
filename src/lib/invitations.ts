// نموذج الدعوات الخاصة المشترك بين القائمة، صفحة المناسبة، المعالج وتسجيل الحضور:
// الأنواع والثوابت والصياغات العربية ومنطق «الخطوة التالية».
import {
  Bell, Briefcase, Cake, CheckCircle2, Crown, Flower2, GraduationCap, Heart, Landmark, Mic2, ScanLine, Scissors, Send, Sparkles, UserPlus,
  type LucideIcon,
} from "lucide-react";
import type { StatusTone } from "@/components/app/StatusBadge";
import type { NameOverlay } from "@/components/design/CustomTemplateDesigner";
import { formatDate, formatDateShort, formatNumber, formatTime, guestsObject } from "@/lib/format";

export interface Inv {
  id: string;
  organization_id: string;
  title: string;
  host_name: string | null;
  event_date: string;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  dress_code: string | null;
  contact_phone: string | null;
  contact_whatsapp: string | null;
  contact_email: string | null;
  gift_notes: string | null;
  gift_iban: string | null;
  gift_bank_name: string | null;
  gift_account_holder: string | null;
  allow_companions: boolean;
  max_companions: number;
  scope: string;
  max_attendees: number | null;
  theme_color: string;
  accent_color: string;
  font_family: string;
  cover_image_url: string | null;
  background_image_url: string | null;
  custom_message: string | null;
  status: string;
  category: string;
  formality: string;
  layout_style: string;
  ornament_style: string;
  body_font: string;
  text_color: string;
  template_key: string | null;
  custom_template_url: string | null;
  use_custom_template: boolean;
  name_overlay: NameOverlay;
  design_extras?: Record<string, unknown> | null;
  // مرفقات الدعوة + خيارات الهدايا وطرق الدفع + تذكير المدعو قبل الموعد
  attachments?: { name: string; url: string; size?: number }[] | null;
  gift_options?: { types?: string[]; payment_methods?: string[] } | null;
  reminder_hours_before?: number | null;
  cancel_reason?: string | null;
  rescheduled_from?: string | null;
  reschedule_note?: string | null;
  created_at?: string;
}

export interface Guest {
  id: string;
  invitation_id: string;
  guest_name: string;
  guest_phone: string | null;
  guest_email: string | null;
  token: string;
  rsvp_status: string;
  companions_count: number;
  confirmed_at: string | null;
  checked_in_at: string | null;
  checked_out_at?: string | null;
  guest_tier?: string | null;
  opened_at?: string | null;
  invite_sent_at?: string | null;
  created_at?: string;
}

/* ======================= التصنيفات ======================= */

// تصنيفات المدعوين — يحددها صاحب المناسبة فقط ولا يراها المدعو
export const GUEST_TIERS: Record<string, { label: string }> = {
  vvip: { label: "VVIP" },
  vip: { label: "VIP" },
  regular: { label: "عادي" },
};
export const TIER_KEYS = ["vvip", "vip", "regular"] as const;
export const TIER_TONES: Record<string, StatusTone> = { vvip: "warning", vip: "primary", regular: "neutral" };
export const tierOf = (g: Pick<Guest, "guest_tier">) => (g.guest_tier && GUEST_TIERS[g.guest_tier] ? g.guest_tier : "regular");

/* ======================= أنواع المناسبات ======================= */

// لون غلاف البطاقة حسب نوع المناسبة: [الخلفية، الأيقونة]
export const COVER_TONES: Record<string, [string, string]> = {
  wedding: ["#F4E9F0", "#7A3B5D"], engagement: ["#F0ECF5", "#5B3A70"], graduation: ["#FBF0E0", "#8F5A14"],
  birthday: ["#FBECEA", "#A03C4A"], forum: ["#E9EEF6", "#34527E"], conference: ["#E9EEF6", "#34527E"],
  opening: ["#FBECEA", "#A03C4A"], vip: ["#FBF0E0", "#8F5A14"], corporate: ["#E6F1F0", "#0B6159"], other: ["#F0ECF5", "#5B3A70"],
};

export interface CategoryPreset {
  label: string;
  Icon: LucideIcon;
  formality: "personal" | "formal" | "business";
  theme: string;
  accent: string;
  font: string;
  message: string;
  dress?: string;
  // مثال يظهر في حقل اسم المناسبة
  example: string;
}

// اختيار النوع يضبط الألوان والخط ونص الدعوة المقترح
export const CATEGORY_PRESETS: Record<string, CategoryPreset> = {
  wedding: { label: "حفل زفاف", Icon: Heart, formality: "personal", theme: "#7B2C50", accent: "#D4A574", font: "Amiri", message: "بكل الفرح والسرور نتشرف بدعوتكم لحضور حفل زفافنا، وحضوركم تاج فرحتنا.", dress: "رسمي", example: "حفل زفاف خالد وسارة" },
  engagement: { label: "ملكة / خطوبة", Icon: Flower2, formality: "personal", theme: "#9B5C8F", accent: "#E8C5D0", font: "Amiri", message: "نشارككم فرحتنا بمناسبة عقد قراننا، يسعدنا حضوركم.", dress: "رسمي", example: "ملكة عبدالله وريم" },
  graduation: { label: "حفل تخرج", Icon: GraduationCap, formality: "personal", theme: "#1E3A5F", accent: "#C9A84C", font: "Cairo", message: "بعد رحلة من الجد والاجتهاد، يسرنا دعوتكم لمشاركتنا فرحة التخرج.", example: "حفل تخرج نورة" },
  birthday: { label: "عيد ميلاد", Icon: Cake, formality: "personal", theme: "#E94560", accent: "#FFD93D", font: "Tajawal", message: "دعوة مميزة لمشاركتنا الاحتفال بعيد ميلاد خاص.", example: "عيد ميلاد سلمان" },
  forum: { label: "ملتقى رسمي", Icon: Landmark, formality: "formal", theme: "#0F1B3D", accent: "#C9A84C", font: "Cairo", message: "تتشرف الجهة المنظمة بدعوة سعادتكم لحضور الملتقى الرسمي.", example: "ملتقى القيادات السنوي" },
  conference: { label: "مؤتمر", Icon: Mic2, formality: "formal", theme: "#064E3B", accent: "#C9A84C", font: "Cairo", message: "يسرنا دعوتكم للمشاركة في فعاليات المؤتمر.", example: "مؤتمر الابتكار" },
  opening: { label: "افتتاح", Icon: Scissors, formality: "business", theme: "#A03C4A", accent: "#CC8E3D", font: "Cairo", message: "يسعدنا دعوتكم لحضور حفل الافتتاح الرسمي.", dress: "كاجوال أنيق", example: "افتتاح فرع الرياض" },
  vip: { label: "دعوة VIP", Icon: Crown, formality: "business", theme: "#0D0D0D", accent: "#C9A84C", font: "Cairo", message: "دعوة خاصة لشخصكم الكريم لحضور اللقاء الحصري.", example: "أمسية كبار الضيوف" },
  corporate: { label: "فعالية شركات", Icon: Briefcase, formality: "business", theme: "#1E40AF", accent: "#94A3B8", font: "Cairo", message: "تتشرف الشركة بدعوتكم لحضور الفعالية.", example: "عشاء الشركاء السنوي" },
  other: { label: "أخرى", Icon: Sparkles, formality: "personal", theme: "#492C5A", accent: "#CC8E3D", font: "Cairo", message: "يسعدنا حضوركم ومشاركتنا هذه المناسبة.", example: "اسم مناسبتك" },
};

export const categoryOf = (inv: Pick<Inv, "category">) => CATEGORY_PRESETS[inv.category] ?? CATEGORY_PRESETS.other;

// خيارات الهدايا المتاحة في الدعوة — قيم ثابتة، و«أخرى» يحددها المدعو بنفسه
export const GIFT_TYPES: { key: string; label: string; amount: number | null }[] = [
  { key: "flowers", label: "ورد", amount: 100 },
  { key: "box", label: "بوكس", amount: 300 },
  { key: "cheque", label: "شيك", amount: 500 },
  { key: "other", label: "أخرى", amount: null },
];
export const GIFT_PAY_METHODS: { key: string; label: string }[] = [
  { key: "bank", label: "تحويل بنكي" },
  { key: "tabby", label: "Tabby" },
  { key: "tamara", label: "Tamara" },
];

/* ======================= الصياغات ======================= */

// الأعداد بصياغة عربية صحيحة: واحد، مثنى، جمع حتى 10، ثم تمييز مفرد
export const guestCount = (n: number) => {
  if (n === 0) return "لا مدعوين";
  if (n === 1) return "مدعو واحد";
  if (n === 2) return "مدعوان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "مدعوين" : tail >= 11 ? "مدعواً" : "مدعو"}`;
};
// بعد مضاف أو حرف جر: إضافة مدعوَين، محادثات 12 مدعواً
export const guestsOf = (n: number) => (n === 2 ? "مدعوَين" : guestCount(n));
export const companionsLabel = (n: number) => {
  if (!(n > 0)) return "";
  if (n === 1) return "مرافق واحد";
  if (n === 2) return "مرافقان";
  return `${formatNumber(n)} ${n <= 10 ? "مرافقين" : "مرافقاً"}`;
};
export const gateCount = (n: number) => {
  if (n === 1) return "بوابة واحدة";
  if (n === 2) return "بوابتان";
  return `${formatNumber(n)} ${n <= 10 ? "بوابات" : "بوابة"}`;
};
export const reminderLabel = (h: number) =>
  h === 1 ? "قبل الموعد بساعة" : h === 2 ? "قبل الموعد بساعتين" : `قبل الموعد بـ ${h} ${h <= 10 ? "ساعات" : "ساعة"}`;

// تاريخ ووقت مختصران للجداول
export const formatStamp = (value: string) => `${formatDateShort(value)}، ${formatTime(value)}`;

/* ======================= حالة المناسبة ======================= */

export interface InvStats {
  total: number;
  confirmed: number;
  declined: number;
  // أُرسلت لهم الدعوة أو ردّوا عليها
  sent: number;
  // حضروا فعلاً
  attended: number;
  // مرافقو المؤكدين
  companions: number;
}

export const EMPTY_STATS: InvStats = { total: 0, confirmed: 0, declined: 0, sent: 0, attended: 0, companions: 0 };

// المدعو «وصلته الدعوة» إذا أُرسلت له أو فتحها أو ردّ عليها
export const isReached = (g: Pick<Guest, "invite_sent_at" | "opened_at" | "rsvp_status">) =>
  !!g.invite_sent_at || !!g.opened_at || g.rsvp_status !== "pending";
export const isWaiting = (g: Pick<Guest, "rsvp_status">) => g.rsvp_status !== "confirmed" && g.rsvp_status !== "declined";

export const statsOfGuests = (guests: Pick<Guest, "rsvp_status" | "invite_sent_at" | "opened_at" | "checked_in_at" | "companions_count">[]): InvStats => {
  const s = { ...EMPTY_STATS };
  for (const g of guests) {
    s.total += 1;
    if (g.rsvp_status === "confirmed") {
      s.confirmed += 1;
      s.companions += g.companions_count || 0;
    }
    if (g.rsvp_status === "declined") s.declined += 1;
    if (isReached(g)) s.sent += 1;
    if (g.checked_in_at) s.attended += 1;
  }
  return s;
};

const DAY = 86400000;
export const isCancelled = (inv: Pick<Inv, "status">) => inv.status === "cancelled";
// المناسبة تبقى «جارية» ست ساعات بعد بدايتها حتى لا تختفي أدوات يومها والحفل قائم
export const isEnded = (inv: Pick<Inv, "event_date" | "status">) =>
  isCancelled(inv) || new Date(inv.event_date).getTime() + 6 * 3600000 < Date.now();
export const isEventDay = (inv: Pick<Inv, "event_date" | "status">) => {
  if (isEnded(inv)) return false;
  return new Date(inv.event_date).getTime() - Date.now() < DAY;
};

export const invStatus = (inv: Pick<Inv, "event_date" | "status">, s: InvStats): { label: string; tone: StatusTone } => {
  if (isCancelled(inv)) return { label: "ملغاة", tone: "danger" };
  if (isEnded(inv)) return { label: "منتهية", tone: "neutral" };
  if (inv.status === "draft") return { label: "موقوفة", tone: "neutral" };
  if (isEventDay(inv)) return { label: "اليوم", tone: "warning" };
  if (s.total > 0 && s.sent === 0) return { label: "لم تُرسل", tone: "primary" };
  if (new Date(inv.event_date).getTime() - Date.now() < 7 * DAY) return { label: "قريبة", tone: "warning" };
  return { label: "نشطة", tone: "success" };
};

// حالة تتبع المدعو بصياغة محايدة: الرد أولاً، ثم الحضور، ثم الفتح، ثم الإرسال
export const guestTracking = (g: Guest): { label: string; short: string; tone: StatusTone; at: string | null } => {
  if (g.checked_in_at) return { label: "حضر", short: "حضر", tone: "success", at: g.checked_in_at };
  if (g.rsvp_status === "confirmed") return { label: "أكّد الحضور", short: "مؤكد", tone: "success", at: g.confirmed_at };
  if (g.rsvp_status === "declined") return { label: "اعتذر", short: "معتذر", tone: "danger", at: g.confirmed_at };
  if (g.opened_at) return { label: "فتح الدعوة ولم يرد", short: "بانتظار الرد", tone: "primary", at: g.opened_at };
  if (g.invite_sent_at || g.rsvp_status === "invited") return { label: "أُرسلت، بانتظار الرد", short: "بانتظار الرد", tone: "warning", at: g.invite_sent_at ?? null };
  return { label: "لم تُرسل بعد", short: "لم تُرسل", tone: "neutral", at: null };
};

/* ======================= رحلة صاحب المناسبة ======================= */

export type JourneyKey = "setup" | "guests" | "send" | "replies" | "day";
export type NextAction = "add-guests" | "send" | "remind" | "check-in" | "attendance" | "guests" | "none";

export interface JourneyStep {
  key: JourneyKey;
  label: string;
  // سطر الحالة تحت العنوان
  note: string;
  state: "done" | "current" | "todo";
}

export interface Journey {
  steps: JourneyStep[];
  // الإجراء الواحد المطلوب الآن
  next: { action: NextAction; label: string; hint: string; icon: LucideIcon };
}

export const journeyOf = (inv: Pick<Inv, "event_date" | "status">, s: InvStats): Journey => {
  const unsent = s.total - s.sent;
  const waiting = s.total - s.confirmed - s.declined;
  const ended = isEnded(inv);
  const today = isEventDay(inv);

  let current: JourneyKey;
  let next: Journey["next"];
  if (isCancelled(inv)) {
    current = "day";
    next = { action: "none", label: "أُلغيت المناسبة", hint: "يرى المدعوون الاعتذار عند فتح دعواتهم.", icon: CheckCircle2 };
  } else if (ended) {
    current = "day";
    next = { action: "attendance", label: "اعرض ملخص الحضور", hint: "انتهت المناسبة. راجع من حضر ونزّل القائمة.", icon: CheckCircle2 };
  } else if (s.total === 0) {
    current = "guests";
    next = { action: "add-guests", label: "أضف المدعوين", hint: "اكتب الأسماء والأرقام، أو الصق قائمتك، أو ارفع ملف إكسل.", icon: UserPlus };
  } else if (today) {
    current = "day";
    next = { action: "check-in", label: "افتح تسجيل الحضور", hint: "امسح رمز المدعو عند الباب أو ابحث عن اسمه.", icon: ScanLine };
  } else if (unsent > 0) {
    current = "send";
    next = { action: "send", label: `أرسل الدعوات (${formatNumber(unsent)})`, hint: "نفتح لك محادثة واتساب لكل مدعو والرسالة جاهزة.", icon: Send };
  } else if (waiting > 0) {
    current = "replies";
    next = { action: "remind", label: `ذكّر ${guestsObject(waiting)}`, hint: "لم يردّوا بعد. أرسل لهم تذكيراً لطيفاً عبر واتساب.", icon: Bell };
  } else {
    current = "day";
    next = { action: "check-in", label: "جهّز تسجيل الحضور", hint: "ردّ الجميع. يوم المناسبة امسح رموز المدعوين عند الباب.", icon: ScanLine };
  }

  const order: JourneyKey[] = ["setup", "guests", "send", "replies", "day"];
  const notes: Record<JourneyKey, string> = {
    setup: "جاهزة",
    guests: s.total ? guestCount(s.total) : "لم يُضافوا بعد",
    send: !s.total ? "بعد إضافة المدعوين" : unsent === 0 ? "أُرسلت للجميع" : s.sent === 0 ? "لم تُرسل بعد" : `${formatNumber(s.sent)} من ${formatNumber(s.total)}`,
    replies: !s.total || s.sent === 0 ? "بعد الإرسال" : waiting === 0 ? "ردّ الجميع" : `${formatNumber(s.confirmed + s.declined)} من ${formatNumber(s.total)}`,
    day: ended ? (s.attended ? `حضر ${formatNumber(s.attended)}` : "انتهت") : today ? "اليوم" : formatDateShort(inv.event_date),
  };
  const labels: Record<JourneyKey, string> = { setup: "تجهيز الدعوة", guests: "المدعوون", send: "الإرسال", replies: "الردود", day: "يوم المناسبة" };
  // مناسبة انتهت: لم يبقَ ما يُنجز، فكل مراحلها مكتملة
  const over = ended && !isCancelled(inv);
  const doneByData: Record<JourneyKey, boolean> = {
    setup: true,
    guests: s.total > 0 || over,
    send: (s.total > 0 && unsent === 0) || over,
    replies: (s.total > 0 && s.sent > 0 && waiting === 0) || over,
    day: over,
  };
  const steps = order.map<JourneyStep>((key) => ({
    key,
    label: labels[key],
    note: notes[key],
    state: doneByData[key] ? "done" : key === current ? "current" : "todo",
  }));
  return { steps, next };
};

/** أين يأخذ زر «الخطوة التالية» من خارج صفحة المناسبة: الصفحة وقد فُتح فيها الإجراء المطلوب */
export const nextActionPath = (invId: string, action: NextAction) => {
  const base = `/dashboard/invitations/${invId}`;
  if (action === "check-in") return `/dashboard/check-in?inv=${invId}`;
  if (action === "attendance") return `${base}?tab=attendance`;
  if (action === "add-guests") return `${base}?tab=guests&do=add`;
  if (action === "send") return `${base}?do=send`;
  if (action === "remind") return `${base}?do=remind`;
  if (action === "guests") return `${base}?tab=guests`;
  return base;
};

/* ======================= الروابط والرسائل ======================= */

export const inviteUrl = (token: string) => `${window.location.origin}/invite/${token}`;

const shareDate = (d: string) => `${formatDate(d)}، ${formatTime(d)}`;
// يُستبدل باسم كل مدعو عند الإرسال
export const NAME_TOKEN = "{الاسم}";

export type MessageKind = "invite" | "remind" | "thanks" | "notice";

type MessageInv = Pick<Inv, "title" | "host_name" | "formality" | "event_date" | "status" | "cancel_reason" | "rescheduled_from">;

/** نص الرسالة الافتراضي لكل غرض، وفيه {الاسم} مكان اسم المدعو */
export const defaultMessage = (kind: MessageKind, inv: MessageInv): string => {
  const hello = `مرحباً ${NAME_TOKEN}،\n`;
  const dateChanged = `${hello}تغيّر موعد «${inv.title}» إلى ${shareDate(inv.event_date)}.\nنرجو تأكيد حضوركم من رابط الدعوة.`;
  if (kind === "thanks") return `${hello}شكراً لحضوركم «${inv.title}». سعدنا بكم وأسعدتمونا بمشاركتكم.`;
  // إبلاغ بتغيير: إلغاء المناسبة أو موعدها الجديد
  if (kind === "notice" || inv.status === "cancelled") {
    if (inv.status === "cancelled")
      return `${hello}نعتذر عن إلغاء «${inv.title}»${inv.cancel_reason ? `، السبب: ${inv.cancel_reason}` : ""}.\nنشكر تفهمكم ونتطلع للقائكم في مناسبة قادمة.`;
    return dateChanged;
  }
  // بعد تغيير الموعد تُفتح الردود من جديد، فالتذكير يحمل الموعد الجديد
  if (kind === "remind")
    return inv.rescheduled_from
      ? dateChanged
      : `${hello}نذكّركم بدعوتنا لحضور «${inv.title}» بتاريخ ${shareDate(inv.event_date)}.\nيسعدنا تأكيد حضوركم من رابط الدعوة.`;
  return `${hello}يسعدنا دعوتكم لحضور «${inv.title}»${inv.host_name ? `، ${inv.formality === "business" ? "من" : "بضيافة"} ${inv.host_name}` : ""} بتاريخ ${shareDate(inv.event_date)}.\nنتشرف بحضوركم.`;
};

/** رسالة تناسب حالة المدعو عند مراسلته منفرداً */
export const messageForGuest = (inv: MessageInv, g: Pick<Guest, "rsvp_status" | "invite_sent_at" | "checked_in_at">): string => {
  const hello = `مرحباً ${NAME_TOKEN}،\n`;
  if (inv.status === "cancelled") return defaultMessage("notice", inv);
  if (g.checked_in_at) return defaultMessage("thanks", inv);
  if (g.rsvp_status === "confirmed") return `${hello}تم تأكيد حضوركم «${inv.title}» بتاريخ ${shareDate(inv.event_date)}.\nأبرزوا رمز الدخول من رابط الدعوة عند الباب.`;
  if (g.rsvp_status === "declined") return `${hello}نشكر لكم إبلاغنا باعتذاركم عن «${inv.title}»، ونتمنى رؤيتكم في مناسبة قادمة.`;
  return defaultMessage(g.invite_sent_at ? "remind" : "invite", inv);
};

/** يضع اسم المدعو ويلحق رابط دعوته */
export const fillMessage = (template: string, g: Pick<Guest, "guest_name" | "token">) =>
  `${template.split(NAME_TOKEN).join(g.guest_name).trim()}\n\nرابط الدعوة: ${inviteUrl(g.token)}`;

const msgKey = (invId: string, kind: MessageKind) => `nakfeek-invite-message:${invId}:${kind}`;
/** نص عدّله صاحب المناسبة يُحفظ في متصفحه لكل مناسبة */
export const loadMessage = (invId: string, kind: MessageKind): string | null => {
  try {
    return localStorage.getItem(msgKey(invId, kind));
  } catch {
    return null;
  }
};
export const saveMessage = (invId: string, kind: MessageKind, text: string | null) => {
  try {
    if (text && text.trim()) localStorage.setItem(msgKey(invId, kind), text);
    else localStorage.removeItem(msgKey(invId, kind));
  } catch {
    // التخزين محجوب: يبقى النص للجلسة الحالية فقط
  }
};
