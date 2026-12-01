// نموذج التذكرة المشترك بين معالج الإنشاء وقسم التذاكر في صفحة التعديل.
import { formatNumber } from "@/lib/format";
import { localId } from "./eventForm";

export interface TicketAttachment {
  id: string;
  name: string;
  url: string;
  type: "image" | "file";
}

export interface TicketDraft {
  // معرّف محلي للتذكرة الجديدة، أو معرّف صفها في قاعدة البيانات
  id: string;
  nameAr: string;
  // تسمية الفئة التي تُطبع على بطاقة الحضور
  tierLabel: string;
  price: string;
  quantity: string;
  isForSale: boolean;
  visibility: "public" | "private";
  description: string;
  attachments: TicketAttachment[];
  badgeColor: string;
  badgeSymbol: string;
  allowCompanions: boolean;
  maxCompanions: string;
}

export const DEFAULT_BADGE_COLOR = "#492C5A";

export const PRESET_BADGE_COLORS = [
  { name: "بنفسجي", value: "#492C5A" },
  { name: "أحمر", value: "#A03C4A" },
  { name: "ذهبي", value: "#CC8E3D" },
  { name: "تركواز", value: "#006962" },
  { name: "أزرق", value: "#1E40AF" },
  { name: "أسود", value: "#1F2937" },
];

export const emptyTicket = (over: Partial<TicketDraft> = {}): TicketDraft => ({
  id: localId(),
  nameAr: "",
  tierLabel: "",
  price: "",
  quantity: "",
  isForSale: true,
  visibility: "public",
  description: "",
  attachments: [],
  badgeColor: DEFAULT_BADGE_COLOR,
  badgeSymbol: "",
  allowCompanions: false,
  maxCompanions: "0",
  ...over,
});

// عدد التذاكر بصياغة عربية صحيحة: تذكرة واحدة، تذكرتان، 5 تذاكر، 25 تذكرة
export const ticketsCountLabel = (count: number) => {
  if (count === 1) return "تذكرة واحدة";
  if (count === 2) return "تذكرتان";
  const tail = count % 100;
  return `${formatNumber(count)} ${tail >= 3 && tail <= 10 ? "تذاكر" : "تذكرة"}`;
};

export const ticketPrice = (t: Pick<TicketDraft, "price">) => (t.price.trim() === "" ? 0 : Number(t.price));

export type TicketErrors = Partial<Record<"nameAr" | "tierLabel" | "quantity" | "price" | "maxCompanions", string>>;

/** أخطاء تمنع حفظ التذكرة. `sold` عدد المباع منها، ولا تنزل الكمية عنه */
export const validateTicket = (t: TicketDraft, sold = 0): TicketErrors => {
  const errors: TicketErrors = {};
  if (!t.nameAr.trim()) errors.nameAr = "اكتب اسم التذكرة";
  if (!t.tierLabel.trim()) errors.tierLabel = "اكتب تسمية الفئة التي تظهر على البطاقة";

  const quantity = Number(t.quantity);
  if (!t.quantity.trim() || !Number.isInteger(quantity) || quantity < 1) errors.quantity = "اكتب عدداً صحيحاً أكبر من صفر";
  else if (quantity < sold) errors.quantity = `لا يمكن أن تقل الكمية عن المباع (${ticketsCountLabel(sold)})`;

  const price = ticketPrice(t);
  if (isNaN(price) || price < 0) errors.price = "اكتب سعراً صحيحاً، أو 0 للتذكرة المجانية";

  if (t.visibility === "private" && t.allowCompanions) {
    const max = Number(t.maxCompanions);
    if (!t.maxCompanions.trim() || !Number.isInteger(max) || max < 1 || max > 20) errors.maxCompanions = "اكتب عدداً من 1 إلى 20";
  }
  return errors;
};

/** أعمدة جدول tickets من نموذج تذكرة سليم */
export const ticketPayload = (t: TicketDraft, currentType?: string | null) => {
  const price = ticketPrice(t);
  const companions = t.visibility === "private" && t.allowCompanions;
  return {
    name_ar: t.nameAr.trim(),
    // فئة VIP تبقى كما هي، وغيرها يتبع السعر
    type: currentType === "vip" ? "vip" : price === 0 ? "free" : "paid",
    price,
    quantity_total: parseInt(t.quantity, 10),
    is_for_sale: t.isForSale,
    visibility: t.visibility,
    description: t.description.trim() || null,
    attachments: t.attachments,
    badge_color: t.badgeColor || null,
    badge_symbol: t.badgeSymbol.trim() || null,
    badge_tier_label: t.tierLabel.trim() || null,
    allow_companions: companions,
    max_companions: companions ? parseInt(t.maxCompanions, 10) || 0 : 0,
  };
};

export interface TicketRow {
  id: string;
  name_ar: string;
  type: string | null;
  price: number | null;
  quantity_total: number | null;
  quantity_sold: number | null;
  is_active: boolean | null;
  is_for_sale: boolean | null;
  visibility: string | null;
  description: string | null;
  attachments: unknown;
  badge_color: string | null;
  badge_symbol: string | null;
  badge_tier_label: string | null;
  allow_companions: boolean | null;
  max_companions: number | null;
}

export const ticketFromRow = (r: TicketRow): TicketDraft => ({
  id: r.id,
  nameAr: r.name_ar ?? "",
  tierLabel: r.badge_tier_label ?? "",
  price: String(r.price ?? 0),
  quantity: String(r.quantity_total ?? ""),
  isForSale: r.is_for_sale !== false,
  visibility: r.visibility === "private" ? "private" : "public",
  description: r.description ?? "",
  attachments: Array.isArray(r.attachments) ? (r.attachments as TicketAttachment[]) : [],
  badgeColor: r.badge_color || DEFAULT_BADGE_COLOR,
  badgeSymbol: r.badge_symbol ?? "",
  allowCompanions: !!r.allow_companions,
  maxCompanions: String(r.max_companions ?? 0),
});

/** الفعالية مجانية حين لا تذكرة مفعّلة فيها بسعر */
export const isFreeEvent = (tickets: Pick<TicketRow, "price" | "is_active">[]) =>
  tickets.filter((t) => t.is_active !== false).every((t) => !t.price);
