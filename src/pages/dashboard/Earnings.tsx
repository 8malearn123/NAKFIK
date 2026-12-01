import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AccountNote from "@/components/account/AccountNote";
import { summarizeEarnings } from "@/components/account/earnings";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { useTerms } from "@/hooks/useTerms";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import { AlertCircle, CreditCard, Loader2, Plus, Receipt, TrendingUp, Wallet } from "lucide-react";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";

type Transaction = Database["public"]["Tables"]["transactions"]["Row"];
type Payout = Database["public"]["Tables"]["payouts"]["Row"];
type SaleRow = Pick<Transaction, "status" | "transaction_type" | "amount" | "commission_amount">;

// الجدول يعرض آخر المعاملات، والمجاميع تُحسب من استعلام أوسع حتى لا ينقص الرصيد بعد المعاملة الخمسين
const LIST_LIMIT = 50;
const TOTALS_LIMIT = 1000;

// مبالغ مالية بكسورها كما هي، بلا تقريب إلى أقرب ريال
const money = (value: unknown) => formatMoney(Number(value || 0));

const payoutStatus: Record<string, { label: string; tone: StatusTone }> = {
  completed: { label: "مكتمل", tone: "success" },
  pending: { label: "بانتظار المراجعة", tone: "warning" },
  processing: { label: "جاري المعالجة", tone: "primary" },
  failed: { label: "فشل", tone: "danger" },
};

const txTypeLabel: Record<string, string> = {
  ticket_sale: "بيع تذكرة",
  ticket_refund: "استرداد",
  commission: "عمولة",
  payout: "تسوية",
};

