import { describe, expect, it } from "vitest";
import { normalizePhone, phoneKey, toLatinDigits, whatsappUrl } from "./phone";

describe("normalizePhone", () => {
  it("يحوّل الرقم السعودي المحلي إلى دولي", () => {
    expect(normalizePhone("0501234567")).toBe("+966501234567");
    expect(normalizePhone("501234567")).toBe("+966501234567");
    expect(normalizePhone("050 123 4567")).toBe("+966501234567");
    expect(normalizePhone("050-123-4567")).toBe("+966501234567");
  });

  it("يقبل الصيغ الدولية المختلفة", () => {
    expect(normalizePhone("+966501234567")).toBe("+966501234567");
    expect(normalizePhone("00966501234567")).toBe("+966501234567");
    expect(normalizePhone("966501234567")).toBe("+966501234567");
    expect(normalizePhone("+966 050 123 4567")).toBe("+966501234567");
    expect(normalizePhone("+971501234567")).toBe("+971501234567");
    expect(normalizePhone("0097150123456")).toBe("+97150123456");
  });

  it("يفهم الأرقام الهندية", () => {
    expect(toLatinDigits("٠٥٠١٢٣٤٥٦٧")).toBe("0501234567");
    expect(normalizePhone("٠٥٠١٢٣٤٥٦٧")).toBe("+966501234567");
  });

  it("يرفض غير الصالح", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });
});

describe("whatsappUrl", () => {
  it("يبني رابطاً برقم دولي بلا علامة +", () => {
    expect(whatsappUrl("0501234567")).toBe("https://wa.me/966501234567");
    expect(whatsappUrl("0501234567", "مرحباً")).toBe(`https://wa.me/966501234567?text=${encodeURIComponent("مرحباً")}`);
    expect(whatsappUrl("123")).toBeNull();
  });
});

describe("phoneKey", () => {
  it("يطابق الرقم نفسه بصيغ مختلفة", () => {
    expect(phoneKey("0501234567")).toBe(phoneKey("+966 50 123 4567"));
    expect(phoneKey("0501234567")).not.toBe(phoneKey("0501234568"));
    expect(phoneKey("٠٥٠١٢٣٤٥٦٧")).toBe(phoneKey("966501234567"));
  });
  it("لا يخلط رقمين من دولتين تتطابق أواخرهما", () => {
    expect(phoneKey("+966501234567")).not.toBe(phoneKey("+971501234567"));
    expect(phoneKey("رقم غير صالح")).toBeNull();
  });
});
