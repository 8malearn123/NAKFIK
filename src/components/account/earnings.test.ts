import { describe, expect, it } from "vitest";
import { summarizeEarnings } from "./earnings";

const sale = (amount: number, commission: number, status = "completed") => ({
  status, transaction_type: "ticket_sale", amount, commission_amount: commission,
});

describe("summarizeEarnings", () => {
  it("الأرباح = المبيعات المكتملة ناقص العمولة", () => {
    const s = summarizeEarnings([sale(3500, 175), sale(1750, 87.5), sale(700, 35, "pending")], []);
    expect(s.sales).toBe(5250);
    expect(s.commission).toBe(262.5);
    expect(s.earned).toBe(4987.5);
    expect(s.available).toBe(4987.5);
  });

  it("طلب تسوية معلّق يُحجز من الرصيد فلا يُطلب المبلغ مرتين", () => {
    const transactions = [sale(3500, 175), sale(1750, 87.5), sale(5250, 262.5), sale(700, 35)];
    const first = summarizeEarnings(transactions, []);
    expect(first.available).toBe(10640);
    const afterRequest = summarizeEarnings(transactions, [{ status: "pending", amount: first.available }]);
    expect(afterRequest.available).toBe(0);
    expect(afterRequest.inProgress).toBe(10640);
    expect(afterRequest.paid).toBe(0);
  });

  it("المعلّق وقيد المعالجة والمكتمل تُخصم، والمرفوض يعود للرصيد", () => {
    const s = summarizeEarnings([sale(10000, 500)], [
      { status: "completed", amount: 2000 },
      { status: "processing", amount: 1500 },
      { status: "pending", amount: 1000 },
      { status: "failed", amount: 4000 },
    ]);
    expect(s.earned).toBe(9500);
    expect(s.paid).toBe(2000);
    expect(s.inProgress).toBe(2500);
    expect(s.available).toBe(5000);
  });

  it("لا يظهر رصيد سالب، ولا تُحسب غير مبيعات التذاكر", () => {
    const s = summarizeEarnings(
      [sale(100, 5), { status: "completed", transaction_type: "payout", amount: 999, commission_amount: 0 }],
      [{ status: "completed", amount: 500 }],
    );
    expect(s.earned).toBe(95);
    expect(s.available).toBe(0);
  });

  it("يتحمل القيم النصية والفارغة ولا تتراكم كسور عائمة", () => {
    const s = summarizeEarnings(
      [{ status: "completed", transaction_type: "ticket_sale", amount: "0.1", commission_amount: null }, sale(0.2, 0)],
      [{ status: "pending", amount: "0.1" }],
    );
    expect(s.sales).toBe(0.3);
    expect(s.available).toBe(0.2);
  });
});
