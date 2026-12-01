import { describe, expect, it } from "vitest";
import { actionItemLink, deriveActionItems } from "./actionItems";

const NOW = new Date("2026-07-08T12:00:00");

const base = { id: "e1", title_ar: "فعالية", start_date: "2026-09-01T12:00:00" };

describe("الإجراءات المطلوبة", () => {
  it("فعالية بانتظار المراجعة", () => {
    const items = deriveActionItems([{ ...base, status: "pending_review" }], NOW);
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe("pendingReview");
  });

  it("مسودة لم تُنشر", () => {
    expect(deriveActionItems([{ ...base, status: "draft" }], NOW)[0].type).toBe("draft");
  });

  it("فعالية منشورة اقترب موعدها", () => {
    const items = deriveActionItems(
      [{ ...base, status: "published", start_date: "2026-07-11T12:00:00" }],
      NOW,
    );
    expect(items[0].type).toBe("startingSoon");
    expect(items[0].detail).toBe("خلال 3 أيام");
  });

  it("صياغة الموعد القريب: اليوم، غداً، خلال يومين", () => {
    const detailFor = (start_date: string) =>
      deriveActionItems([{ ...base, status: "published", start_date }], NOW)[0].detail;
    // مساء اليوم نفسه يبقى "اليوم"، وفجر الغد "غداً" ولو بقي أقل من 24 ساعة
    expect(detailFor("2026-07-08T18:00:00")).toBe("اليوم");
    expect(detailFor("2026-07-09T01:00:00")).toBe("غداً");
    expect(detailFor("2026-07-10T12:00:00")).toBe("خلال يومين");
  });

  it("فعالية بدأت أمس لا تُعد قريبة", () => {
    expect(
      deriveActionItems([{ ...base, status: "published", start_date: "2026-07-07T20:00:00" }], NOW),
    ).toHaveLength(0);
  });

  it("امتلاء عالٍ للمقاعد", () => {
    const items = deriveActionItems(
      [{ ...base, status: "published", max_attendees: 100, current_attendees_count: 85 }],
      NOW,
    );
    expect(items[0].type).toBe("almostFull");
    expect(items[0].detail).toBe("85%");
  });

  it("نفدت التذاكر", () => {
    const items = deriveActionItems(
      [{ ...base, status: "published", max_attendees: 100, current_attendees_count: 100 }],
      NOW,
    );
    expect(items[0].type).toBe("soldOut");
  });

  it("الفعالية المنتهية أو البعيدة بلا إجراءات", () => {
    expect(
      deriveActionItems(
        [
          { ...base, status: "published", start_date: "2026-07-01T12:00:00" }, // ماضية
          { ...base, id: "e2", status: "published", start_date: "2026-12-01T12:00:00" }, // بعيدة
        ],
        NOW,
      ),
    ).toHaveLength(0);
  });

  it("الترتيب حسب الأولوية", () => {
    const items = deriveActionItems(
      [
        { ...base, id: "a", status: "published", start_date: "2026-07-09T12:00:00" },
        { ...base, id: "b", status: "draft" },
        { ...base, id: "c", status: "pending_review" },
      ],
      NOW,
    );
    expect(items.map((i) => i.type)).toEqual(["pendingReview", "draft", "startingSoon"]);
  });

  it("نوع الفعالية يُحفظ مع الإجراء، والمجهول يُعامل كعامة", () => {
    const items = deriveActionItems(
      [
        { ...base, id: "a", status: "draft", type: "private" },
        { ...base, id: "b", status: "draft", type: "public" },
        { ...base, id: "c", status: "draft" },
      ],
      NOW,
    );
    expect(items.map((i) => i.eventType)).toEqual(["private", "public", "public"]);
  });
});

describe("وجهة كل إجراء", () => {
  const soon = { ...base, status: "published", start_date: "2026-07-09T12:00:00" };
  const linkOf = (event: Parameters<typeof deriveActionItems>[0][number]) =>
    actionItemLink(deriveActionItems([event], NOW)[0]);

  it("بانتظار المراجعة تفتح القائمة مفلترة على قيد المراجعة", () => {
    expect(linkOf({ ...base, status: "pending_review" })).toBe("/dashboard/events?status=pending_review");
  });

  it("المسودة تفتح صفحة التعديل", () => {
    expect(linkOf({ ...base, status: "draft" })).toBe("/dashboard/events/e1/edit");
  });

  it("فعالية عامة اقترب موعدها تفتح قائمة الحضور لا المدعوين", () => {
    expect(linkOf({ ...soon, type: "public" })).toBe("/dashboard/events/e1/attendance");
    expect(linkOf(soon)).toBe("/dashboard/events/e1/attendance");
  });

  it("فعالية خاصة اقترب موعدها تفتح قائمة المدعوين", () => {
    expect(linkOf({ ...soon, type: "private" })).toBe("/dashboard/events/e1/guests");
  });

  it("نفاد المقاعد وقرب امتلائها يفتحان قسم التذاكر", () => {
    const far = { ...base, status: "published", max_attendees: 100 };
    expect(linkOf({ ...far, current_attendees_count: 100 })).toBe("/dashboard/events/e1/edit#tickets");
    expect(linkOf({ ...far, current_attendees_count: 85 })).toBe("/dashboard/events/e1/edit#tickets");
  });
});
