import { describe, expect, it } from "vitest";
import { parseGuestLine, parseGuestRows, parseGuestText } from "./guestImport";

describe("parseGuestLine", () => {
  it("يقرأ الاسم والرقم بأي فاصل", () => {
    expect(parseGuestLine("أحمد العتيبي، 0501234567")).toMatchObject({ name: "أحمد العتيبي", phone: "+966501234567", phoneValid: true });
    expect(parseGuestLine("أحمد العتيبي 0501234567")).toMatchObject({ name: "أحمد العتيبي", phone: "+966501234567" });
    expect(parseGuestLine("سارة\t+966 50 000 0000\tsara@x.com")).toMatchObject({ name: "سارة", phone: "+966500000000", email: "sara@x.com" });
    expect(parseGuestLine("٠٥٠١٢٣٤٥٦٧ - خالد")).toMatchObject({ name: "خالد", phone: "+966501234567" });
  });

  it("يقبل اسماً بلا رقم", () => {
    expect(parseGuestLine("نورة القحطاني")).toMatchObject({ name: "نورة القحطاني", phone: null, phoneValid: false });
  });

  it("يعلّم الرقم الناقص ولا يضمه للاسم", () => {
    expect(parseGuestLine("خالد 12345")).toMatchObject({ name: "خالد", phone: "12345", phoneValid: false });
  });

  it("يتجاهل سطراً بلا اسم", () => {
    expect(parseGuestLine("0501234567")).toBeNull();
    expect(parseGuestLine("   ")).toBeNull();
  });
});

describe("parseGuestText", () => {
  it("يتخطى عناوين الأعمدة والمكررين", () => {
    const res = parseGuestText("الاسم,الجوال\nأحمد,0501234567\nأحمد العتيبي,+966501234567\nسارة,0555555555\n0500000000");
    expect(res.guests.map((g) => g.name)).toEqual(["أحمد", "سارة"]);
    expect(res.duplicates).toBe(1);
    expect(res.skipped).toBe(1);
  });

  it("يستبعد الموجودين مسبقاً في المناسبة", () => {
    const res = parseGuestText("أحمد 0501234567\nمنى", [{ guest_name: "أحمد", guest_phone: "+966501234567" }, { guest_name: "منى", guest_phone: null }]);
    expect(res.guests).toHaveLength(0);
    expect(res.duplicates).toBe(2);
  });
});

describe("parseGuestRows", () => {
  it("يتعرف على الأعمدة من العناوين", () => {
    const res = parseGuestRows([["م", "رقم الجوال", "اسم المدعو"], ["1", "0501234567", "أحمد"], ["2", "0555555555", "سارة"]]);
    expect(res.guests).toEqual([
      { name: "أحمد", phone: "+966501234567", email: null, phoneValid: true },
      { name: "سارة", phone: "+966555555555", email: null, phoneValid: true },
    ]);
  });

  it("يتعرف على الأعمدة بلا عناوين", () => {
    const res = parseGuestRows([["0501234567", "أحمد العتيبي"], ["0555555555", "سارة"]]);
    expect(res.guests.map((g) => [g.name, g.phone])).toEqual([["أحمد العتيبي", "+966501234567"], ["سارة", "+966555555555"]]);
  });
});
