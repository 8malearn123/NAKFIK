import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import AdminLayout from "@/components/admin/AdminLayout";
import { refreshAdminCounts } from "@/components/admin/adminCounts";
import OpsDetailSheet, { OpsFact, OpsFacts, OpsSheetSection } from "@/components/admin/OpsDetailSheet";
import { OPS_FILTER_LIST, OPS_FILTER_TAB, opsLoadError, useOpsQueryParam } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { Check, ChevronLeft, ExternalLink, Loader2, RotateCcw, Store, X } from "lucide-react";

type Provider = Tables<"service_providers">;
type ProviderStatus = Provider["status"];
type Filter = "all" | ProviderStatus;

const statusLabel: Record<ProviderStatus, string> = {
  pending: "قيد المراجعة",
  approved: "مقبول",
  rejected: "مرفوض",
};

const statusTone: Record<ProviderStatus, StatusTone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

const FILTERS: readonly Filter[] = ["all", "pending", "approved", "rejected"];

// رابط الموقع يكتبه المزود بنفسه: نقبل http و https فقط ونكمل البروتوكول الناقص
const safeUrl = (url: string | null) => {
  if (!url?.trim()) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
};

const AdminServiceProviders = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<Provider[]>([]);
  const [categoryNames, setCategoryNames] = useState<Map<string, string>>(new Map());
  // التبويب في الرابط: ?status=pending يفتح الطلبات التي تنتظر المراجعة مباشرة
  const [filter, setFilter] = useOpsQueryParam<Filter>("status", FILTERS, "all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // المزود المعروض في لوحة التفاصيل. يبقى محفوظاً عند الإغلاق حتى لا تفرغ اللوحة في أثناء انزلاقها
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const openDetails = (p: Provider) => {
    setOpenId(p.id);
    setSheetOpen(true);
  };

  // نحمّل كل المزودين مرة واحدة حتى تظهر أعداد التبويبات، والتصفية تتم في الصفحة
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [providers, categories] = await Promise.all([
      supabase.from("service_providers").select("*").order("created_at", { ascending: false }),
      supabase.from("service_provider_categories").select("id, name_ar"),
    ]);
    const error = providers.error || categories.error;
    if (error) {
      setLoadError(opsLoadError(error));
    } else {
      setItems(providers.data ?? []);
      setCategoryNames(new Map((categories.data ?? []).map((c) => [c.id, c.name_ar])));
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (p: Provider, status: ProviderStatus) => {
    if (busyId) return;
    if (status === "rejected") {
      const ok = await confirmAction({
        title: `رفض طلب «${p.business_name}»؟`,
        description: "لن يكون المزود متاحاً للإحالة في طلبات الخدمات. يمكنك إعادة الطلب للمراجعة لاحقاً.",
        confirmLabel: "رفض الطلب",
        destructive: true,
      });
      if (!ok) return;
    }
    setBusyId(p.id);
    const decided = status !== "pending";
    const changes = {
      status,
      reviewed_at: decided ? new Date().toISOString() : null,
      reviewed_by: decided ? user?.id ?? null : null,
    };
    const { error } = await supabase.from("service_providers").update(changes).eq("id", p.id);
    setBusyId(null);
    if (error) {
      const fallback = status === "approved" ? "تعذّر قبول المزود" : status === "rejected" ? "تعذّر رفض الطلب" : "تعذّر إعادة الطلب للمراجعة";
      toast.error(describeError(error, fallback));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...changes } : x)));
    // عدد الطلبات المنتظرة بجانب رابط الصفحة في القائمة الجانبية
    refreshAdminCounts();
    if (status === "approved") {
      toast.success(`قُبل «${p.business_name}»`, {
        description: "أصبح متاحاً للإحالة في طلبات الخدمات.",
        // القبول بضغطة واحدة، فنتيح التراجع عنه فوراً
        action: { label: "تراجع", onClick: () => setStatus(p, "pending") },
      });
    } else if (status === "rejected") {
      toast.success(`رُفض طلب «${p.business_name}»`);
    } else {
      toast.success(`أُعيد «${p.business_name}» إلى قيد المراجعة`);
    }
  };

  const counts: Record<Filter, number> = {
    all: items.length,
    pending: items.filter((p) => p.status === "pending").length,
    approved: items.filter((p) => p.status === "approved").length,
    rejected: items.filter((p) => p.status === "rejected").length,
  };
  const visible = filter === "all" ? items : items.filter((p) => p.status === filter);
  const categoryOf = (p: Provider) => (p.category_id && categoryNames.get(p.category_id)) || null;
  const opened = items.find((p) => p.id === openId) ?? null;
  const openedSite = safeUrl(opened?.website_url ?? null);

  const showAll = <Button variant="outline" size="sm" onClick={() => setFilter("all")}>عرض كل المزودين</Button>;
  // نص الحالة الفارغة يتبع التبويب
  const emptyState = () => {
    if (filter === "pending") {
      return <EmptyState icon={Store} title="لا توجد طلبات قيد المراجعة" description="راجعت كل طلبات تسجيل المزودين." action={items.length > 0 ? showAll : undefined} />;
    }
    if (filter === "approved") {
      return (
        <EmptyState
          icon={Store}
          title="لا يوجد مزودون مقبولون بعد"
          description="المزود المقبول يصبح متاحاً للإحالة في طلبات الخدمات."
          action={counts.pending > 0
            ? <Button variant="outline" size="sm" onClick={() => setFilter("pending")}>عرض الطلبات قيد المراجعة</Button>
            : items.length > 0 ? showAll : undefined}
        />
      );
    }
    if (filter === "rejected") {
      return <EmptyState icon={Store} title="لا يوجد مزودون مرفوضون" action={items.length > 0 ? showAll : undefined} />;
    }
    return (
      <EmptyState
        icon={Store}
        title="لا يوجد مزودو خدمات بعد"
        description="تظهر هنا طلبات المزودين فور تسجيلهم من صفحة تسجيل المزودين."
        action={
          <Button asChild variant="outline" size="sm">
            <a href="/register-provider" target="_blank" rel="noopener noreferrer">صفحة تسجيل المزودين <ExternalLink className="h-3.5 w-3.5" /></a>
          </Button>
        }
      />
    );
  };

  // أزرار القرار نفسها في الصف وفي لوحة التفاصيل
  const decisionButtons = (p: Provider, wide: boolean) => {
    const busy = busyId === p.id;
    const size = wide ? "h-10 flex-1" : "h-9";
    if (p.status === "pending") {
      return (
        <>
          <Button size="sm" variant={wide ? "default" : "soft"} className={size} disabled={busy} onClick={() => setStatus(p, "approved")}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} قبول
          </Button>
          <Button size="sm" variant="outline" className={`${size} text-destructive hover:text-destructive`} disabled={busy} onClick={() => setStatus(p, "rejected")}>
            <X className="h-4 w-4" /> رفض
          </Button>
        </>
      );
    }
    return (
      <Button size="sm" variant={wide ? "outline" : "ghost"} className={`${size} ${wide ? "" : "text-muted-foreground"}`} disabled={busy} onClick={() => setStatus(p, "pending")}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} إعادة للمراجعة
      </Button>
    );
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="مزودو الخدمات" description="راجع طلبات تسجيل المزودين، والمقبول منهم يصبح متاحاً للإحالة في طلبات سوق الخدمات" />

        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="max-w-full">
          <TabsList aria-label="حالة المزود" className={OPS_FILTER_LIST}>
            {FILTERS.map((s) => (
              <TabsTrigger key={s} value={s} className={OPS_FILTER_TAB}>
                {s === "all" ? "الكل" : statusLabel[s]}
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
          <div className="rounded-2xl bg-card shadow-soft">{emptyState()}</div>
        ) : (
          <Panel flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">المزود</TableHead>
                  <TableHead className="hidden sm:table-cell">الفئة</TableHead>
                  <TableHead className="hidden sm:table-cell">المسؤول</TableHead>
                  <TableHead className="hidden sm:table-cell">المدينة</TableHead>
                  <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                  <TableHead className="pe-4 sm:pe-6"><span className="sr-only">إجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((p) => {
                  const category = categoryOf(p);
                  return (
                    <TableRow key={p.id} className="cursor-pointer" onClick={() => openDetails(p)}>
                      <TableCell className="ps-6">
                        <div className="flex items-start gap-3">
                          <span className="hidden h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary sm:grid">
                            <Store className="h-[18px] w-[18px]" />
                          </span>
                          <div className="min-w-0 sm:max-w-xs">
                            {/* زر حقيقي داخل الصف حتى تُفتح التفاصيل من لوحة المفاتيح أيضاً، والضغطة تصل إلى الصف */}
                            <button type="button" className="text-start font-semibold leading-[22px] hover:underline focus-visible:underline focus-visible:outline-none">
                              {p.business_name}
                            </button>
                            {p.description && <p className="line-clamp-2 text-xs leading-[18px] text-muted-foreground sm:line-clamp-1">{p.description}</p>}
                            {/* على الهاتف تُطوى الأعمدة تحت اسم المزود، والقرار من لوحة التفاصيل */}
                            <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                              <p>{[category, p.city].filter(Boolean).join("، ") || "بلا فئة"}</p>
                              <p>{p.contact_name} <span className="ms-1"><bdi dir="ltr">{p.phone}</bdi></span></p>
                              <StatusBadge tone={statusTone[p.status]}>{statusLabel[p.status]}</StatusBadge>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{category || "—"}</TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        <p className="leading-[22px]">{p.contact_name}</p>
                        <p className="text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{p.phone}</bdi></p>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{p.city || "—"}</TableCell>
                      <TableCell className="hidden sm:table-cell"><StatusBadge tone={statusTone[p.status]}>{statusLabel[p.status]}</StatusBadge></TableCell>
                      <TableCell className="pe-4 sm:pe-6">
                        <div className="hidden items-center justify-end gap-2 sm:flex" onClick={(e) => e.stopPropagation()}>
                          {decisionButtons(p, false)}
                        </div>
                        <ChevronLeft className="ms-auto h-4 w-4 text-muted-foreground sm:hidden" aria-hidden />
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
          onOpenChange={setSheetOpen}
          title={opened?.business_name ?? ""}
          badge={opened && <StatusBadge tone={statusTone[opened.status]}>{statusLabel[opened.status]}</StatusBadge>}
          description={opened ? `طلب تسجيل بتاريخ ${formatDate(opened.created_at)}` : undefined}
          footer={opened && decisionButtons(opened, true)}
        >
          {opened && (
            <>
              {opened.description && (
                <OpsSheetSection title="نبذة">
                  <p className="whitespace-pre-line text-sm leading-6">{opened.description}</p>
                </OpsSheetSection>
              )}
              <OpsSheetSection title="بيانات المزود">
                <OpsFacts>
                  <OpsFact label="الفئة">{categoryOf(opened) || "بلا فئة"}</OpsFact>
                  <OpsFact label="المدينة">{opened.city || "غير محددة"}</OpsFact>
                  <OpsFact label="الموقع الإلكتروني">
                    {openedSite ? (
                      <a href={openedSite} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-primary hover:underline">
                        <bdi dir="ltr">{new URL(openedSite).host}</bdi>
                        <ExternalLink className="h-3.5 w-3.5 flex-none" />
                      </a>
                    ) : opened.website_url ? <bdi dir="ltr">{opened.website_url}</bdi> : "لم يُذكر"}
                  </OpsFact>
                </OpsFacts>
              </OpsSheetSection>
              <OpsSheetSection title="التواصل">
                <OpsFacts>
                  <OpsFact label="المسؤول">{opened.contact_name}</OpsFact>
                  <OpsFact label="الجوال">
                    <a href={`tel:${opened.phone}`} className="text-primary hover:underline"><bdi dir="ltr">{opened.phone}</bdi></a>
                  </OpsFact>
                  <OpsFact label="البريد الإلكتروني">
                    {opened.email
                      ? <a href={`mailto:${opened.email}`} className="text-primary hover:underline"><bdi dir="ltr">{opened.email}</bdi></a>
                      : "لم يُذكر"}
                  </OpsFact>
                </OpsFacts>
              </OpsSheetSection>
              {opened.status !== "pending" && opened.reviewed_at && (
                <p className="text-xs leading-[18px] text-muted-foreground">
                  {opened.status === "approved" ? "قُبل" : "رُفض"} في {formatDate(opened.reviewed_at)}. إن كان القرار خطأً فأعد الطلب للمراجعة.
                </p>
              )}
            </>
          )}
        </OpsDetailSheet>
      </div>
    </AdminLayout>
  );
};
export default AdminServiceProviders;
