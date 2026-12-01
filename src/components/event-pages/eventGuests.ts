// نموذج مدعوي الفعالية المشترك بين صفحة المدعوين ونوافذها:
// الأنواع، حالة كل مدعو، نص الدعوة وروابط الإرسال لكل قناة.
import { Mail, MessageCircle, Smartphone, type LucideIcon } from "lucide-react";
import type { StatusTone } from "@/components/app/StatusBadge";
import type { EventRow } from "@/hooks/useEventPage";
import { formatNumber, formatTime, formatWeekday } from "@/lib/format";
import { normalizePhone, whatsappUrl } from "@/lib/phone";

export interface EventGuest {
  id: string;
  guest_name: string;
  guest_phone: string;
  guest_email: string | null;
  rsvp_status: string;
  confirmed_at: string | null;
  rsvp_token: string;
  invite_sent_at: string | null;
  invite_sent_channels: string[] | null;
  ticket_id: string | null;
  // من سجّله ضيف آخر مرافقاً له
  parent_guest_id?: string | null;
  import_batch_id?: string | null;
  extra_data: Record<string, unknown> | null;
}

export interface TicketOption {
  id: string;
  name_ar: string;
  badge_color: string | null;
  badge_tier_label: string | null;
}

export const ticketLabel = (t: TicketOption) =>
  t.badge_tier_label && t.badge_tier_label !== t.name_ar ? `${t.badge_tier_label}، ${t.name_ar}` : t.name_ar;

/* ======================= حالة المدعو ======================= */

export type GuestState = "confirmed" | "invited" | "not_sent";

// «أُرسلت» تُقرأ من تاريخ الإرسال المحفوظ، فتبقى بعد تحديث الصفحة ومن أي جهاز
export const guestState = (g: Pick<EventGuest, "rsvp_status" | "invite_sent_at">): GuestState =>
  g.rsvp_status === "confirmed" ? "confirmed" : g.invite_sent_at || g.rsvp_status === "invited" ? "invited" : "not_sent";

export const GUEST_STATES: Record<GuestState, { label: string; tone: StatusTone }> = {
  not_sent: { label: "لم تُرسل الدعوة", tone: "neutral" },
  invited: { label: "تم الإرسال", tone: "primary" },
  confirmed: { label: "تم التأكيد", tone: "success" },
};

// العدد مع معدوده بعد مصدر أو فعل: مدعو واحد، مدعوَين، 3 مدعوين، 11 مدعواً، 100 مدعو
export const inviteeCount = (n: number) => {
  const tail = n % 100;
  if (n === 1) return "مدعو واحد";
  if (n === 2) return "مدعوَين";
  if (tail >= 3 && tail <= 10) return `${formatNumber(n)} مدعوين`;
  if (tail >= 11) return `${formatNumber(n)} مدعواً`;
  return `${formatNumber(n)} مدعو`;
};

/* ======================= قنوات الإرسال ======================= */

export type ChannelKey = "whatsapp" | "sms" | "email";

export const CHANNELS: Record<ChannelKey, { label: string; short: string; open: string; icon: LucideIcon }> = {
  whatsapp: { label: "واتساب", short: "واتساب", open: "افتح واتساب وأرسل", icon: MessageCircle },
  sms: { label: "رسالة نصية", short: "رسالة", open: "افتح الرسائل وأرسل", icon: Smartphone },
  email: { label: "بريد إلكتروني", short: "بريد", open: "افتح البريد وأرسل", icon: Mail },
};

const isChannel = (key: string): key is ChannelKey => key in CHANNELS;

/** قنوات الفعالية بترتيبها، وواتساب إن لم تُحدد قناة */
export const eventChannels = (event: Pick<EventRow, "invite_channels">): ChannelKey[] => {
  const list = (event.invite_channels ?? []).filter(isChannel);
  return list.length ? list : ["whatsapp"];
};

export interface ChannelLink {
  channel: ChannelKey;
  href: string;
}

/** الروابط الجاهزة لمراسلة مدعو: قناة لا يملك المدعو وسيلتها (بريد مثلاً) لا تظهر */
export const channelLinks = (
  channels: ChannelKey[],
  guest: Pick<EventGuest, "guest_phone" | "guest_email">,
  message: string,
  subject: string,
): ChannelLink[] => {
  const phone = normalizePhone(guest.guest_phone);
  const email = guest.guest_email?.trim();
  const links: ChannelLink[] = [];
  for (const channel of channels) {
    if (channel === "whatsapp") {
      const href = whatsappUrl(guest.guest_phone, message);
      if (href) links.push({ channel, href });
    } else if (channel === "sms" && phone) {
      // صيغة ?&body يقرؤها أندرويد و iOS معاً
      links.push({ channel, href: `sms:${phone}?&body=${encodeURIComponent(message)}` });
    } else if (channel === "email" && email) {
      links.push({ channel, href: `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}` });
    }
  }
  return links;
};

/** روابط واتساب تفتح تبويباً جديداً، وروابط الرسائل والبريد يفتحها تطبيق الجهاز مباشرة */
export const linkTarget = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

/* ======================= نص الدعوة ======================= */

export type SendKind = "invite" | "remind";

export const TEMPLATE_VARS = ["name", "title", "date", "time", "venue", "link"] as const;

export type InviteEvent = Pick<EventRow, "title_ar" | "start_date" | "venue_name" | "is_online" | "invite_message_template">;

export const rsvpUrl = (token: string) => `${window.location.origin}/rsvp/${token}`;

export const inviteSubject = (event: Pick<EventRow, "title_ar">) => `دعوة لحضور «${event.title_ar}»`;

/** النص المعتمد إن لم يكتب المنظم نصه في إعدادات الدعوات */
export const defaultTemplate = (kind: SendKind, event: Pick<EventRow, "venue_name" | "is_online">) =>
  [
    "مرحباً {name}،",
    kind === "remind" ? "نذكّركم بدعوتنا لحضور «{title}»." : "يسعدنا دعوتكم لحضور «{title}».",
    "الموعد: {date}، {time}",
    ...(event.is_online || event.venue_name ? ["المكان: {venue}"] : []),
    "",
    "نرجو تأكيد حضوركم من الرابط:",
    "{link}",
  ].join("\n");

/** نص المنظم إن وُجد، وإلا النص المعتمد للدعوة أو التذكير */
export const templateFor = (kind: SendKind, event: InviteEvent) =>
  event.invite_message_template?.trim() || defaultTemplate(kind, event);

/** يملأ المتغيرات، ويلحق رابط التأكيد إن خلا النص منه حتى لا تصل دعوة بلا رابط */
export const fillTemplate = (template: string, event: InviteEvent, guest: Pick<EventGuest, "guest_name" | "rsvp_token">) => {
  const values: Record<(typeof TEMPLATE_VARS)[number], string> = {
    name: guest.guest_name,
    title: event.title_ar,
    date: formatWeekday(event.start_date),
    time: formatTime(event.start_date),
    venue: event.is_online ? "أونلاين" : event.venue_name || "",
    link: rsvpUrl(guest.rsvp_token),
  };
  let text = template;
  for (const key of TEMPLATE_VARS) text = text.split(`{${key}}`).join(values[key]);
  if (!template.includes("{link}")) text = `${text.trim()}\n\n${values.link}`;
  return text.replace(/\n{3,}/g, "\n\n").trim();
};

/** رمز دعوة جديد. يُولَّد هنا حتى يُعرف رابط المدعو فور إضافته */
export const newRsvpToken = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // المتصفح خارج HTTPS لا يوفر randomUUID، فنبني المعرّف من المولّد الآمن نفسه
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
