import { describe, expect, it } from "vitest";
import {
  coverFileError, isPastStart, localToIso, MAX_COVER_BYTES, normalizeUrl, toLocalInput, validateEventDetails,
  type EventDetailsInput,
} from "./eventForm";
import { emptySession, eventDay, isSessionBlank, sessionFromRow, sessionPayload, sortSessions, validateSession } from "./sessionForm";
import { emptyTicket, isFreeEvent, ticketFromRow, ticketPayload, ticketsCountLabel, validateTicket, type TicketRow } from "./ticketForm";

const details: EventDetailsInput = {
  titleAr: "مؤتمر التقنية",
  startDate: "2026-12-10T18:00",
  endDate: "2026-12-10T22:00",
  registrationDeadline: "",
  isOnline: false,
  venueName: "فندق الفيصلية",
  venueMapUrl: "",
  onlineLink: "",
  descriptionAr: "وصف كافٍ وطويل بما يكفي ليتجاوز حد الثلاثين حرفاً المطلوب",
  maxAttendees: "100",
};

const strict = { reviewRules: true, requireDescription: true };
const lenient = { reviewRules: false, requireDescription: false };

describe("صورة الغلاف", () => {
  it("ترفض ما ليس صورة وما تجاوز 5MB", () => {
    expect(coverFileError({ type: "application/pdf", size: 1000 })).toContain("صورة");
    expect(coverFileError({ type: "image/png", size: MAX_COVER_BYTES + 1 })).toContain("5MB");
    expect(coverFileError({ type: "image/jpeg", size: MAX_COVER_BYTES })).toBeNull();
  });
});