const OrganizerEarnings = () => {
  // عند «الدخول كالمنظم» تُعرض أرباح المنظم وبياناته البنكية، لا حساب الأدمن
  const { effectiveUserId, effectiveOrganization, isImpersonating } = useEffectiveUser();
  const { event, createPath } = useTerms();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionsCount, setTransactionsCount] = useState(0);
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [salesCount, setSalesCount] = useState(0);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [requesting, setRequesting] = useState(false);
  const [tab, setTab] = useState("transactions");

  // المبيعات والتسويات التي يُحسب منها الرصيد
  const fetchMoney = useCallback(async () => {
    if (!effectiveUserId) return null;
    const [salesResult, payoutsResult] = await Promise.all([
      supabase.from("transactions")
        .select("status, transaction_type, amount, commission_amount", { count: "exact" })
        .eq("account_id", effectiveUserId).eq("status", "completed").eq("transaction_type", "ticket_sale")
        .order("created_at", { ascending: false }).limit(TOTALS_LIMIT),
      supabase.from("payouts").select("*").eq("account_id", effectiveUserId).order("created_at", { ascending: false }),
    ]);
    const error = salesResult.error || payoutsResult.error;
    if (error) {
      describeError(error);
      return null;
    }
    const rows = (salesResult.data ?? []) as SaleRow[];
    return { sales: rows, salesCount: salesResult.count ?? rows.length, payouts: (payoutsResult.data ?? []) as Payout[] };
  }, [effectiveUserId]);

  const load = useCallback(async () => {
    if (!effectiveUserId) return;
    setState("loading");
    const [listResult, moneyResult] = await Promise.all([
      supabase.from("transactions").select("*", { count: "exact" }).eq("account_id", effectiveUserId)
        .order("created_at", { ascending: false }).limit(LIST_LIMIT),
      fetchMoney(),
    ]);
    if (listResult.error || !moneyResult) {
      if (listResult.error) describeError(listResult.error);
      setState("error");
      return;
    }
    const list = (listResult.data ?? []) as Transaction[];
    setTransactions(list);
    setTransactionsCount(listResult.count ?? list.length);
    setSales(moneyResult.sales);
    setSalesCount(moneyResult.salesCount);
    setPayouts(moneyResult.payouts);
    setState("ready");
  }, [effectiveUserId, fetchMoney]);

  useEffect(() => {
    load();
  }, [load]);

  const bankName = effectiveOrganization?.bank_name || "";
  const iban = effectiveOrganization?.iban || "";
  const holder = effectiveOrganization?.bank_account_holder || "";
  const bankComplete = !!(bankName && iban && holder);

  const summary = summarizeEarnings(sales, payouts);
  const { available } = summary;
  const partialTotals = salesCount > sales.length;

  const requestPayout = async () => {
    if (!effectiveUserId || requesting || isImpersonating || available <= 0 || !bankComplete) return;
    const amount = available;
    const ok = await confirmAction({
      title: `طلب تسوية بمبلغ ${money(amount)}؟`,
      description: (
        <>
          <span className="block">يُحوَّل إلى حساب «{holder}» في {bankName}.</span>
          <span className="block">الآيبان: <bdi dir="ltr">{iban}</bdi></span>
          <span className="block">يراجع فريق نكفيك الطلب قبل التحويل.</span>
        </>
      ),
      confirmLabel: "إرسال الطلب",
    });
    if (!ok) return;

    setRequesting(true);
    // الرصيد يُعاد حسابه قبل الإرسال: طلب أُرسل من تبويب أو جهاز آخر يُحجز أولاً، فلا يُطلب المبلغ مرتين
    const fresh = await fetchMoney();
    if (!fresh) {
      setRequesting(false);
      toast.error("تعذّر التحقق من رصيدك. حاول مرة أخرى");
      return;
    }
    setSales(fresh.sales);
    setSalesCount(fresh.salesCount);
    setPayouts(fresh.payouts);
    if (Math.abs(summarizeEarnings(fresh.sales, fresh.payouts).available - amount) > 0.004) {
      setRequesting(false);
      toast.error("تغيّر رصيدك المتاح منذ فتح الصفحة. راجع المبلغ ثم أعد الطلب");
      return;
    }

    const { data, error } = await supabase.from("payouts").insert({
      account_id: effectiveUserId,
      account_type: "organizer",
      amount,
      bank_name: bankName,
      iban,
      account_holder_name: holder,
      status: "pending",
    }).select().single();
    setRequesting(false);
    if (error || !data) {
      toast.error(describeError(error, "تعذّر إرسال طلب التسوية. حاول مرة أخرى"));
      return;
    }
    // الطلب الجديد يدخل القائمة فوراً فيُحجز مبلغه ويتعطل الزر
    setPayouts([data as Payout, ...fresh.payouts]);
    setTab("payouts");
    toast.success("أُرسل طلب التسوية، وهو بانتظار مراجعة فريق نكفيك");
  };

  // سبب تعطّل زر الطلب يُكتب بجانبه
  const blockedReason = isImpersonating
    ? "طلب التسوية يرسله صاحب الحساب نفسه."
    : !bankComplete
      ? null
      : available <= 0
        ? summary.inProgress > 0
          ? "لا يوجد رصيد متاح. طلبك السابق محجوز من رصيدك حتى يكتمل تحويله."
          : "لا يوجد رصيد متاح للتسوية حالياً."
        : null;

  const header = <PageHeader title="الأرباح والتسويات" />;

  if (state === "loading") {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          {header}
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />
        </div>
      </DashboardLayout>
    );
  }

  if (state === "error") {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          {header}
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState title="تعذّر تحميل الأرباح والتسويات" onRetry={load} />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {header}

        {/* KPI Cards */}
        <div className="grid gap-6 md:grid-cols-3">
          <StatCard label="إجمالي الأرباح" value={formatNumber(summary.earned)} unit="ر.س" icon={TrendingUp} note="بعد خصم عمولة المنصة" />
          <StatCard
            label="الرصيد المتاح"
            value={formatNumber(available)}
            unit="ر.س"
            icon={Wallet}
            note={summary.inProgress > 0 ? `بعد حجز ${money(summary.inProgress)} لتسويات قيد التنفيذ` : undefined}
          />
          <StatCard label="تم تحويله" value={formatNumber(summary.paid)} unit="ر.س" icon={CreditCard} />
        </div>

        {partialTotals && (
          <AccountNote tone="warning">
            المجاميع أعلاه محسوبة من آخر {formatNumber(sales.length)} عملية بيع مكتملة من أصل {formatNumber(salesCount)}، فقد تكون أقل من أرباحك الفعلية.
          </AccountNote>
        )}

        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsTrigger value="transactions">المعاملات</TabsTrigger>
            <TabsTrigger value="payouts">التسويات</TabsTrigger>
            <TabsTrigger value="request">طلب تسوية</TabsTrigger>
          </TabsList>

          <TabsContent value="transactions" className="mt-0">
            <Panel flush>
              {transactions.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="لا توجد معاملات بعد"
                  action={<Button asChild size="sm" className="h-10 sm:h-9"><Link to={createPath}><Plus className="h-4 w-4" /> إنشاء {event}</Link></Button>}
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">النوع</TableHead>
                        <TableHead>التاريخ</TableHead>
                        <TableHead>المبلغ</TableHead>
                        <TableHead>العمولة</TableHead>
                        <TableHead className="pe-6">الصافي</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactions.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell className="ps-6">
                            <p className="whitespace-nowrap font-semibold leading-[22px]">{txTypeLabel[t.transaction_type] || t.transaction_type}</p>
                            <p className="whitespace-nowrap text-xs leading-[18px] text-muted-foreground">{t.description_ar || "—"}</p>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{t.created_at ? formatDate(t.created_at) : "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">{money(t.amount)}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{money(t.commission_amount)}</TableCell>
                          <TableCell className="whitespace-nowrap pe-6 font-semibold">{money(t.net_amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {transactionsCount > transactions.length && (
                    <p className="border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                      تُعرض آخر {formatNumber(transactions.length)} معاملة من أصل {formatNumber(transactionsCount)}.
                    </p>
                  )}
                </>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="payouts" className="mt-0">
            <Panel flush>
              {payouts.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="لا توجد تسويات بعد"
                  action={<Button size="sm" className="h-10 sm:h-9" onClick={() => setTab("request")}>طلب تسوية</Button>}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">المبلغ</TableHead>
                      <TableHead>التاريخ</TableHead>
                      <TableHead>البنك</TableHead>
                      <TableHead className="pe-6">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payouts.map((p) => {
                      const status = payoutStatus[p.status] || { label: p.status, tone: "neutral" as StatusTone };
                      return (
                        <TableRow key={p.id}>
                          <TableCell className="whitespace-nowrap ps-6 font-semibold">{money(p.amount)}</TableCell>
                          <TableCell className="whitespace-nowrap">{p.created_at ? formatDate(p.created_at) : "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">{p.bank_name || "—"}</TableCell>
                          <TableCell className="pe-6"><StatusBadge tone={status.tone}>{status.label}</StatusBadge></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="request" className="mt-0">
            <Panel title="طلب تسوية جديدة" bodyClassName="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="flex flex-col justify-center rounded-xl bg-muted/50 p-5">
                  <p className="text-sm font-medium text-muted-foreground">الرصيد المتاح للتسوية</p>
                  <p className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-[32px] font-bold leading-10">{formatNumber(available)}</span>
                    <span className="text-sm font-semibold text-muted-foreground">ر.س</span>
                  </p>
                  {summary.inProgress > 0 && (
                    <p className="mt-2 text-xs leading-[18px] text-muted-foreground">
                      لديك تسويات قيد التنفيذ بمبلغ {money(summary.inProgress)}، وهي محجوزة من رصيدك.
                    </p>
                  )}
                </div>

                {bankComplete ? (
                  <div className="rounded-xl bg-muted/50 p-5">
                    <p className="mb-3 text-[13px] font-semibold leading-5">يُحوَّل المبلغ إلى حسابك البنكي المسجل</p>
                    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">البنك</dt>
                        <dd className="mt-0.5 truncate text-sm font-semibold">{bankName}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">صاحب الحساب</dt>
                        <dd className="mt-0.5 truncate text-sm font-semibold">{holder}</dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">الآيبان</dt>
                        <dd className="mt-0.5 break-all text-sm font-semibold"><bdi dir="ltr">{iban}</bdi></dd>
                      </div>
                    </dl>
                    {/* رابط بارتفاع لمس كامل يفتح تبويب البنك في الإعدادات مباشرة */}
                    <div className="mt-3 border-t border-border pt-1">
                      <Link to="/dashboard/settings?tab=bank" className="inline-flex min-h-10 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline">
                        تعديل البيانات البنكية
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 rounded-xl bg-[#FDF3E3] p-5 text-[13px] leading-6 text-[#9A5F12]">
                    <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
                    <div className="min-w-0">
                      <p>لا توجد بيانات بنكية مكتملة في حسابك بعد. أضف اسم البنك والآيبان واسم صاحب الحساب، ثم ارجع لطلب التسوية.</p>
                      <Link to="/dashboard/settings?tab=bank" className="inline-flex min-h-10 items-center font-bold underline underline-offset-4">
                        إضافة البيانات البنكية
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button onClick={requestPayout} disabled={requesting || isImpersonating || available <= 0 || !bankComplete}>
                  {requesting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {requesting ? "جارٍ الإرسال..." : "طلب تسوية"}
                </Button>
                {blockedReason && <p className="text-[13px] leading-5 text-muted-foreground">{blockedReason}</p>}
              </div>
            </Panel>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default OrganizerEarnings;
