import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import AdminLayout from "@/components/admin/AdminLayout";
import { opsLoadError } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { Check, Layers, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";

type Category = Tables<"service_provider_categories">;

// تمييز العدد بصيغته الصحيحة بعد «يرتبط بها»: مزود واحد، مزودان، 3 مزودين، 12 مزوداً
const countLabel = (n: number, one: string, two: string, few: string, many: string, hundred: string) => {
  if (n === 1) return one;
  if (n === 2) return two;
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? few : tail >= 11 ? many : hundred}`;
};
const providersLabel = (n: number) => countLabel(n, "مزود واحد", "مزودان", "مزودين", "مزوداً", "مزود");
const requestsLabel = (n: number) => countLabel(n, "طلب واحد", "طلبان", "طلبات", "طلباً", "طلب");

const AdminProviderCategories = () => {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [adding, setAdding] = useState(false);
  // الفئة التي يُنفَّذ عليها إجراء الآن (تفعيل، حفظ اسم، حذف)
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAr, setEditAr] = useState("");
  const [editEn, setEditEn] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  // silent: مزامنة بعد إجراء، لا تخفي القائمة المعروضة
  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    const { data, error } = await supabase
      .from("service_provider_categories")
      .select("*")
      .order("display_order");
    if (error) {
      const message = opsLoadError(error);
      if (!silent) setLoadError(message);
    } else {
      setItems(data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;
    const value = name.trim();
    if (!value) {
      toast.error("اكتب اسم الفئة أولاً");
      nameRef.current?.focus();
      return;
    }
    if (items.some((c) => c.name_ar.trim() === value)) {
      toast.error(`فئة «${value}» موجودة مسبقاً`);
      return;
    }
    setAdding(true);
    const { data, error } = await supabase.from("service_provider_categories").insert({
      name_ar: value,
      name_en: nameEn.trim() || null,
      display_order: items.reduce((max, c) => Math.max(max, c.display_order), -1) + 1,
      is_active: true,
    }).select().single();
    setAdding(false);
    if (error || !data) {
      toast.error(describeError(error, "تعذّر إضافة الفئة"));
      return;
    }
    setItems((prev) => [...prev, data]);
    setName("");
    setNameEn("");
    toast.success(`أُضيفت فئة «${value}»`);
    nameRef.current?.focus();
  };

  const toggle = async (c: Category) => {
    if (busyId) return;
    const next = !c.is_active;
    setBusyId(c.id);
    const { error } = await supabase.from("service_provider_categories").update({ is_active: next }).eq("id", c.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تحديث الفئة"));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_active: next } : x)));
    if (next) toast.success(`فُعّلت فئة «${c.name_ar}»`);
    else toast.success(`أُوقفت فئة «${c.name_ar}»`, { description: "لن تظهر في نموذجي طلب الخدمة وتسجيل المزودين." });
  };

  const startEdit = (c: Category) => {
    setEditingId(c.id);
    setEditAr(c.name_ar);
    setEditEn(c.name_en ?? "");
  };

  const saveEdit = async (e: React.FormEvent, c: Category) => {
    e.preventDefault();
    if (busyId) return;
    const ar = editAr.trim();
    const en = editEn.trim();
    if (!ar) {
      toast.error("الاسم العربي للفئة مطلوب");
      return;
    }
    if (ar === c.name_ar && en === (c.name_en ?? "")) {
      setEditingId(null);
      return;
    }
    if (items.some((x) => x.id !== c.id && x.name_ar.trim() === ar)) {
      toast.error(`فئة «${ar}» موجودة مسبقاً`);
      return;
    }
    setBusyId(c.id);
    const { error } = await supabase.from("service_provider_categories").update({ name_ar: ar, name_en: en || null }).eq("id", c.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حفظ اسم الفئة"));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, name_ar: ar, name_en: en || null } : x)));
    setEditingId(null);
    toast.success(`حُفظ اسم الفئة «${ar}»`);
  };

  const remove = async (c: Category) => {
    if (busyId) return;
    // الفئة التي يرتبط بها مزودون أو طلبات لا تُحذف، فنتحقق أولاً لنذكر السبب بدل فشل صامت
    setBusyId(c.id);
    const [providers, requests] = await Promise.all([
      supabase.from("service_providers").select("id", { count: "exact", head: true }).eq("category_id", c.id),
      supabase.from("service_requests").select("id", { count: "exact", head: true }).eq("category_id", c.id),
    ]);
    setBusyId(null);
    const checkError = providers.error || requests.error;
    if (checkError) {
      toast.error(describeError(checkError, "تعذّر التحقق من استخدام الفئة. حاول مرة أخرى"));
      return;
    }
    const linked = [
      (providers.count ?? 0) > 0 && providersLabel(providers.count ?? 0),
      (requests.count ?? 0) > 0 && requestsLabel(requests.count ?? 0),
    ].filter(Boolean);
    if (linked.length > 0) {
      toast.error(`لا يمكن حذف فئة «${c.name_ar}»`, {
        description: `يرتبط بها ${linked.join(" و")}. ${c.is_active ? "أوقفها بدلاً من حذفها حتى لا تظهر في النماذج." : "وهي موقوفة، فلا تظهر في النماذج."}`,
        duration: 8000,
      });
      return;
    }

    const ok = await confirmAction({
      title: `حذف فئة «${c.name_ar}»؟`,
      description: "لا يرتبط بها أي مزود أو طلب. لا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف الفئة",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(c.id);
    // نطلب الصف المحذوف لنتأكد أن الحذف تم فعلاً
    const { data, error } = await supabase.from("service_provider_categories").delete().eq("id", c.id).select("id");
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الفئة"));
      return;
    }
    if (!data?.length) {
      toast.error(`لم تُحذف فئة «${c.name_ar}»`, { description: "قد تكون حُذفت من قبل، أو لا تملك صلاحية حذفها." });
      load(true);
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== c.id));
    toast.success(`حُذفت فئة «${c.name_ar}»`);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="فئات مزودي الخدمات" description="الفئات التي يختار منها المزود عند التسجيل والمنظم عند طلب خدمة" />

        <div className="grid gap-6 xl:grid-cols-3">
          <Panel className="self-start xl:order-last" title="فئة جديدة">
            {/* نموذج حتى يضيف زر Enter الفئة */}
            <form className="space-y-4" onSubmit={add}>
              <div className="space-y-2">
                <Label htmlFor="category-name">اسم الفئة (عربي)</Label>
                <Input id="category-name" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: تصوير وإعلام" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-name-en">الاسم بالإنجليزية (اختياري)</Label>
                <Input id="category-name-en" dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Photography" />
              </div>
              <Button type="submit" disabled={adding} className="w-full">
                {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {adding ? "جارٍ الإضافة..." : "إضافة"}
              </Button>
            </form>
          </Panel>

          <div className="min-w-0 xl:col-span-2">
            {loading ? (
              <OpsRowsSkeleton rows={4} />
            ) : loadError ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <ErrorState description={loadError} onRetry={() => load()} />
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Layers}
                  title="لا توجد فئات بعد"
                  description="أضف أول فئة ليختارها المزودون والمنظمون."
                  action={<Button variant="outline" size="sm" onClick={() => nameRef.current?.focus()}><Plus className="h-4 w-4" /> إضافة فئة</Button>}
                />
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">الفئة</TableHead>
                      <TableHead className="w-20 px-2 sm:w-24 sm:px-4">نشطة</TableHead>
                      <TableHead className="w-24 pe-4 ps-0 sm:pe-6 sm:ps-4"><span className="sr-only">إجراءات</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((c) => {
                      const editing = editingId === c.id;
                      const busy = busyId === c.id;
                      const formId = `category-${c.id}`;
                      return (
                        <TableRow key={c.id}>
                          <TableCell className="ps-6">
                            {editing ? (
                              // الحقلان في خلية والزران في خلية أخرى، ويربطهما معرّف النموذج حتى يحفظ Enter
                              <form id={formId} className="space-y-2" onSubmit={(e) => saveEdit(e, c)}>
                                <Input
                                  autoFocus
                                  aria-label="اسم الفئة بالعربية"
                                  value={editAr}
                                  onChange={(e) => setEditAr(e.target.value)}
                                  onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                                  placeholder="الاسم بالعربية"
                                />
                                <Input
                                  dir="ltr"
                                  aria-label="اسم الفئة بالإنجليزية"
                                  value={editEn}
                                  onChange={(e) => setEditEn(e.target.value)}
                                  onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                                  placeholder="English name"
                                />
                              </form>
                            ) : (
                              <div className="flex items-center gap-3">
                                <span className="hidden h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary sm:grid">
                                  <Layers className="h-[18px] w-[18px]" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold leading-[22px]">{c.name_ar}</p>
                                  {c.name_en && <p className="text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{c.name_en}</bdi></p>}
                                </div>
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="px-2 sm:px-4">
                            <Switch checked={c.is_active} disabled={busy || editing} onCheckedChange={() => toggle(c)} aria-label={`تفعيل فئة ${c.name_ar}`} />
                          </TableCell>
                          <TableCell className="pe-4 ps-0 sm:pe-6 sm:ps-4">
                            <div className="flex items-center justify-end gap-1">
                              {editing ? (
                                <>
                                  <Button type="submit" form={formId} size="icon" className="h-10 w-10 sm:h-9 sm:w-9" aria-label="حفظ الاسم" disabled={busy}>
                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                  </Button>
                                  <Button type="button" variant="ghost" size="icon" className="h-10 w-10 sm:h-9 sm:w-9" aria-label="إلغاء التعديل" disabled={busy} onClick={() => setEditingId(null)}>
                                    <X className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-9 sm:w-9" aria-label={`تعديل اسم فئة ${c.name_ar}`} disabled={busy} onClick={() => startEdit(c)}>
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-10 w-10 text-destructive hover:text-destructive sm:h-9 sm:w-9" aria-label={`حذف فئة ${c.name_ar}`} disabled={busy} onClick={() => remove(c)}>
                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Panel>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};
export default AdminProviderCategories;