describe("التواريخ والروابط", () => {
  it("قيمة الحقل المحلي تعود كما هي بعد تحويلها", () => {
    expect(toLocalInput(localToIso("2026-12-10T18:30"))).toBe("2026-12-10T18:30");
    expect(toLocalInput(null)).toBe("");
    expect(localToIso("")).toBeNull();
  });

  it("تقبل الرابط بلا بروتوكول وترفض ما ليس رابطاً", () => {
    expect(normalizeUrl("maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(normalizeUrl(" https://zoom.us/j/1 ")).toBe("https://zoom.us/j/1");
    expect(normalizeUrl("قاعة الرياض")).toBeNull();
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });

  it("تنبّه لموعد بداية مضى", () => {
    const now = new Date("2026-12-01T12:00");
    expect(isPastStart("2026-11-30T12:00", now)).toBe(true);
    expect(isPastStart("2026-12-02T12:00", now)).toBe(false);
    expect(isPastStart("", now)).toBe(false);
  });
});

describe("validateEventDetails", () => {
  it("بيانات مكتملة بلا أخطاء", () => {
    expect(validateEventDetails(details, strict)).toEqual({});
  });

  it("العنوان وتاريخ البداية إلزاميان دائماً", () => {
    const errors = validateEventDetails({ ...details, titleAr: "  ", startDate: "" }, lenient);
    expect(Object.keys(errors).sort()).toEqual(["startDate", "titleAr"]);
  });

  it("النهاية يجب أن تكون بعد البداية", () => {
    expect(validateEventDetails({ ...details, endDate: "2026-12-10T17:00" }, lenient).endDate).toBeTruthy();
    expect(validateEventDetails({ ...details, endDate: "2026-12-10T18:00" }, lenient).endDate).toBeTruthy();
    expect(validateEventDetails({ ...details, endDate: "" }, lenient).endDate).toBeUndefined();
  });

  it("آخر موعد للتسجيل لا يتجاوز نهاية الفعالية، أو بدايتها إن لم تُحدد نهاية", () => {
    expect(validateEventDetails({ ...details, registrationDeadline: "2026-12-10T21:00" }, lenient).registrationDeadline).toBeUndefined();
    expect(validateEventDetails({ ...details, registrationDeadline: "2026-12-11T10:00" }, lenient).registrationDeadline).toContain("نهاية");
    expect(validateEventDetails({ ...details, endDate: "", registrationDeadline: "2026-12-10T19:00" }, lenient).registrationDeadline).toContain("بداية");
  });

  it("قواعد المراجعة تفرض المكان وطول الوصف للفعالية العامة فقط", () => {
    const incomplete = { ...details, venueName: "", descriptionAr: "وصف قصير" };
    expect(Object.keys(validateEventDetails(incomplete, strict)).sort()).toEqual(["descriptionAr", "venueName"]);
    expect(validateEventDetails(incomplete, lenient)).toEqual({});
    expect(validateEventDetails({ ...incomplete, descriptionAr: "" }, { reviewRules: false, requireDescription: true }).descriptionAr).toBeTruthy();
  });

  it("الأونلاين لا تحتاج مكاناً، ورابطها إن كُتب يجب أن يكون صحيحاً", () => {
    const online = { ...details, isOnline: true, venueName: "" };
    expect(validateEventDetails(online, strict)).toEqual({});
    expect(validateEventDetails({ ...online, onlineLink: "ليس رابطاً" }, strict).onlineLink).toBeTruthy();
    expect(validateEventDetails({ ...details, venueMapUrl: "خريطة" }, strict).venueMapUrl).toBeTruthy();
  });

  it("الحد الأقصى للحضور عدد صحيح موجب أو فارغ", () => {
    expect(validateEventDetails({ ...details, maxAttendees: "" }, strict).maxAttendees).toBeUndefined();
    expect(validateEventDetails({ ...details, maxAttendees: "0" }, strict).maxAttendees).toBeTruthy();
    expect(validateEventDetails({ ...details, maxAttendees: "12.5" }, strict).maxAttendees).toBeTruthy();
  });
});

describe("التذاكر", () => {
  const ticket = emptyTicket({ nameAr: "تذكرة عامة", tierLabel: "ضيف", price: "0", quantity: "100" });

  it("تذكرة مكتملة بلا أخطاء، والسعر الفارغ مجاني", () => {
    expect(validateTicket(ticket)).toEqual({});
    expect(validateTicket({ ...ticket, price: "" })).toEqual({});
    expect(ticketPayload({ ...ticket, price: "" }).type).toBe("free");
  });

  it("الاسم والفئة والكمية إلزامية", () => {
    expect(Object.keys(validateTicket(emptyTicket())).sort()).toEqual(["nameAr", "quantity", "tierLabel"]);
    expect(validateTicket({ ...ticket, quantity: "0" }).quantity).toBeTruthy();
    expect(validateTicket({ ...ticket, price: "-5" }).price).toBeTruthy();
  });

  it("الكمية لا تنزل عن المباع", () => {
    expect(validateTicket({ ...ticket, quantity: "24" }, 25).quantity).toContain("25 تذكرة");
    expect(validateTicket({ ...ticket, quantity: "25" }, 25).quantity).toBeUndefined();
    expect(validateTicket({ ...ticket, quantity: "400" }, 25).quantity).toBeUndefined();
  });

  it("المرافقون للتذكرة الخاصة فقط وبعدد من 1 إلى 20", () => {
    const priv = { ...ticket, visibility: "private" as const, allowCompanions: true };
    expect(validateTicket({ ...priv, maxCompanions: "0" }).maxCompanions).toBeTruthy();
    expect(validateTicket({ ...priv, maxCompanions: "3" }).maxCompanions).toBeUndefined();
    expect(ticketPayload({ ...priv, maxCompanions: "3" }).max_companions).toBe(3);
    expect(ticketPayload({ ...priv, visibility: "public", maxCompanions: "3" })).toMatchObject({ allow_companions: false, max_companions: 0 });
  });

  it("نوع التذكرة يتبع السعر، وفئة VIP تبقى", () => {
    expect(ticketPayload({ ...ticket, price: "150" }).type).toBe("paid");
    expect(ticketPayload({ ...ticket, price: "150" }, "vip").type).toBe("vip");
    expect(ticketPayload(ticket, "paid").type).toBe("free");
  });

  it("صف قاعدة البيانات يعود إلى النموذج ثم إلى الأعمدة نفسها", () => {
    const row: TicketRow = {
      id: "t1", name_ar: "تذكرة VIP", type: "vip", price: 350, quantity_total: 100, quantity_sold: 4, is_active: true,
      is_for_sale: true, visibility: "public", description: null, attachments: [], badge_color: null, badge_symbol: null,
      badge_tier_label: "VIP", allow_companions: false, max_companions: 0,
    };
    const draft = ticketFromRow(row);
    expect(draft).toMatchObject({ id: "t1", nameAr: "تذكرة VIP", price: "350", quantity: "100", tierLabel: "VIP" });
    expect(ticketPayload(draft, row.type)).toMatchObject({ name_ar: "تذكرة VIP", type: "vip", price: 350, quantity_total: 100 });
  });

  it("الفعالية مجانية حين لا تذكرة مفعّلة بسعر", () => {
    expect(isFreeEvent([{ price: 0, is_active: true }, { price: 200, is_active: false }])).toBe(true);
    expect(isFreeEvent([{ price: 0, is_active: true }, { price: 200, is_active: true }])).toBe(false);
  });

  it("صياغة عدد التذاكر", () => {
    expect([1, 2, 5, 25, 103].map(ticketsCountLabel)).toEqual(["تذكرة واحدة", "تذكرتان", "5 تذاكر", "25 تذكرة", "103 تذاكر"]);
  });
});

describe("الجلسات", () => {
  it("البطاقة الفارغة تُتجاهل، وما كُتب فيه شيء يحتاج عنواناً", () => {
    const blank = emptySession();
    expect(isSessionBlank(blank)).toBe(true);
    expect(isSessionBlank({ ...blank, speakerName: "د. نورة" })).toBe(false);
    expect(validateSession({ ...blank, speakerName: "د. نورة" }).titleAr).toBeTruthy();
  });

  it("وقت النهاية بعد البداية", () => {
    const session = { ...emptySession(), titleAr: "الافتتاح", startTime: "10:00" };
    expect(validateSession({ ...session, endTime: "09:30" }).endTime).toBeTruthy();
    expect(validateSession({ ...session, endTime: "11:00" })).toEqual({});
    expect(validateSession(session)).toEqual({});
  });

  it("وقت الجلسة يُنسب إلى يوم الفعالية ويعود كما كُتب", () => {
    const day = eventDay("2026-12-10T18:00");
    expect(day).toBe("2026-12-10");
    const payload = sessionPayload({ ...emptySession(), titleAr: " الافتتاح ", startTime: "09:30", endTime: "" }, day);
    expect(payload).toMatchObject({ title_ar: "الافتتاح", end_time: null, speaker_name: null });
    const back = sessionFromRow({ id: "s1", title_ar: "الافتتاح", speaker_name: null, start_time: payload.start_time, end_time: null, location: null, session_order: 0 });
    expect(back.startTime).toBe("09:30");
    expect(back.endTime).toBe("");
  });

  it("الترتيب بوقت البداية، وما بلا وقت في الآخر بترتيبه", () => {
    const at = (time: string | null, id: string) => ({ id, start_time: time ? new Date(`2026-12-10T${time}`).toISOString() : null });
    const sorted = sortSessions([at(null, "a"), at("12:00", "b"), at("09:00", "c"), at(null, "d"), at("09:00", "e")]);
    expect(sorted.map((s) => s.id)).toEqual(["c", "e", "b", "a", "d"]);
  });

  it("الترتيب يتجاهل تاريخاً قديماً بقي بعد إعادة الجدولة", () => {
    const stale = { id: "old", start_time: new Date("2026-11-01T14:00").toISOString() };
    const fresh = { id: "new", start_time: new Date("2026-12-10T10:00").toISOString() };
    expect(sortSessions([stale, fresh]).map((s) => s.id)).toEqual(["new", "old"]);
  });
});
