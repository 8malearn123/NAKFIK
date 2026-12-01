import { describe, expect, it } from "vitest";
import { dayWord, daysLeftLabel } from "./format";

const inDays = (n: number) => {
  const d = new Date();
  d.setHours(20, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
};

describe("dayWord", () => {
  it("يختار تمييز العدد الصحيح", () => {
    expect(dayWord(3)).toBe("أيام");
    expect(dayWord(10)).toBe("أيام");
    expect(dayWord(11)).toBe("يوماً");
    expect(dayWord(99)).toBe("يوماً");
    expect(dayWord(100)).toBe("يوم");
    expect(dayWord(103)).toBe("أيام");
    expect(dayWord(300)).toBe("يوم");
    expect(dayWord(345)).toBe("يوماً");
  });
});

describe("daysLeftLabel", () => {
  it("يصوغ القريب بالكلمات", () => {
    expect(daysLeftLabel(inDays(0))).toBe("اليوم");
    expect(daysLeftLabel(inDays(1))).toBe("غداً");
    expect(daysLeftLabel(inDays(2))).toBe("بعد يومين");
    expect(daysLeftLabel(inDays(-1))).toBe("أمس");
    expect(daysLeftLabel(inDays(-5))).toBe("انتهت");
  });
  it("يصوغ البعيد بالعدد وتمييزه", () => {
    expect(daysLeftLabel(inDays(6))).toBe("بعد 6 أيام");
    expect(daysLeftLabel(inDays(45))).toBe("بعد 45 يوماً");
    expect(daysLeftLabel(inDays(300))).toBe("بعد 300 يوم");
  });
  it("لا يغيّر التاريخ الممرَّر", () => {
    const date = inDays(6);
    const before = date.getTime();
    daysLeftLabel(date);
    expect(date.getTime()).toBe(before);
  });
});
