import { describe, expect, it } from "vitest";
import {
  canCancelEvent, canDeleteEvent, canRescheduleEvent, canSubmitForReview, decideSaveStatus, materialChanges,
  type EventStatus, type MaterialFields, type SaveContext,
} from "./eventSaveRules";

const fields: MaterialFields = {
  title_ar: "ملتقى الرياض للابتكار",
  title_en: null,
  type: "public",
  start_date: "2026-12-12T16:00:00.000Z",
  end_date: "2026-12-12T20:00:00.000Z",
  is_online: false,
  venue_name: "مركز الملك عبدالعزيز الدولي",
  venue_address: "الرياض",
};

describe("materialChanges", () => {
  it("لا تغيير عند حفظ القيم نفسها ولو اختلفت الثواني أو المسافات", () => {
    expect(
      materialChanges(fields, {
        ...fields,
        title_ar: "  ملتقى الرياض للابتكار ",
        title_en: "",
        start_date: "2026-12-12T16:00:42.000Z",
      }),
    ).toEqual([]);
  });

  it("يسمّي العنوان والموعد والمكان والنوع عند تغيّرها", () => {
    expect(materialChanges(fields, { ...fields, title_ar: "ملتقى جدة" })).toEqual(["العنوان"]);
    expect(materialChanges(fields, { ...fields, start_date: "2026-12-13T16:00:00.000Z" })).toEqual(["الموعد"]);
    expect(materialChanges(fields, { ...fields, end_date: null })).toEqual(["الموعد"]);
    expect(materialChanges(fields, { ...fields, venue_name: "فندق الفيصلية" })).toEqual(["المكان"]);
    expect(materialChanges(fields, { ...fields, is_online: true, venue_name: null, venue_address: null })).toEqual(["المكان"]);
    expect(materialChanges(fields, { ...fields, type: "private" })).toEqual(["نوع الفعالية"]);
  });

  it("تغيير العنوان التفصيلي مكان آخر، وإضافته لأول مرة ليست تغييراً جوهرياً", () => {
    expect(materialChanges(fields, { ...fields, venue_address: "جدة" })).toEqual(["المكان"]);
    expect(materialChanges({ ...fields, venue_address: null }, { ...fields, venue_address: "حي العليا، الرياض" })).toEqual([]);
  });
});

describe("decideSaveStatus", () => {
  const ctx = (over: Partial<SaveContext>): SaveContext => ({
    currentStatus: "draft",
    originalType: "public",
    nextType: "public",
    mode: "save",
    materialChanged: false,
    ...over,
  });

  it("الملغاة والمنتهية لا تتغير حالتها بأي حفظ", () => {
    for (const currentStatus of ["cancelled", "completed"] as EventStatus[]) {
      expect(decideSaveStatus(ctx({ currentStatus, materialChanged: true }))).toEqual({ status: currentStatus, consequence: null });
      expect(decideSaveStatus(ctx({ currentStatus, mode: "submit" }))).toEqual({ status: currentStatus, consequence: null });
      expect(decideSaveStatus(ctx({ currentStatus, nextType: "private" }))).toEqual({ status: currentStatus, consequence: null });
    }
  });

  it("المنشورة تبقى منشورة عند تعديل غير جوهري", () => {
    expect(decideSaveStatus(ctx({ currentStatus: "published" }))).toEqual({ status: "published", consequence: null });
    expect(decideSaveStatus(ctx({ currentStatus: "approved" }))).toEqual({ status: "approved", consequence: null });
  });

  it("المنشورة تعود للمراجعة عند تعديل جوهري، بعد موافقة المنظم", () => {
    expect(decideSaveStatus(ctx({ currentStatus: "published", materialChanged: true }))).toEqual({
      status: "pending_review",
      consequence: "back_to_review",
    });
    expect(decideSaveStatus(ctx({ currentStatus: "approved", materialChanged: true }))).toEqual({
      status: "pending_review",
      consequence: "back_to_review",
    });
  });

  it("المسودة والمرفوضة وقيد المراجعة تبقى على حالها عند الحفظ فقط", () => {
    for (const currentStatus of ["draft", "rejected", "pending_review"] as EventStatus[]) {
      expect(decideSaveStatus(ctx({ currentStatus, materialChanged: true }))).toEqual({ status: currentStatus, consequence: null });
    }
  });

  it("الإرسال للمراجعة ينقل المسودة والمرفوضة إلى قيد المراجعة", () => {
    expect(decideSaveStatus(ctx({ currentStatus: "draft", mode: "submit" })).status).toBe("pending_review");
    expect(decideSaveStatus(ctx({ currentStatus: "rejected", mode: "submit" })).status).toBe("pending_review");
  });

  it("الخاصة تبقى على حالتها", () => {
    expect(decideSaveStatus(ctx({ currentStatus: "published", originalType: "private", nextType: "private", materialChanged: true }))).toEqual({
      status: "published",
      consequence: null,
    });
  });

  it("تحويل الخاصة إلى عامة لا ينشرها دون مراجعة", () => {
    const base = ctx({ currentStatus: "published", originalType: "private", nextType: "public" });
    expect(decideSaveStatus(base)).toEqual({ status: "draft", consequence: "becomes_public" });
    expect(decideSaveStatus({ ...base, mode: "submit" })).toEqual({ status: "pending_review", consequence: "becomes_public" });
  });

  it("تحويل العامة إلى خاصة يحتاج موافقة لأنها تغادر القائمة العامة", () => {
    expect(decideSaveStatus(ctx({ currentStatus: "draft", nextType: "private" }))).toEqual({
      status: "published",
      consequence: "becomes_private",
    });
  });
});

