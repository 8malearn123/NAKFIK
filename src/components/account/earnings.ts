// حساب أرباح المنظم ورصيده المتاح للتسوية.
// معزول هنا لأنه مال: كل طلب تسوية لم يُرفض يُحجز من الرصيد، حتى لا يُطلب المبلغ نفسه مرتين.

interface TransactionLike {
  status?: string | null;
  transaction_type?: string | null;
  amount?: number | string | null;
  commission_amount?: number | string | null;
}

interface PayoutLike {
  status?: string | null;
  amount?: number | string | null;
}

// تسوية مرفوضة (failed) تعيد مبلغها إلى الرصيد؛ ما عداها محجوز أو محوَّل
const RESERVING_STATUSES = ["pending", "processing", "completed"];

const toNumber = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
// الهللات تُجمع بلا كسور عائمة
const round2 = (value: number) => Math.round(value * 100) / 100;

export interface EarningsSummary {
  // إجمالي مبيعات التذاكر المكتملة
  sales: number;
  // عمولة المنصة عليها
  commission: number;
  // الأرباح بعد العمولة
  earned: number;
  // تسويات بانتظار المراجعة أو التحويل
  inProgress: number;
  // تسويات حُوِّلت فعلاً
  paid: number;
  // ما يمكن طلب تسويته الآن
  available: number;
}

export const summarizeEarnings = (transactions: TransactionLike[], payouts: PayoutLike[]): EarningsSummary => {
  const completedSales = transactions.filter((t) => t.status === "completed" && t.transaction_type === "ticket_sale");
  const sales = round2(completedSales.reduce((sum, t) => sum + toNumber(t.amount), 0));
  const commission = round2(completedSales.reduce((sum, t) => sum + toNumber(t.commission_amount), 0));
  const earned = round2(sales - commission);

  const sumPayouts = (statuses: string[]) =>
    round2(payouts.filter((p) => statuses.includes(p.status ?? "")).reduce((sum, p) => sum + toNumber(p.amount), 0));
  const paid = sumPayouts(["completed"]);
  const inProgress = sumPayouts(["pending", "processing"]);
  const reserved = sumPayouts(RESERVING_STATUSES);

  return { sales, commission, earned, inProgress, paid, available: Math.max(0, round2(earned - reserved)) };
};
