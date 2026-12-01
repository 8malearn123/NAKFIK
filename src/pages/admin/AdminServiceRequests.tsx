import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import AdminLayout from "@/components/admin/AdminLayout";
import { accountOf, loadAccountDirectory, type OpsAccountDirectory } from "@/components/admin/OpsAccounts";
import OpsDetailSheet, { OpsFact, OpsFacts, OpsSheetSection } from "@/components/admin/OpsDetailSheet";
import { OPS_FILTER_LIST, OPS_FILTER_TAB, opsLoadError, useOpsQueryParam } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { describeError } from "@/lib/errors";
import { daysLeftLabel, formatDate, formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { LifeBuoy, Loader2, Save } from "lucide-react";

type Req = Tables<"service_requests">;
type RequestStatus = Req["status"];
type Filter = "all" | RequestStatus;
type ProviderOption = Pick<Tables<"service_providers">, "id" | "business_name" | "contact_name" | "phone" | "city" | "category_id" | "status">;

const statuses: RequestStatus[] = ["new", "in_review", "assigned", "closed", "cancelled"];
const labels: Record<RequestStatus, string> = {
  new: "جديد", in_review: "قيد المراجعة", assigned: "تم الإحالة", closed: "مغلق", cancelled: "ملغي",
};
const tones: Record<RequestStatus, StatusTone> = {
  new: "primary", in_review: "warning", assigned: "success", closed: "neutral", cancelled: "danger",
};
const FILTERS: readonly Filter[] = ["all", ...statuses];

// عنصر Select لا يقبل قيمة فارغة، فهذه القيمة تعني «بدون إحالة»
const NO_PROVIDER = "none";
const DAY = 86_400_000;

interface Draft {
  status: RequestStatus;
  providerId: string;
  notes: string;
}

const money = (value: number | null) => (value ? `${formatNumber(value)} ر.س` : null);

// طلب مفتوح وفعاليته خلال أسبوع أو أقل: يستحق الانتباه
const isUrgent = (r: Req, now: number) =>
  !!r.event_date && (r.status === "new" || r.status === "in_review") && new Date(r.event_date).getTime() - now <= 7 * DAY;

const AdminServiceRequests = () => {
  const [items, setItems] = useState<Req[]>([]);
  const [categoryNames, setCategoryNames] = useState<Map<string, string>>(new Map());
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [accounts, setAccounts] = useState<OpsAccountDirectory>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // التبويب في الرابط: ?status=new يفتح الطلبات الجديدة مباشرة
  const [filter, setFilter] = useOpsQueryParam<Filter>("status", FILTERS, "all");
  const [busyId, setBusyId] = useState<string | null>(null);

  // لوحة التفاصيل: الطلب المفتوح يبقى محفوظاً عند الإغلاق حتى لا تفرغ اللوحة في أثناء انزلاقها
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ status: "new", providerId: "", notes: "" });
  const [providerMissing, setProviderMissing] = useState(false);
  const [allCategories, setAllCategories] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [requests, categories, providerRows] = await Promise.all([
      supabase.from("service_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("service_provider_categories").select("id, name_ar"),
      supabase.from("service_providers").select("id, business_name, contact_name, phone, city, category_id, status").order("business_name"),
    ]);
    const firstError = requests.error || categories.error || providerRows.error;
    // مقدّم الطلب: اسم المؤسسة التي يملكها الحساب، أو اسم صاحبه
    const directory = firstError ? null : await loadAccountDirectory((requests.data ?? []).map((r) => r.organizer_id));
    const error = firstError || directory?.error;
    if (error || !directory) {
      setLoadError(opsLoadError(error));
    } else {
      setItems(requests.data ?? []);
      setCategoryNames(new Map((categories.data ?? []).map((c) => [c.id, c.name_ar])));
      setProviders(providerRows.data ?? []);
      setAccounts(directory.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const categoryOf = (r: Req) => (r.category_id && categoryNames.get(r.category_id)) || null;
  const providerOf = (id: string | null) => providers.find((p) => p.id === id) ?? null;

  const openDetails = (r: Req, preset?: { status: RequestStatus; needProvider?: boolean }) => {
    setOpenId(r.id);
    setDraft({ status: preset?.status ?? r.status, providerId: r.assigned_provider_id ?? "", notes: r.admin_notes ?? "" });
    setProviderMissing(!!preset?.needProvider);
    setAllCategories(false);
    setSheetOpen(true);
  };

  const confirmCancel = (r: Req) =>
    confirmAction({
      title: `إلغاء طلب «${r.title}»؟`,
      description: `سيرى «${accountOf(accounts, r.organizer_id).name}» أن طلبه أُلغي. لا يصله إشعار تلقائي، فتواصل معه لإبلاغه بالسبب.`,
      confirmLabel: "إلغاء الطلب",
      cancelLabel: "تراجع",
      destructive: true,
    });

  // تغيير سريع للحالة من الجدول
  const changeStatus = async (r: Req, status: RequestStatus) => {
    if (status === r.status || busyId) return;
    if (status === "assigned" && !r.assigned_provider_id) {
      // الإحالة تحتاج مزوداً: نفتح التفاصيل على اختيار المزود بدل حفظ إحالة بلا مزود
      openDetails(r, { status: "assigned", needProvider: true });
      return;
    }
    if (status === "cancelled" && !(await confirmCancel(r))) return;
    setBusyId(r.id);
    const { error } = await supabase.from("service_requests").update({ status }).eq("id", r.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تغيير حالة الطلب"));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === r.id ? { ...x, status } : x)));
    toast.success(`أصبحت حالة «${r.title}»: ${labels[status]}`);
  };

  const opened = items.find((r) => r.id === openId) ?? null;
  const dirty = !!opened && (
    draft.status !== opened.status ||
    (draft.providerId || null) !== (opened.assigned_provider_id || null) ||
    draft.notes.trim() !== (opened.admin_notes ?? "").trim()
  );

  // إغلاق اللوحة بتعديلات غير محفوظة يسأل أولاً حتى لا تضيع الملاحظات بضغطة خارجها
  const closeSheet = async () => {
    if (saving) return;
    if (dirty && !(await confirmAction({
      title: "إغلاق دون حفظ؟",
      description: "لديك تعديلات لم تُحفظ على هذا الطلب.",
      confirmLabel: "إغلاق دون حفظ",
      cancelLabel: "متابعة التعديل",
      destructive: true,
    }))) return;
    setSheetOpen(false);
  };

  const save = async () => {
    if (!opened || saving) return;
    if (draft.status === "assigned" && !draft.providerId) {
      setProviderMissing(true);
      toast.error("اختر المزود الذي أُحيل إليه الطلب أولاً");
      return;
    }
    if (draft.status === "cancelled" && opened.status !== "cancelled" && !(await confirmCancel(opened))) return;
    setSaving(true);
    const changes = {
      status: draft.status,
      assigned_provider_id: draft.providerId || null,
      admin_notes: draft.notes.trim() || null,
    };
    const { error } = await supabase.from("service_requests").update(changes).eq("id", opened.id);
    setSaving(false);
    if (error) {
      // اللوحة تبقى مفتوحة بما كُتب فيها
      toast.error(describeError(error, "تعذّر حفظ الطلب"));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === opened.id ? { ...x, ...changes } : x)));
    toast.success(`حُفظ طلب «${opened.title}»`);
    setSheetOpen(false);
  };

  const chooseProvider = (value: string) => {
    const providerId = value === NO_PROVIDER ? "" : value;
    setProviderMissing(false);
    // اختيار مزود لطلب لم يُحل بعد يعني إحالته، والحالة تبقى قابلة للتغيير قبل الحفظ
    setDraft((d) => ({
      ...d,
      providerId,
      status: providerId && (d.status === "new" || d.status === "in_review") ? "assigned" : d.status,
    }));
  };

  const now = Date.now();
  const counts = FILTERS.reduce((acc, key) => {
    acc[key] = key === "all" ? items.length : items.filter((r) => r.status === key).length;
    return acc;
  }, {} as Record<Filter, number>);
  const visible = filter === "all" ? items : items.filter((r) => r.status === filter);

  // مزودو اللوحة: المقبولون في فئة الطلب، ومعهم المزود المختار حالياً حتى لو تغيّرت حالته
  const approved = providers.filter((p) => p.status === "approved");
  const sameCategory = opened?.category_id ? approved.filter((p) => p.category_id === opened.category_id) : approved;
  const pickList = allCategories ? approved : sameCategory;
  const chosen = providerOf(draft.providerId || null);
  const providerOptions = chosen && !pickList.some((p) => p.id === chosen.id) ? [chosen, ...pickList] : pickList;
  const openedAccount = accountOf(accounts, opened?.organizer_id);
  const openedCategory = opened ? categoryOf(opened) : null;
  const openedPhone = opened?.contact_phone || openedAccount.phone;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="طلبات سوق الخدمات" description="طلبات الخدمات المخصصة من المنظمين. راجع الطلب ثم أحله إلى مزود مقبول" />

        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="max-w-full">
          <TabsList aria-label="حالة الطلب" className={OPS_FILTER_LIST}>
            {FILTERS.map((s) => (
              <TabsTrigger key={s} value={s} className={OPS_FILTER_TAB}>
                {s === "all" ? "الكل" : labels[s]}
                {!loading && !loadError && <span className="text-xs font-normal text-muted-foreground">{formatNumber(counts[s])}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {loading ? (
          <OpsRowsSkeleton />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            {filter === "all" ? (
              <EmptyState icon={LifeBuoy} title="لا توجد طلبات خدمات بعد" description="تظهر هنا الطلبات التي يرسلها المنظمون من سوق الخدمات." />
            ) : (
              <EmptyState
                icon={LifeBuoy}
                title={`لا توجد طلبات بحالة «${labels[filter]}»`}
                action={items.length > 0 ? <Button variant="outline" size="sm" onClick={() => setFilter("all")}>عرض كل الطلبات</Button> : undefined}
              />
            )}
          </div>
        ) : (
          <Panel flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">الطلب</TableHead>
                  <TableHead className="hidden sm:table-cell">الفئة</TableHead>
                  <TableHead className="hidden sm:table-cell">تاريخ الفعالية</TableHead>
                  <TableHead className="hidden sm:table-cell">المدينة</TableHead>
                  <TableHead className="hidden sm:table-cell">الميزانية</TableHead>
                  <TableHead className="hidden lg:table-cell">تاريخ الطلب</TableHead>
                  <TableHead className="pe-4 sm:pe-6">الحالة</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const requester = accountOf(accounts, r.organizer_id).name;
                  const category = categoryOf(r);
                  const urgent = isUrgent(r, now);
                  const assignedTo = r.assigned_provider_id ? providerOf(r.assigned_provider_id)?.business_name : null;
                  return (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => openDetails(r)}>
                      <TableCell className="ps-6 align-top sm:align-middle">
                        <div className="min-w-0 sm:max-w-xs">
                          {/* زر حقيقي داخل الصف حتى تُفتح التفاصيل من لوحة المفاتيح أيضاً، والضغطة تصل إلى الصف */}
                          <button type="button" className="text-start font-semibold leading-[22px] hover:underline focus-visible:underline focus-visible:outline-none">
                            {r.title}
                          </button>
                          <p className="text-xs leading-[18px] text-muted-foreground">{requester}</p>
                          {/* على الهاتف تُطوى الأعمدة تحت عنوان الطلب، وتبقى الحالة ظاهرة بجانبه */}
                          <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                            <p>{[category, r.city].filter(Boolean).join("، ") || "بلا فئة"}</p>
                            {r.event_date && (
                              <p className={urgent ? "font-semibold text-[#9A5F12]" : undefined}>
                                الفعالية: {formatDate(r.event_date)} ({daysLeftLabel(r.event_date)})
                              </p>
                            )}
                            {money(r.budget) && <p>الميزانية: {money(r.budget)}</p>}
                            <p>أُرسل في {formatDate(r.created_at)}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{category || "—"}</TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        {r.event_date ? (
                          <>
                            <p>{formatDate(r.event_date)}</p>
                            <p className={`text-xs leading-[18px] ${urgent ? "font-semibold text-[#9A5F12]" : "text-muted-foreground"}`}>{daysLeftLabel(r.event_date)}</p>
                          </>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{r.city || "—"}</TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{money(r.budget) || "—"}</TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">{formatDate(r.created_at)}</TableCell>
                      {/* تغيير الحالة لا يفتح لوحة التفاصيل */}
                      <TableCell className="pe-4 align-top sm:pe-6 sm:align-middle" onClick={(e) => e.stopPropagation()}>
                        <Select value={r.status} onValueChange={(v) => changeStatus(r, v as RequestStatus)} disabled={busyId === r.id}>
                          <SelectTrigger aria-label={`حالة طلب ${r.title}`} className="-ms-1.5 h-10 w-auto gap-1.5 border-0 bg-transparent px-1.5 hover:bg-muted sm:h-9">
                            <SelectValue>
                              <StatusBadge tone={tones[r.status] || "neutral"}>{labels[r.status] || r.status}</StatusBadge>
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {statuses.map(s => <SelectItem key={s} value={s}>{labels[s]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        {assignedTo && <p className="max-w-[140px] truncate text-xs leading-[18px] text-muted-foreground">{assignedTo}</p>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        )}

        <OpsDetailSheet
          open={sheetOpen && !!opened}
          onOpenChange={(open) => { if (!open) closeSheet(); }}
          title={opened?.title ?? ""}
          badge={opened && <StatusBadge tone={tones[opened.status] || "neutral"}>{labels[opened.status] || opened.status}</StatusBadge>}
          description={opened ? `من «${openedAccount.name}»، أُرسل في ${formatDate(opened.created_at)}` : undefined}
          footer={
            <>
              <Button className="h-10 flex-1" onClick={save} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? "جارٍ الحفظ..." : "حفظ"}
              </Button>
              <Button variant="outline" className="h-10" onClick={closeSheet} disabled={saving}>إغلاق</Button>
            </>
          }
        >
          {opened && (
            <>
              <OpsSheetSection title="وصف الطلب">
                <p className="whitespace-pre-line text-sm leading-6">{opened.description}</p>
              </OpsSheetSection>

              <OpsSheetSection title="التفاصيل">
                <OpsFacts>
                  <OpsFact label="مقدّم الطلب">
                    {openedAccount.name}
                    {openedAccount.detail && <span className="block text-xs font-normal text-muted-foreground"><bdi>{openedAccount.detail}</bdi></span>}
                  </OpsFact>
                  <OpsFact label="الفئة">{openedCategory || "بلا فئة"}</OpsFact>
                  <OpsFact label="تاريخ الفعالية">
                    {opened.event_date ? (
                      <>
                        {formatDate(opened.event_date)}
                        <span className={`block text-xs ${isUrgent(opened, now) ? "text-[#9A5F12]" : "font-normal text-muted-foreground"}`}>{daysLeftLabel(opened.event_date)}</span>
                      </>
                    ) : "لم يُحدد"}
                  </OpsFact>
                  <OpsFact label="المدينة">{opened.city || "لم تُحدد"}</OpsFact>
                  <OpsFact label="الميزانية">{money(opened.budget) || "لم تُحدد"}</OpsFact>
                  <OpsFact label="جوال التواصل">
                    {openedPhone
                      ? <a href={`tel:${openedPhone}`} className="text-primary hover:underline"><bdi dir="ltr">{openedPhone}</bdi></a>
                      : "لم يُذكر"}
                  </OpsFact>
                  {openedAccount.email && (
                    <OpsFact label="البريد الإلكتروني">
                      <a href={`mailto:${openedAccount.email}`} className="text-primary hover:underline"><bdi dir="ltr">{openedAccount.email}</bdi></a>
                    </OpsFact>
                  )}
                  <OpsFact label="تاريخ الطلب">{formatDate(opened.created_at)}</OpsFact>
                </OpsFacts>
              </OpsSheetSection>

              <OpsSheetSection title="المتابعة">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="request-status">الحالة</Label>
                    <Select value={draft.status} onValueChange={(v) => setDraft((d) => ({ ...d, status: v as RequestStatus }))}>
                      <SelectTrigger id="request-status"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {statuses.map((s) => <SelectItem key={s} value={s}>{labels[s]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="request-provider">المزود المُحال إليه</Label>
                    <Select value={draft.providerId || NO_PROVIDER} onValueChange={chooseProvider}>
                      <SelectTrigger id="request-provider" aria-invalid={providerMissing} className={providerMissing ? "border-destructive" : undefined}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_PROVIDER}>بدون إحالة</SelectItem>
                        {providerOptions.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {[p.business_name, p.city].filter(Boolean).join("، ")}{p.status !== "approved" ? " (غير مقبول حالياً)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {providerMissing && <p className="text-xs font-semibold leading-[18px] text-destructive">حالة «تم الإحالة» تحتاج اختيار المزود الذي أُحيل إليه الطلب.</p>}
                    {chosen && (
                      <p className="text-xs leading-[18px] text-muted-foreground">
                        للتواصل: {chosen.contact_name}،{" "}
                        <a href={`tel:${chosen.phone}`} className="font-semibold text-primary hover:underline"><bdi dir="ltr">{chosen.phone}</bdi></a>
                      </p>
                    )}
                    {sameCategory.length === 0 && !allCategories && (
                      <p className="text-xs leading-[18px] text-muted-foreground">
                        لا يوجد مزودون مقبولون{openedCategory ? ` في فئة «${openedCategory}»` : ""} بعد.{" "}
                        <Link to="/admin/service-providers" className="font-semibold text-primary hover:underline">مراجعة المزودين</Link>
                      </p>
                    )}
                    {opened.category_id && approved.length > sameCategory.length && (
                      <button type="button" className="text-xs font-semibold leading-[18px] text-primary hover:underline" onClick={() => setAllCategories((v) => !v)}>
                        {allCategories ? `عرض مزودي فئة «${openedCategory ?? "الطلب"}» فقط` : "عرض المزودين المقبولين من كل الفئات"}
                      </button>
                    )}
                    <p className="text-xs leading-[18px] text-muted-foreground">
                      يرى المنظم حالة الطلب فقط ولا يصله اسم المزود تلقائياً، فتواصل مع الطرفين لإتمام الإحالة.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="request-notes">ملاحظات الإدارة</Label>
                    <Textarea
                      id="request-notes"
                      rows={4}
                      value={draft.notes}
                      onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                      placeholder="ما تم الاتفاق عليه، أو ما ينتظر الطلب..."
                    />
                    <p className="text-xs leading-[18px] text-muted-foreground">ملاحظات داخلية لا تظهر للمنظم.</p>
                  </div>
                </div>
              </OpsSheetSection>
            </>
          )}
        </OpsDetailSheet>
      </div>
    </AdminLayout>
  );
};
export default AdminServiceRequests;