describe("صلاحيات الإرسال والحذف والإلغاء", () => {
  it("زر الإرسال للمراجعة للمسودة والمرفوضة ولما يُحوَّل إلى عامة فقط", () => {
    expect(canSubmitForReview("draft", "public", "public")).toBe(true);
    expect(canSubmitForReview("rejected", "public", "public")).toBe(true);
    expect(canSubmitForReview("published", "private", "public")).toBe(true);
    expect(canSubmitForReview("published", "public", "public")).toBe(false);
    expect(canSubmitForReview("pending_review", "public", "public")).toBe(false);
    expect(canSubmitForReview("draft", "public", "private")).toBe(false);
    expect(canSubmitForReview("cancelled", "private", "public")).toBe(false);
  });

  it("لا حذف لفعالية عامة منشورة أو لفعالية فيها مسجلون أو مدعوون", () => {
    expect(canDeleteEvent("draft", "public", false)).toBe(true);
    expect(canDeleteEvent("rejected", "public", false)).toBe(true);
    expect(canDeleteEvent("cancelled", "public", false)).toBe(true);
    expect(canDeleteEvent("published", "public", false)).toBe(false);
    expect(canDeleteEvent("draft", "public", true)).toBe(false);
    expect(canDeleteEvent("completed", "public", true)).toBe(false);
  });

  it("الخاصة منشورة من إنشائها، فتُحذف ما دامت بلا مدعوين", () => {
    expect(canDeleteEvent("published", "private", false)).toBe(true);
    expect(canDeleteEvent("published", "private", true)).toBe(false);
  });

  it("الإلغاء بديل الحذف، ولا يُعرض لفعالية ملغاة أو منتهية", () => {
    expect(canCancelEvent("published", "public", false)).toBe(true);
    expect(canCancelEvent("pending_review", "public", true)).toBe(true);
    expect(canCancelEvent("published", "private", true)).toBe(true);
    expect(canCancelEvent("draft", "public", false)).toBe(false);
    expect(canCancelEvent("published", "private", false)).toBe(false);
    expect(canCancelEvent("cancelled", "public", true)).toBe(false);
    expect(canCancelEvent("completed", "public", true)).toBe(false);
  });

  it("إعادة الجدولة للفعالية المعتمدة أو الملغاة أو التي فيها مسجلون", () => {
    expect(canRescheduleEvent("published", false)).toBe(true);
    expect(canRescheduleEvent("cancelled", false)).toBe(true);
    expect(canRescheduleEvent("draft", true)).toBe(true);
    expect(canRescheduleEvent("draft", false)).toBe(false);
    expect(canRescheduleEvent("completed", true)).toBe(false);
  });
});
