import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import { refreshAdminCounts } from "@/components/admin/adminCounts";
import { accountOf, accountSearchText, loadAccountDirectory, type OpsAccountDirectory } from "@/components/admin/OpsAccounts";
import { opsLoadError, useOpsQueryParam } from "@/components/admin/OpsPageHelpers";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import { toast } from "sonner";
import {
  Check, Clock, CreditCard, DollarSign, Edit2, Loader2, Save, Search, TrendingUp, Wallet, X,
} from "lucide-react";

type Tx = Tables<"transactions">;
type Payout = Tables<"payouts">;
type Commission = Tables<"commission_settings">;

// حدّا التحميل: المؤشرات والجداول تذكر صراحةً أنها تغطي هذا القدر فقط متى زاد عدد السجلات عنه
const TX_LIMIT = 100;
const SETTLED_LIMIT = 50;

const TABS = ["transactions", "payouts", "commissions"] as const;
type FinanceTab = (typeof TABS)[number];

// مبالغ محاسبية: تبقى الكسور ظاهرة حتى تتطابق العمولة والصافي مع المبلغ
const money = (value: number) => `${formatNumber(value)} ر.س`;
const moneyOrDash = (value: number | null) => (value == null ? "—" : money(Number(value)));

// تمييز العدد بصيغته الصحيحة: معاملتان، 3 معاملات، 12 معاملة
const countLabel = (n: number, one: string, two: string, few: string, many: string) => {
  if (n === 1) return one;
  if (n === 2) return two;
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? few : many}`;
};
const transactionsLabel = (n: number) => countLabel(n, "معاملة واحدة", "معاملتان", "معاملات", "معاملة");
const payoutsLabel = (n: number) => countLabel(n, "تسوية واحدة", "تسويتان", "تسويات", "تسوية");

const statusMap: Record<string, { label: string; tone: StatusTone }> = {
  completed: { label: "مكتمل", tone: "success" },
  pending: { label: "قيد المراجعة", tone: "warning" },
  processing: { label: "قيد المعالجة", tone: "primary" },
  failed: { label: "فشل", tone: "danger" },
  refunded: { label: "مسترد", tone: "neutral" },
  cancelled: { label: "ملغي", tone: "neutral" },
};

const txTypeLabel: Record<string, string> = {
  ticket_sale: "بيع تذكرة",
  ticket_refund: "استرداد تذكرة",
  subscription_payment: "دفع اشتراك",
  payout: "تسوية",
  commission: "عمولة",
  deposit: "عربون",
};

const categoryLabel: Record<string, string> = {
  ticket_sale: "مبيعات التذاكر",
  reservation_deposit: "عربون الحجوزات",
  subscription: "الاشتراكات",
  tickets: "مبيعات التذاكر",
  subscriptions: "الاشتراكات",
  services: "الخدمات",
};

const statusBadge = (status: string) => {
  const s = statusMap[status] || { label: status, tone: "neutral" as const };
  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
};

// سطر داخل نافذة التأكيد. النافذة تعرض الوصف داخل فقرة، فنستخدم span فقط
const ConfirmRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <span className="flex items-start justify-between gap-4">
    <span className="flex-none">{label}</span>
    <span className="min-w-0 text-end font-semibold text-foreground [overflow-wrap:anywhere]">{children}</span>
  </span>
);

const AdminFinance = () => {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [txTotal, setTxTotal] = useState(0);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [settledTotal, setSettledTotal] = useState(0);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [accounts, setAccounts] = useState<OpsAccountDirectory>(new Map());
  const [eventTitles, setEventTitles] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingCommission, setEditingCommission] = useState<string | null>(null);
  const [editRate, setEditRate] = useState("");
  const [savingCommission, setSavingCommission] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);

  // التبويب في الرابط حتى تفتحه بطاقة «تسويات قيد المراجعة» مباشرة
  const [tab, setTab] = useOpsQueryParam<FinanceTab>("tab", TABS, "transactions");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [tx, open, settled, cs] = await Promise.all([
      supabase.from("transactions").select("*", { count: "exact" }).order("created_at", { ascending: false }).limit(TX_LIMIT),
      // كل التسويات التي تنتظر الدفع مهما قدُمت، الأقدم أولاً، حتى لا تختفي واحدة خلف حد التحميل
      supabase.from("payouts").select("*").in("status", ["pending", "processing"]).order("created_at", { ascending: true }),
      supabase.from("payouts").select("*", { count: "exact" }).in("status", ["completed", "failed"]).order("created_at", { ascending: false }).limit(SETTLED_LIMIT),
      supabase.from("commission_settings").select("*").order("category"),
    ]);
    const firstError = tx.error || open.error || settled.error || cs.error;
    if (firstError) {
      setLoadError(opsLoadError(firstError));
      setLoading(false);
      return;
    }

    const txRows = tx.data ?? [];
    const payoutRows = [...(open.data ?? []), ...(settled.data ?? [])];
    const eventIds = [...new Set(txRows.map((t) => t.event_id).filter((id): id is string => !!id))];
    // أسماء المنظمين وعناوين الفعاليات تُجلب بمعرفاتها، فالمعاملات لا ترتبط بها بعلاقة في قاعدة البيانات
    const [directory, events] = await Promise.all([
      loadAccountDirectory([...txRows.map((t) => t.account_id), ...payoutRows.map((p) => p.account_id)]),
      eventIds.length
        ? supabase.from("events").select("id, title_ar").in("id", eventIds)
        : Promise.resolve({ data: [] as { id: string; title_ar: string }[], error: null }),
    ]);
    const secondError = directory.error || events.error;
    if (secondError) {
      setLoadError(opsLoadError(secondError));
      setLoading(false);
      return;
    }

    setTransactions(txRows);
    setTxTotal(tx.count ?? txRows.length);
    setPayouts(payoutRows);
    setSettledTotal(settled.count ?? (settled.data ?? []).length);
    setCommissions(cs.data ?? []);
    setAccounts(directory.data);
    setEventTitles(new Map((events.data ?? []).map((e) => [e.id, e.title_ar])));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const completedTx = transactions.filter((t) => t.status === "completed");
  const salesAmount = completedTx.filter((t) => t.transaction_type === "ticket_sale").reduce((s, t) => s + Number(t.amount), 0);
  const commissionAmount = completedTx.reduce((s, t) => s + Number(t.commission_amount || 0), 0);
  // المؤشران يجمعان المعاملات المحمّلة فقط، فلا نسميهما «إجمالي» إلا إذا حُمّلت المعاملات كلها
  const txPartial = txTotal > transactions.length;

  const pendingPayouts = payouts.filter((p) => p.status === "pending");
  const pendingAmount = pendingPayouts.reduce((s, p) => s + Number(p.amount), 0);
  const settledPayouts = payouts.filter((p) => p.status === "completed" || p.status === "failed");
  const paidAmount = payouts.filter((p) => p.status === "completed").reduce((s, p) => s + Number(p.amount), 0);
  const settledPartial = settledTotal > settledPayouts.length;

  const markPayoutPaid = async (p: Payout) => {
    if (payingId) return;
    const organizer = accountOf(accounts, p.account_id).name;
    const ok = await confirmAction({
      title: `تسجيل دفع تسوية «${organizer}»؟`,
      description: (
        <>
          <span className="block">حوّل المبلغ إلى الحساب التالي قبل التأكيد. لا يمكن التراجع عن تسجيل الدفع من هذه الصفحة.</span>
          <span className="mt-3 block space-y-2 rounded-xl bg-muted/50 p-3 text-[13px] leading-5">
            {p.total_sales != null && (
              <ConfirmRow label="المبيعات">
                {money(Number(p.total_sales))}{p.transactions_count ? `، ${transactionsLabel(p.transactions_count)}` : ""}
              </ConfirmRow>
            )}
            {p.total_commission != null && <ConfirmRow label="العمولة">{money(Number(p.total_commission))}</ConfirmRow>}
            <ConfirmRow label="المبلغ المستحق">{money(Number(p.amount))}</ConfirmRow>
            <ConfirmRow label="صاحب الحساب">{p.account_holder_name || "غير مسجل"}</ConfirmRow>
            <ConfirmRow label="البنك">{p.bank_name || "غير مسجل"}</ConfirmRow>
            <ConfirmRow label="الآيبان">{p.iban ? <bdi dir="ltr" className="font-mono">{p.iban}</bdi> : "غير مسجل"}</ConfirmRow>
          </span>
        </>
      ),
      confirmLabel: "تم الدفع",
    });
    if (!ok) return;

    setPayingId(p.id);
    const processedAt = new Date().toISOString();
    const { error } = await supabase
      .from("payouts")
      .update({ status: "completed", processed_at: processedAt, processed_by: user?.id ?? null })
      .eq("id", p.id);
    setPayingId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تسجيل دفع التسوية"));
      return;
    }
    setPayouts((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: "completed", processed_at: processedAt } : x)));
    // عدد التسويات المنتظرة بجانب رابط الصفحة في القائمة الجانبية
    refreshAdminCounts();
    toast.success(`سُجّل دفع ${money(Number(p.amount))} إلى «${p.account_holder_name || organizer}»`);
  };

  const saveCommission = async (c: Commission) => {
    if (savingCommission) return;
    const rate = parseFloat(editRate);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      toast.error("أدخل نسبة بين 0 و100");
      return;
    }
    setSavingCommission(true);
    const { error } = await supabase.from("commission_settings").update({ rate_percent: rate }).eq("id", c.id);
    setSavingCommission(false);
    if (error) {
      toast.error(describeError(error, "تعذّر حفظ نسبة العمولة"));
      return;
    }
    setCommissions((prev) => prev.map((x) => (x.id === c.id ? { ...x, rate_percent: rate } : x)));
    setEditingCommission(null);
    toast.success(`حُفظت نسبة عمولة «${categoryLabel[c.category] || c.category}»: ${formatPercent(rate)}`);
  };

  if (loading || loadError) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="المالية والمحاسبة" />
          {loadError ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <ErrorState description={loadError} onRetry={load} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-[130px] animate-pulse rounded-2xl bg-card shadow-soft" />)}
              </div>
              <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />
            </>
          )}
        </div>
      </AdminLayout>
    );
  }

  const eventLine = (t: Tx) => (t.event_id && eventTitles.get(t.event_id)) || t.description_ar || null;
  const query = search.trim().toLowerCase();
  const visibleTransactions = transactions.filter((t) => {
    if (!query) return true;
    const haystack = [
      accountSearchText(accountOf(accounts, t.account_id)),
      eventLine(t),
      txTypeLabel[t.transaction_type],
      t.payment_reference,
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(query);
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="المالية والمحاسبة" />

        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
          <StatCard
            label={txPartial ? `مبيعات آخر ${formatNumber(transactions.length)} معاملة` : "إجمالي المبيعات"}
            value={formatNumber(salesAmount)}
            unit="ر.س"
            icon={DollarSign}
            note={txPartial ? `من أصل ${transactionsLabel(txTotal)}` : undefined}
          />
          <StatCard
            label={txPartial ? `عمولات آخر ${formatNumber(transactions.length)} معاملة` : "إجمالي العمولات"}
            value={formatNumber(commissionAmount)}
            unit="ر.س"
            icon={TrendingUp}
            note={txPartial ? `من أصل ${transactionsLabel(txTotal)}` : undefined}
          />
          <StatCard
            label="تسويات قيد المراجعة"
            value={formatNumber(pendingAmount)}
            unit="ر.س"
            icon={Clock}
            note={pendingPayouts.length ? `${payoutsLabel(pendingPayouts.length)} بانتظار الدفع` : "لا تسويات بانتظار الدفع"}
            to="/admin/finance?tab=payouts"
          />
          <StatCard
            label={settledPartial ? `مدفوع في آخر ${formatNumber(settledPayouts.length)} تسوية` : "تسويات مكتملة"}
            value={formatNumber(paidAmount)}
            unit="ر.س"
            icon={Wallet}
            note={settledPartial ? `من أصل ${payoutsLabel(settledTotal)}` : undefined}
          />
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as FinanceTab)}>
          <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsTrigger value="transactions">المعاملات</TabsTrigger>
            <TabsTrigger value="payouts">التسويات</TabsTrigger>
            <TabsTrigger value="commissions">العمولات</TabsTrigger>
          </TabsList>

          <TabsContent value="transactions" className="mt-6 space-y-6">
            <div className="flex flex-wrap gap-2.5">
              <div className="relative w-full sm:w-80">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="بحث بالمنظّم أو الفعالية أو المرجع..."
                  aria-label="بحث في المعاملات"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-10"
                />
              </div>
            </div>
            <Panel flush>
              {transactions.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="لا توجد معاملات بعد"
                  description="تظهر هنا مبيعات التذاكر ومدفوعات الاشتراكات فور تسجيلها."
                  action={<Button asChild size="sm" variant="outline"><Link to="/admin/events">عرض جميع الفعاليات</Link></Button>}
                />
              ) : visibleTransactions.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="لا توجد معاملات مطابقة"
                  description={txPartial ? `البحث يشمل آخر ${formatNumber(transactions.length)} معاملة فقط.` : undefined}
                  action={<Button size="sm" variant="outline" onClick={() => setSearch("")}>مسح البحث</Button>}
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">المعاملة</TableHead>
                        <TableHead className="hidden sm:table-cell">المنظّم</TableHead>
                        <TableHead className="hidden sm:table-cell">التاريخ</TableHead>
                        <TableHead className="pe-6 sm:pe-4">المبلغ</TableHead>
                        <TableHead className="hidden sm:table-cell">العمولة</TableHead>
                        <TableHead className="hidden sm:table-cell">الصافي</TableHead>
                        <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                        <TableHead className="hidden pe-6 sm:table-cell">المرجع</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleTransactions.map((t) => {
                        const organizer = accountOf(accounts, t.account_id).name;
                        const about = eventLine(t);
                        return (
                          <TableRow key={t.id}>
                            <TableCell className="ps-6">
                              <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{txTypeLabel[t.transaction_type] || t.transaction_type}</p>
                              {about && <p className="text-xs leading-[18px] text-muted-foreground sm:max-w-[260px] sm:truncate">{about}</p>}
                              {/* على الهاتف تُطوى الأعمدة الثانوية تحت نوع المعاملة */}
                              <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                                <p>{organizer}</p>
                                {t.created_at && <p>{formatDate(t.created_at)}</p>}
                                {statusBadge(t.status)}
                              </div>
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">{organizer}</TableCell>
                            <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{t.created_at ? formatDate(t.created_at) : "—"}</TableCell>
                            <TableCell className="whitespace-nowrap pe-6 align-top sm:pe-4 sm:align-middle">
                              <p className="font-semibold">{money(Number(t.amount))}</p>
                              <p className="text-xs leading-[18px] text-muted-foreground sm:hidden">الصافي {money(Number(t.net_amount || 0))}</p>
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">{money(Number(t.commission_amount || 0))}</TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">{money(Number(t.net_amount || 0))}</TableCell>
                            <TableCell className="hidden sm:table-cell">{statusBadge(t.status)}</TableCell>
                            <TableCell className="hidden pe-6 text-xs text-muted-foreground sm:table-cell">
                              {t.payment_reference ? <bdi dir="ltr" className="font-mono">{t.payment_reference}</bdi> : "—"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {txPartial && (
                    <p className="border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                      تُعرض آخر {formatNumber(transactions.length)} معاملة من أصل {transactionsLabel(txTotal)}، والبحث يشمل المعروض فقط.
                    </p>
                  )}
                </>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="payouts" className="mt-6">
            <Panel flush>
              {payouts.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="لا توجد تسويات بعد"
                  description="تظهر هنا مستحقات المنظمين عند طلب تسويتها."
                  action={<Button asChild size="sm" variant="outline"><Link to="/admin/organizers">عرض المنظمين</Link></Button>}
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">المنظّم</TableHead>
                        <TableHead className="hidden sm:table-cell">تاريخ الطلب</TableHead>
                        <TableHead className="hidden sm:table-cell">المبيعات</TableHead>
                        <TableHead className="hidden sm:table-cell">العمولة</TableHead>
                        <TableHead className="hidden sm:table-cell">صافي التسوية</TableHead>
                        <TableHead className="hidden sm:table-cell">الحساب البنكي</TableHead>
                        <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                        <TableHead className="pe-4 sm:pe-6"><span className="sr-only">إجراء</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payouts.map((p) => {
                        const organizer = accountOf(accounts, p.account_id).name;
                        const holder = p.account_holder_name && p.account_holder_name !== organizer ? p.account_holder_name : null;
                        const count = p.transactions_count ? transactionsLabel(p.transactions_count) : null;
                        const paidOn = p.status === "completed" && p.processed_at ? `دُفعت في ${formatDate(p.processed_at)}` : null;
                        const paying = payingId === p.id;
                        return (
                          <TableRow key={p.id}>
                            <TableCell className="ps-6">
                              <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{organizer}</p>
                              {holder && <p className="text-xs leading-[18px] text-muted-foreground">صاحب الحساب: {holder}</p>}
                              {/* على الهاتف تُطوى الأعمدة تحت اسم المنظّم ليبقى زر «تم الدفع» ظاهراً */}
                              <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                                <p className="text-sm font-bold text-foreground">{money(Number(p.amount))}</p>
                                <p>
                                  {[
                                    p.total_sales != null && `مبيعات ${money(Number(p.total_sales))}`,
                                    p.total_commission != null && `عمولة ${money(Number(p.total_commission))}`,
                                    count,
                                  ].filter(Boolean).join("، ")}
                                </p>
                                <p>
                                  {p.bank_name || "بنك غير مسجل"}
                                  {p.iban && <span className="ms-1.5"><bdi dir="ltr" className="break-all font-mono">{p.iban}</bdi></span>}
                                </p>
                                {p.created_at && <p>طُلبت في {formatDate(p.created_at)}</p>}
                                {statusBadge(p.status)}
                                {paidOn && <p>{paidOn}</p>}
                              </div>
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{p.created_at ? formatDate(p.created_at) : "—"}</TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">
                              <p>{moneyOrDash(p.total_sales)}</p>
                              {count && <p className="text-xs leading-[18px] text-muted-foreground">{count}</p>}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">{moneyOrDash(p.total_commission)}</TableCell>
                            <TableCell className="hidden whitespace-nowrap font-bold sm:table-cell">{money(Number(p.amount))}</TableCell>
                            <TableCell className="hidden sm:table-cell">
                              <p className="whitespace-nowrap">{p.bank_name || "—"}</p>
                              {p.iban && <p className="text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr" className="font-mono">{p.iban}</bdi></p>}
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              {statusBadge(p.status)}
                              {paidOn && <p className="mt-1 whitespace-nowrap text-xs leading-[18px] text-muted-foreground">{paidOn}</p>}
                            </TableCell>
                            <TableCell className="pe-4 text-end align-top sm:pe-6 sm:align-middle">
                              {p.status === "pending" && (
                                <Button size="sm" variant="soft" className="h-10 sm:h-9" disabled={paying} onClick={() => markPayoutPaid(p)}>
                                  {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} تم الدفع
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {settledPartial && (
                    <p className="border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                      تُعرض كل التسويات التي تنتظر الدفع، وآخر {formatNumber(settledPayouts.length)} تسوية منتهية من أصل {payoutsLabel(settledTotal)}.
                    </p>
                  )}
                </>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="commissions" className="mt-6">
            <Panel title="نسب العمولات" description="تعديل نسبة العمولة التي تحصل عليها المنصة من كل عملية">
              {commissions.length === 0 ? (
                <EmptyState icon={TrendingUp} title="لا توجد نسب عمولات بعد" />
              ) : (
                <div className="space-y-3">
                  {commissions.map((c) => {
                    const name = categoryLabel[c.category] || c.category;
                    return (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-[22px]">{name}</p>
                          <p className="text-xs leading-[18px] text-muted-foreground">الحد الأدنى: {money(Number(c.min_amount || 0))}</p>
                        </div>
                        {editingCommission === c.id ? (
                          // نموذج حتى يحفظ زر Enter النسبة
                          <form noValidate className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); saveCommission(c); }}>
                            <Input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min={0}
                              max={100}
                              autoFocus
                              aria-label={`نسبة عمولة ${name}`}
                              value={editRate}
                              onChange={(e) => setEditRate(e.target.value)}
                              className="h-10 w-20 sm:h-9"
                            />
                            <span className="text-sm text-muted-foreground">%</span>
                            <Button type="submit" size="icon" className="h-10 w-10 sm:h-9 sm:w-9" aria-label="حفظ النسبة" disabled={savingCommission}>
                              {savingCommission ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            </Button>
                            <Button type="button" size="icon" variant="ghost" className="h-10 w-10 sm:h-9 sm:w-9" aria-label="إلغاء التعديل" disabled={savingCommission} onClick={() => setEditingCommission(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xl font-bold leading-8">{formatPercent(c.rate_percent)}</span>
                            <Button size="icon" variant="ghost" className="h-10 w-10 sm:h-9 sm:w-9" aria-label={`تعديل نسبة عمولة ${name}`} onClick={() => { setEditingCommission(c.id); setEditRate(String(c.rate_percent)); }}>
                              <Edit2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </TabsContent>
        </Tabs>
      </div>
    </AdminLayout>
  );
};

export default AdminFinance;
