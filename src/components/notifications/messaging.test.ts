import { describe, expect, it, vi } from "vitest";

// الدوال المختبرة هنا نصية بحتة، فلا حاجة لعميل قاعدة البيانات
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  NAME_FALLBACK, NO_CONTEXT, explainFailure, fetchAllRows, fillTemplate, hasProblems, messagesLabel, recipientsLabel,
  templateProblems, usesVariable, valuesFor, type MessageContext,
} from "./messaging";

const wedding: MessageContext = { title: "زفاف نوف وتركي", date: "6 ديسمبر 2026", time: "8:00 م", venue: "قاعة الفيصلية، جدة" };

describe("fillTemplate", () => {
  it("يملأ كل المتغيرات من المناسبة المختارة واسم المستلم", () => {
    const text = fillTemplate(
      "مرحباً {{اسم_الضيف}}، نذكّركم بـ«{{اسم_المناسبة}}» يوم {{التاريخ}} الساعة {{الوقت}} في {{المكان}}.",
      valuesFor(wedding, "أحمد العتيبي"),
    );
    expect(text).toBe("مرحباً أحمد العتيبي، نذكّركم بـ«زفاف نوف وتركي» يوم 6 ديسمبر 2026 الساعة 8:00 م في قاعة الفيصلية، جدة.");
  });

  it("يقبل الصيغ البديلة للمتغير نفسه", () => {
    const values = valuesFor(wedding, "سارة");
    expect(fillTemplate("{{اسم_المدعو}} | {الاسم} | {{اسم الضيف}} | {{ اسم_الضيف }}", values)).toBe("سارة | سارة | سارة | سارة");
    expect(fillTemplate("{{اسم_الفعالية}} = {{اسم_المناسبة}}", values)).toBe("زفاف نوف وتركي = زفاف نوف وتركي");
  });

  it("يكتب بديلاً مهذباً حين لا يُعرف الاسم", () => {
    expect(fillTemplate("مرحباً {{اسم_الضيف}}", valuesFor(wedding, ""))).toBe(`مرحباً ${NAME_FALLBACK}`);
    expect(fillTemplate("مرحباً {{اسم_الضيف}}", valuesFor(wedding, null))).toBe(`مرحباً ${NAME_FALLBACK}`);
  });

  it("يترك الرمز غير المعروف كما هو ليظهر في التنبيه", () => {
    expect(fillTemplate("أهلاً {{الاسم}}", valuesFor(wedding, "سارة"))).toBe("أهلاً {{الاسم}}");
  });
});

describe("templateProblems", () => {
  it("لا مشاكل حين تتوفر كل القيم", () => {
    const problems = templateProblems("{{اسم_الضيف}} {{التاريخ}} {{الوقت}} {{المكان}} {{اسم_المناسبة}}", wedding);
    expect(problems).toEqual({ missing: [], unknown: [] });
    expect(hasProblems(problems)).toBe(false);
  });

  it("بلا مناسبة مختارة: متغيراتها ناقصة، والاسم لا يُعد ناقصاً", () => {
    const problems = templateProblems("{{اسم_الضيف}}، الموعد {{التاريخ}} {{الوقت}} في {{المكان}}", NO_CONTEXT);
    expect(problems.missing).toEqual(["date", "time", "venue"]);
    expect(hasProblems(problems)).toBe(true);
  });

  it("مناسبة بلا مكان: المكان وحده ناقص", () => {
    expect(templateProblems("{{التاريخ}} في {{المكان}}", { ...wedding, venue: "" }).missing).toEqual(["venue"]);
  });

  it("يلتقط الرموز غير المعروفة مرة واحدة لكل رمز", () => {
    const problems = templateProblems("{{الاسم}} و {{الاسم}} و {{رابط}}", wedding);
    expect(problems.unknown).toEqual(["{{الاسم}}", "{{رابط}}"]);
    expect(hasProblems(problems)).toBe(true);
  });

  it("usesVariable", () => {
    expect(usesVariable("مرحباً {الاسم}", "name")).toBe(true);
    expect(usesVariable("مرحباً بكم", "name")).toBe(false);
  });
});

describe("صياغة الأعداد", () => {
  it("المستلمون", () => {
    expect(recipientsLabel(0)).toBe("لا مستلمين");
    expect(recipientsLabel(1)).toBe("مستلم واحد");
    expect(recipientsLabel(2)).toBe("مستلمان");
    expect(recipientsLabel(2, true)).toBe("مستلمَين");
    expect(recipientsLabel(7)).toBe("7 مستلمين");
    expect(recipientsLabel(60)).toBe("60 مستلماً");
    expect(recipientsLabel(100)).toBe("100 مستلم");
    expect(recipientsLabel(1205)).toBe("1,205 مستلمين");
  });

  it("الرسائل", () => {
    expect(messagesLabel(1)).toBe("رسالة واحدة");
    expect(messagesLabel(2)).toBe("رسالتان");
    expect(messagesLabel(5)).toBe("5 رسائل");
    expect(messagesLabel(50)).toBe("50 رسالة");
    expect(messagesLabel(2000)).toBe("2,000 رسالة");
  });
});

describe("explainFailure", () => {
  it("يحوّل أسباب الخادم إلى عربية مفهومة", () => {
    expect(explainFailure("Endpoint URL not configured")).toMatch(/الربط التقني/);
    expect(explainFailure("Platform WhatsApp not configured")).toMatch(/نكفيك/);
    expect(explainFailure("External API failed")).toMatch(/مزود واتساب/);
    expect(explainFailure("Failed to send a request to the Edge Function")).toMatch(/الاتصال/);
    expect(explainFailure("Unauthorized")).toMatch(/جلستك/);
    expect(explainFailure("manual method active")).toMatch(/يدوية/);
  });

  it("يبقي السبب العربي كما هو، ولا يعرض نصاً تقنياً مجهولاً", () => {
    expect(explainFailure("رصيد غير كافٍ، يرجى شحن الرصيد")).toBe("رصيد غير كافٍ، يرجى شحن الرصيد");
    expect(explainFailure("ECONNRESET 0x12")).toBe("تعذّر الإرسال لسبب تقني. حاول مرة أخرى.");
    expect(explainFailure(null)).toBe("لم يصلنا سبب الفشل.");
  });
});

describe("fetchAllRows", () => {
  it("يجمع الصفحات حتى آخر صفحة ناقصة", async () => {
    const all = Array.from({ length: 25 }, (_, i) => i);
    const calls: [number, number][] = [];
    const rows = await fetchAllRows(async (from, to) => {
      calls.push([from, to]);
      return { data: all.slice(from, to + 1), error: null };
    }, 10);
    expect(rows).toEqual(all);
    expect(calls).toEqual([[0, 9], [10, 19], [20, 29]]);
  });

  it("يرمي الخطأ بدل إعادة قائمة ناقصة", async () => {
    await expect(fetchAllRows(async () => ({ data: null, error: { message: "boom" } }))).rejects.toEqual({ message: "boom" });
  });
});
